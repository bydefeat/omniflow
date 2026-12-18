import { and, asc, count, desc, eq, exists, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { db } from "@/shared/libs/db.lib";
import { escapeLike, PAGE_SIZE } from "@/shared/libs/list-params.lib";
import { hasRole, parseRoles } from "@/shared/libs/role.lib";

import { CLERK_ROLE, type IncomingStatus, type OutgoingStatus } from "./documents.constant";
import {
  documentConsultations,
  documentDistributions,
  documentEvents,
  documentRegisters,
  documentVersions,
  incomingAssignments,
  incomingDocuments,
  organizationSettings,
  outgoingDocuments,
} from "./documents.schema";
import { DEFAULT_ORGANIZATION, incomingSituation, titleForRoles, vietnamToday } from "./documents.service";

export type DocActor = { id: string; role?: string | null; departmentId: string };

export const isClerk = (role: string | null | undefined) => hasRole(role, CLERK_ROLE) || hasRole(role, ROLES.ADMIN);

const drafter = alias(user, "drafter");
const reviewer = alias(user, "reviewer");
const signer = alias(user, "signer");
const actor = alias(user, "actor");
const consultee = alias(user, "consultee");
const asker = alias(user, "asker");
const leader = alias(user, "leader");
const receiver = alias(user, "receiver");
const assignee = alias(user, "assignee");
const legalRep = alias(user, "legal_rep");

export async function getOrganizationSettings() {
  const [row] = await db
    .select({ settings: organizationSettings, legalRepresentativeName: legalRep.name })
    .from(organizationSettings)
    .leftJoin(legalRep, eq(legalRep.id, organizationSettings.legalRepresentativeId))
    .where(eq(organizationSettings.id, "default"));
  return row
    ? { ...row.settings, legalRepresentativeName: row.legalRepresentativeName }
    : { ...DEFAULT_ORGANIZATION, legalRepresentativeId: null, legalRepresentativeTitle: null, legalRepresentativeName: null };
}

export type OrganizationSettingsView = Awaited<ReturnType<typeof getOrganizationSettings>>;

export async function listRegisters(direction?: "OUT" | "IN") {
  return db
    .select()
    .from(documentRegisters)
    .where(direction ? eq(documentRegisters.direction, direction) : undefined)
    .orderBy(desc(documentRegisters.year), asc(documentRegisters.direction), asc(documentRegisters.code));
}

export type RegisterRow = Awaited<ReturnType<typeof listRegisters>>[number];

export function outgoingVisibility(me: DocActor): SQL | undefined {
  if (isClerk(me.role)) return undefined;
  return or(
    eq(outgoingDocuments.drafterId, me.id),
    eq(outgoingDocuments.reviewerId, me.id),
    eq(outgoingDocuments.signerId, me.id),
    exists(
      db
        .select({ id: documentConsultations.id })
        .from(documentConsultations)
        .where(and(eq(documentConsultations.documentId, outgoingDocuments.id), eq(documentConsultations.consulteeId, me.id))),
    ),
    and(
      inArray(outgoingDocuments.status, ["ISSUED", "RECALLED"]),
      exists(
        db
          .select({ id: documentDistributions.id })
          .from(documentDistributions)
          .where(
            and(
              eq(documentDistributions.documentId, outgoingDocuments.id),
              or(eq(documentDistributions.userId, me.id), eq(documentDistributions.departmentId, me.departmentId)),
            ),
          ),
      ),
    ),
  );
}

function outgoingTodo(me: DocActor): SQL {
  const clerk = isClerk(me.role);
  return or(
    and(eq(outgoingDocuments.status, "DRAFT"), eq(outgoingDocuments.drafterId, me.id)),
    and(eq(outgoingDocuments.status, "REVIEWING"), eq(outgoingDocuments.reviewerId, me.id)),
    and(eq(outgoingDocuments.status, "SIGNING"), eq(outgoingDocuments.signerId, me.id)),
    clerk ? inArray(outgoingDocuments.status, ["FORMAT_CHECK", "SIGNED"]) : undefined,
    exists(
      db
        .select({ id: documentConsultations.id })
        .from(documentConsultations)
        .where(
          and(
            eq(documentConsultations.documentId, outgoingDocuments.id),
            eq(documentConsultations.consulteeId, me.id),
            isNull(documentConsultations.answeredAt),
          ),
        ),
    ),
  )!;
}

export type OutgoingScope = "todo" | "mine" | "all";
export type OutgoingFilters = { q?: string; status?: OutgoingStatus; scope: OutgoingScope; page: number };

export async function searchOutgoing(me: DocActor, filters: OutgoingFilters) {
  const q = filters.q && `%${escapeLike(filters.q)}%`;
  const where = and(
    outgoingVisibility(me),
    filters.scope === "todo" ? outgoingTodo(me) : undefined,
    filters.scope === "mine" ? eq(outgoingDocuments.drafterId, me.id) : undefined,
    filters.status ? eq(outgoingDocuments.status, filters.status) : undefined,
    q ? or(ilike(outgoingDocuments.subject, q), ilike(outgoingDocuments.symbol, q), ilike(outgoingDocuments.verifyCode, q)) : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: outgoingDocuments.id,
        kind: outgoingDocuments.kind,
        status: outgoingDocuments.status,
        subject: outgoingDocuments.subject,
        symbol: outgoingDocuments.symbol,
        urgency: outgoingDocuments.urgency,
        issuedAt: outgoingDocuments.issuedAt,
        updatedAt: outgoingDocuments.updatedAt,
        drafterName: drafter.name,
        signerName: signer.name,
      })
      .from(outgoingDocuments)
      .innerJoin(drafter, eq(drafter.id, outgoingDocuments.drafterId))
      .innerJoin(signer, eq(signer.id, outgoingDocuments.signerId))
      .where(where)
      .orderBy(desc(outgoingDocuments.updatedAt), desc(outgoingDocuments.id))
      .limit(PAGE_SIZE)
      .offset((filters.page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(outgoingDocuments).where(where),
  ]);
  return { rows, total };
}

export type OutgoingRow = Awaited<ReturnType<typeof searchOutgoing>>["rows"][number];

export async function canViewOutgoing(documentId: string, me: DocActor) {
  const [row] = await db
    .select({ id: outgoingDocuments.id })
    .from(outgoingDocuments)
    .where(and(eq(outgoingDocuments.id, documentId), outgoingVisibility(me)));
  return Boolean(row);
}

export async function getOutgoingDetail(documentId: string) {
  const [row] = await db
    .select({
      doc: outgoingDocuments,
      departmentName: departments.name,
      departmentCode: departments.code,
      drafterName: drafter.name,
      reviewerName: reviewer.name,
      signerName: signer.name,
      requestCode: requests.code,
      registerName: documentRegisters.name,
    })
    .from(outgoingDocuments)
    .innerJoin(departments, eq(departments.id, outgoingDocuments.departmentId))
    .innerJoin(drafter, eq(drafter.id, outgoingDocuments.drafterId))
    .innerJoin(signer, eq(signer.id, outgoingDocuments.signerId))
    .leftJoin(reviewer, eq(reviewer.id, outgoingDocuments.reviewerId))
    .leftJoin(requests, eq(requests.id, outgoingDocuments.requestId))
    .leftJoin(documentRegisters, eq(documentRegisters.id, outgoingDocuments.registerId))
    .where(eq(outgoingDocuments.id, documentId));
  if (!row) return null;

  const [versions, events, consultations, distributions, corrections, corrects, replyTo] = await Promise.all([
    db
      .select({
        version: documentVersions.version,
        label: documentVersions.label,
        sha256: documentVersions.sha256,
        sizeBytes: documentVersions.sizeBytes,
        signed: documentVersions.signed,
        sourceFileName: documentVersions.sourceFileName,
        sourceSha256: documentVersions.sourceSha256,
        createdAt: documentVersions.createdAt,
        createdByName: actor.name,
      })
      .from(documentVersions)
      .innerJoin(actor, eq(actor.id, documentVersions.createdById))
      .where(eq(documentVersions.documentId, documentId))
      .orderBy(desc(documentVersions.version)),
    db
      .select({
        id: documentEvents.id,
        action: documentEvents.action,
        comment: documentEvents.comment,
        version: documentEvents.version,
        createdAt: documentEvents.createdAt,
        actorName: actor.name,
      })
      .from(documentEvents)
      .innerJoin(actor, eq(actor.id, documentEvents.actorId))
      .where(eq(documentEvents.outgoingId, documentId))
      .orderBy(asc(documentEvents.createdAt)),
    db
      .select({
        id: documentConsultations.id,
        consulteeId: documentConsultations.consulteeId,
        consulteeName: consultee.name,
        askedByName: asker.name,
        question: documentConsultations.question,
        answer: documentConsultations.answer,
        answeredAt: documentConsultations.answeredAt,
        createdAt: documentConsultations.createdAt,
      })
      .from(documentConsultations)
      .innerJoin(consultee, eq(consultee.id, documentConsultations.consulteeId))
      .innerJoin(asker, eq(asker.id, documentConsultations.askedById))
      .where(eq(documentConsultations.documentId, documentId))
      .orderBy(asc(documentConsultations.createdAt)),
    db
      .select({
        departmentId: documentDistributions.departmentId,
        userId: documentDistributions.userId,
        departmentName: departments.name,
        userName: receiver.name,
      })
      .from(documentDistributions)
      .leftJoin(departments, eq(departments.id, documentDistributions.departmentId))
      .leftJoin(receiver, eq(receiver.id, documentDistributions.userId))
      .where(eq(documentDistributions.documentId, documentId)),
    db
      .select({ id: outgoingDocuments.id, symbol: outgoingDocuments.symbol, subject: outgoingDocuments.subject, status: outgoingDocuments.status })
      .from(outgoingDocuments)
      .where(eq(outgoingDocuments.correctsId, documentId)),
    row.doc.correctsId
      ? db
          .select({ id: outgoingDocuments.id, symbol: outgoingDocuments.symbol, subject: outgoingDocuments.subject })
          .from(outgoingDocuments)
          .where(eq(outgoingDocuments.id, row.doc.correctsId))
      : Promise.resolve([]),
    row.doc.repliesToId
      ? db
          .select({ id: incomingDocuments.id, arrivalNumber: incomingDocuments.arrivalNumber, originalSymbol: incomingDocuments.originalSymbol, senderName: incomingDocuments.senderName })
          .from(incomingDocuments)
          .where(eq(incomingDocuments.id, row.doc.repliesToId))
      : Promise.resolve([]),
  ]);
  return {
    ...row,
    versions,
    events,
    consultations,
    distributions,
    correctedBy: corrections,
    corrects: corrects[0] ?? null,
    replyTo: replyTo[0] ?? null,
  };
}

export type OutgoingDetail = NonNullable<Awaited<ReturnType<typeof getOutgoingDetail>>>;

export async function getVersionFile(documentId: string, version?: number) {
  const [row] = await db
    .select({
      version: documentVersions.version,
      storageKey: documentVersions.storageKey,
      sha256: documentVersions.sha256,
      slots: documentVersions.slots,
      symbol: outgoingDocuments.symbol,
      verifyCode: outgoingDocuments.verifyCode,
    })
    .from(documentVersions)
    .innerJoin(outgoingDocuments, eq(outgoingDocuments.id, documentVersions.documentId))
    .where(
      and(
        eq(documentVersions.documentId, documentId),
        version ? eq(documentVersions.version, version) : eq(documentVersions.version, outgoingDocuments.currentVersion),
      ),
    );
  return row ?? null;
}

export async function getSourceFile(documentId: string, version: number) {
  const [row] = await db
    .select({
      storageKey: documentVersions.sourceStorageKey,
      fileName: documentVersions.sourceFileName,
      mimeType: documentVersions.sourceMimeType,
    })
    .from(documentVersions)
    .where(and(eq(documentVersions.documentId, documentId), eq(documentVersions.version, version)));
  return row?.storageKey ? { ...row, storageKey: row.storageKey } : null;
}

export function incomingVisibility(me: DocActor): SQL | undefined {
  if (isClerk(me.role)) return undefined;
  return or(
    eq(incomingDocuments.leaderId, me.id),
    exists(
      db
        .select({ id: incomingAssignments.id })
        .from(incomingAssignments)
        .where(
          and(
            eq(incomingAssignments.incomingId, incomingDocuments.id),
            or(eq(incomingAssignments.userId, me.id), eq(incomingAssignments.departmentId, me.departmentId)),
          ),
        ),
    ),
  );
}

function activeAssignment(me: DocActor, roles: ("LEAD" | "COORDINATE" | "INFORM")[]) {
  return exists(
    db
      .select({ id: incomingAssignments.id })
      .from(incomingAssignments)
      .where(
        and(
          eq(incomingAssignments.incomingId, incomingDocuments.id),
          eq(incomingAssignments.active, true),
          inArray(incomingAssignments.role, roles),
          or(eq(incomingAssignments.userId, me.id), eq(incomingAssignments.departmentId, me.departmentId)),
        ),
      ),
  );
}

export type IncomingScope = "todo" | "related" | "all";
export type IncomingFilters = { q?: string; status?: IncomingStatus; scope: IncomingScope; page: number };

export async function searchIncoming(me: DocActor, filters: IncomingFilters) {
  const q = filters.q && `%${escapeLike(filters.q)}%`;
  const todo = or(
    isClerk(me.role) ? eq(incomingDocuments.status, "RECEIVED") : undefined,
    and(eq(incomingDocuments.status, "DIRECTING"), eq(incomingDocuments.leaderId, me.id)),
    and(eq(incomingDocuments.status, "PROCESSING"), activeAssignment(me, ["LEAD", "COORDINATE"])),
  );
  const related = or(eq(incomingDocuments.leaderId, me.id), activeAssignment(me, ["LEAD", "COORDINATE", "INFORM"]));
  const where = and(
    incomingVisibility(me),
    filters.scope === "todo" ? todo : undefined,
    filters.scope === "related" ? related : undefined,
    filters.status ? eq(incomingDocuments.status, filters.status) : undefined,
    q
      ? or(ilike(incomingDocuments.subject, q), ilike(incomingDocuments.originalSymbol, q), ilike(incomingDocuments.senderName, q))
      : undefined,
  );
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: incomingDocuments.id,
        arrivalNumber: incomingDocuments.arrivalNumber,
        year: documentRegisters.year,
        receivedAt: incomingDocuments.receivedAt,
        senderName: incomingDocuments.senderName,
        originalSymbol: incomingDocuments.originalSymbol,
        subject: incomingDocuments.subject,
        status: incomingDocuments.status,
        urgency: incomingDocuments.urgency,
        deadline: incomingDocuments.deadline,
        completedAt: incomingDocuments.completedAt,
      })
      .from(incomingDocuments)
      .innerJoin(documentRegisters, eq(documentRegisters.id, incomingDocuments.registerId))
      .where(where)
      .orderBy(desc(incomingDocuments.receivedAt), desc(incomingDocuments.id))
      .limit(PAGE_SIZE)
      .offset((filters.page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(incomingDocuments).where(where),
  ]);
  const today = vietnamToday();
  return { rows: rows.map((r) => ({ ...r, situation: incomingSituation(r, today) })), total };
}

export type IncomingRow = Awaited<ReturnType<typeof searchIncoming>>["rows"][number];

export async function canViewIncoming(incomingId: string, me: DocActor) {
  const [row] = await db
    .select({ id: incomingDocuments.id })
    .from(incomingDocuments)
    .where(and(eq(incomingDocuments.id, incomingId), incomingVisibility(me)));
  return Boolean(row);
}

export async function getIncomingDetail(incomingId: string) {
  const [row] = await db
    .select({
      doc: incomingDocuments,
      registerName: documentRegisters.name,
      year: documentRegisters.year,
      leaderName: leader.name,
      receivedByName: actor.name,
      sourceSymbol: outgoingDocuments.symbol,
      sourceVerifyCode: outgoingDocuments.verifyCode,
    })
    .from(incomingDocuments)
    .innerJoin(documentRegisters, eq(documentRegisters.id, incomingDocuments.registerId))
    .innerJoin(actor, eq(actor.id, incomingDocuments.receivedById))
    .leftJoin(leader, eq(leader.id, incomingDocuments.leaderId))
    .leftJoin(outgoingDocuments, eq(outgoingDocuments.id, incomingDocuments.sourceOutgoingId))
    .where(eq(incomingDocuments.id, incomingId));
  if (!row) return null;
  const [assignments, events, replies] = await Promise.all([
    db
      .select({
        id: incomingAssignments.id,
        role: incomingAssignments.role,
        active: incomingAssignments.active,
        userId: incomingAssignments.userId,
        departmentId: incomingAssignments.departmentId,
        userName: assignee.name,
        departmentName: departments.name,
      })
      .from(incomingAssignments)
      .leftJoin(assignee, eq(assignee.id, incomingAssignments.userId))
      .leftJoin(departments, eq(departments.id, incomingAssignments.departmentId))
      .where(eq(incomingAssignments.incomingId, incomingId))
      .orderBy(asc(incomingAssignments.createdAt)),
    db
      .select({
        id: documentEvents.id,
        action: documentEvents.action,
        comment: documentEvents.comment,
        createdAt: documentEvents.createdAt,
        actorName: actor.name,
      })
      .from(documentEvents)
      .innerJoin(actor, eq(actor.id, documentEvents.actorId))
      .where(eq(documentEvents.incomingId, incomingId))
      .orderBy(asc(documentEvents.createdAt)),
    db
      .select({ id: outgoingDocuments.id, symbol: outgoingDocuments.symbol, subject: outgoingDocuments.subject, status: outgoingDocuments.status })
      .from(outgoingDocuments)
      .where(eq(outgoingDocuments.repliesToId, incomingId)),
  ]);
  return { ...row, assignments, events, replies, situation: incomingSituation(row.doc, vietnamToday()) };
}

export type IncomingDetail = NonNullable<Awaited<ReturnType<typeof getIncomingDetail>>>;

export async function getIncomingReport(year: number) {
  const rows = await db
    .select({
      status: incomingDocuments.status,
      deadline: incomingDocuments.deadline,
      completedAt: incomingDocuments.completedAt,
    })
    .from(incomingDocuments)
    .innerJoin(documentRegisters, eq(documentRegisters.id, incomingDocuments.registerId))
    .where(eq(documentRegisters.year, year));
  const today = vietnamToday();
  const report = { total: rows.length, ON_TIME: 0, LATE: 0, OVERDUE: 0, IN_PROGRESS: 0, NO_DEADLINE: 0, CANCELLED: 0 };
  for (const row of rows) report[incomingSituation(row, today)]++;
  return report;
}

export type IncomingReport = Awaited<ReturnType<typeof getIncomingReport>>;

export async function getRegisterEntries(registerId: string) {
  const [register] = await db.select().from(documentRegisters).where(eq(documentRegisters.id, registerId));
  if (!register) return null;
  if (register.direction === "OUT") {
    const rows = await db
      .select({
        id: outgoingDocuments.id,
        number: outgoingDocuments.number,
        symbol: outgoingDocuments.symbol,
        issuedAt: outgoingDocuments.issuedAt,
        kind: outgoingDocuments.kind,
        subject: outgoingDocuments.subject,
        signerName: signer.name,
        receivers: outgoingDocuments.receivers,
        copies: outgoingDocuments.copies,
        departmentCode: departments.code,
        status: outgoingDocuments.status,
        recallReason: outgoingDocuments.recallReason,
        urgency: outgoingDocuments.urgency,
      })
      .from(outgoingDocuments)
      .innerJoin(signer, eq(signer.id, outgoingDocuments.signerId))
      .innerJoin(departments, eq(departments.id, outgoingDocuments.departmentId))
      .where(eq(outgoingDocuments.registerId, registerId))
      .orderBy(asc(outgoingDocuments.number));
    return { register, outgoing: rows, incoming: [] };
  }
  const rows = await db
    .select({
      id: incomingDocuments.id,
      arrivalNumber: incomingDocuments.arrivalNumber,
      receivedAt: incomingDocuments.receivedAt,
      senderName: incomingDocuments.senderName,
      originalSymbol: incomingDocuments.originalSymbol,
      originalDate: incomingDocuments.originalDate,
      kindName: incomingDocuments.kindName,
      subject: incomingDocuments.subject,
      directedAt: incomingDocuments.directedAt,
      deadline: incomingDocuments.deadline,
      status: incomingDocuments.status,
    })
    .from(incomingDocuments)
    .where(eq(incomingDocuments.registerId, registerId))
    .orderBy(asc(incomingDocuments.arrivalNumber));
  const assigned = rows.length
    ? await db
        .select({
          incomingId: incomingAssignments.incomingId,
          role: incomingAssignments.role,
          name: sql<string>`coalesce(${departments.name}, ${assignee.name})`,
        })
        .from(incomingAssignments)
        .leftJoin(departments, eq(departments.id, incomingAssignments.departmentId))
        .leftJoin(assignee, eq(assignee.id, incomingAssignments.userId))
        .where(and(inArray(incomingAssignments.incomingId, rows.map((r) => r.id)), eq(incomingAssignments.active, true)))
    : [];
  return {
    register,
    outgoing: [],
    incoming: rows.map((r) => ({ ...r, recipients: assigned.filter((a) => a.incomingId === r.id) })),
  };
}

export async function getVerifyInfo(code: string) {
  const [row] = await db
    .select({
      id: outgoingDocuments.id,
      kind: outgoingDocuments.kind,
      status: outgoingDocuments.status,
      subject: outgoingDocuments.subject,
      symbol: outgoingDocuments.symbol,
      issuedAt: outgoingDocuments.issuedAt,
      recalledAt: outgoingDocuments.recalledAt,
      recallReason: outgoingDocuments.recallReason,
      signerName: signer.name,
      signerTitle: outgoingDocuments.signerTitle,
      currentVersion: outgoingDocuments.currentVersion,
    })
    .from(outgoingDocuments)
    .innerJoin(signer, eq(signer.id, outgoingDocuments.signerId))
    .where(eq(outgoingDocuments.verifyCode, code));
  if (!row) return null;
  const versions = await db
    .select({
      version: documentVersions.version,
      label: documentVersions.label,
      sha256: documentVersions.sha256,
      signed: documentVersions.signed,
      storageKey: documentVersions.storageKey,
      createdAt: documentVersions.createdAt,
    })
    .from(documentVersions)
    .where(eq(documentVersions.documentId, row.id))
    .orderBy(desc(documentVersions.version));
  return { ...row, versions };
}

export async function listIncomingOptions(me: DocActor) {
  return db
    .select({ id: incomingDocuments.id, arrivalNumber: incomingDocuments.arrivalNumber, originalSymbol: incomingDocuments.originalSymbol, subject: incomingDocuments.subject })
    .from(incomingDocuments)
    .where(and(incomingVisibility(me), inArray(incomingDocuments.status, ["PROCESSING", "DIRECTING"])))
    .orderBy(desc(incomingDocuments.receivedAt))
    .limit(100);
}

export async function listUserTitles() {
  return db.select({ id: user.id, name: user.name, role: user.role, departmentId: user.departmentId }).from(user).where(sql`${user.banned} is not true`).orderBy(asc(user.name));
}

export async function listDocumentPeople() {
  const [rows, departmentRows] = await Promise.all([
    db
      .select({ id: user.id, name: user.name, role: user.role, departmentName: departments.name })
      .from(user)
      .innerJoin(departments, eq(departments.id, user.departmentId))
      .where(sql`${user.banned} is not true`)
      .orderBy(asc(user.name)),
    db.select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name)),
  ]);
  const heads = new Set((await db.select({ headId: departments.headId }).from(departments)).map((d) => d.headId).filter(Boolean));
  const rank = (role: string | null, id: string) => {
    const roles = parseRoles(role);
    return roles.includes("ceo") ? 0 : roles.includes("cfo") ? 1 : heads.has(id) ? 2 : 3;
  };
  const people = rows
    .map((r) => ({ id: r.id, name: r.name, title: titleForRoles(r.role), departmentName: r.departmentName, leader: rank(r.role, r.id) < 3, rank: rank(r.role, r.id) }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "vi"));
  return { people, departments: departmentRows };
}

export async function getRequestOutgoing(requestId: string, me: DocActor) {
  const [row] = await db
    .select({
      id: outgoingDocuments.id,
      kind: outgoingDocuments.kind,
      status: outgoingDocuments.status,
      subject: outgoingDocuments.subject,
      symbol: outgoingDocuments.symbol,
      issuedAt: outgoingDocuments.issuedAt,
      signedAt: outgoingDocuments.signedAt,
      currentVersion: outgoingDocuments.currentVersion,
      signerName: signer.name,
      signerTitle: outgoingDocuments.signerTitle,
    })
    .from(outgoingDocuments)
    .innerJoin(signer, eq(signer.id, outgoingDocuments.signerId))
    .where(eq(outgoingDocuments.requestId, requestId));
  if (!row) return null;
  return { ...row, canOpen: await canViewOutgoing(row.id, me) };
}

export type RequestOutgoing = NonNullable<Awaited<ReturnType<typeof getRequestOutgoing>>>;
