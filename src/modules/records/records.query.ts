import { and, asc, desc, eq, exists, inArray, isNull, ne, notExists, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { DOCUMENT_KIND_META } from "@/modules/documents/documents.constant";
import { isClerk } from "@/modules/documents/documents.query";
import { incomingAssignments, incomingDocuments, outgoingDocuments } from "@/modules/documents/documents.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { parseRoles } from "@/shared/libs/role.lib";
import { signingEnvelopes } from "@/modules/signing/signing.schema";

import { type CaseItemKind, DESTRUCTION_DECIDER_ROLES, PERMANENT_RETENTION } from "./records.constant";
import type { FileListRow } from "./records.pdf";
import { archiveTransfers, caseFileItems, caseFiles, recordDestructions } from "./records.schema";
import { retentionExpired, retentionExpiresOn, sortByDocumentDate } from "./records.service";

export const isRecordsDirector = (role: string | null | undefined) =>
  parseRoles(role).some((r) => (DESTRUCTION_DECIDER_ROLES as readonly string[]).includes(r));

export type RecordsActor = { id: string; role?: string | null; departmentId: string };

export async function headedDepartments(userId: string) {
  return db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.headId, userId));
}

export async function recordsAccess(me: RecordsActor) {
  const clerk = isClerk(me.role);
  const headed = (await headedDepartments(me.id)).map((d) => d.id);
  return { clerk, headed, canCreate: clerk || headed.length > 0 };
}

export type RecordsAccess = Awaited<ReturnType<typeof recordsAccess>>;

function visible(me: RecordsActor, access: RecordsAccess): SQL | undefined {
  if (access.clerk) return undefined;
  return or(eq(caseFiles.keeperId, me.id), access.headed.length ? inArray(caseFiles.ownerDepartmentId, access.headed) : undefined);
}

export function canManageFile(me: RecordsActor, access: RecordsAccess, file: { keeperId: string; ownerDepartmentId: string }) {
  return access.clerk || file.keeperId === me.id || access.headed.includes(file.ownerDepartmentId);
}

const keeper = alias(user, "keeper");

export async function listCaseFiles(me: RecordsActor, access: RecordsAccess, year: number) {
  return db
    .select({
      id: caseFiles.id,
      code: caseFiles.code,
      title: caseFiles.title,
      year: caseFiles.year,
      retention: caseFiles.retention,
      status: caseFiles.status,
      departmentId: caseFiles.ownerDepartmentId,
      departmentName: departments.name,
      keeperName: keeper.name,
      closedAt: caseFiles.closedAt,
      archivedAt: caseFiles.archivedAt,
      note: caseFiles.note,
      archiveTransferId: caseFiles.archiveTransferId,
      itemCount: sql<number>`(select count(*)::int from ${caseFileItems} where ${caseFileItems.caseFileId} = ${caseFiles.id})`,
    })
    .from(caseFiles)
    .innerJoin(departments, eq(departments.id, caseFiles.ownerDepartmentId))
    .innerJoin(keeper, eq(keeper.id, caseFiles.keeperId))
    .where(and(eq(caseFiles.year, year), visible(me, access)))
    .orderBy(asc(departments.name), asc(caseFiles.code));
}

export type CaseFileRow = Awaited<ReturnType<typeof listCaseFiles>>[number];

export async function listCaseFileYears() {
  const rows = await db.selectDistinct({ year: caseFiles.year }).from(caseFiles).orderBy(desc(caseFiles.year));
  return rows.map((r) => r.year);
}

const closer = alias(user, "closer");
const archiver = alias(user, "archiver");
const requester = alias(user, "requester");

export async function getCaseFile(caseFileId: string) {
  const [file] = await db
    .select({
      file: caseFiles,
      departmentName: departments.name,
      keeperName: keeper.name,
      closedByName: closer.name,
      archivedByName: archiver.name,
      transfer: {
        id: archiveTransfers.id,
        code: archiveTransfers.code,
        status: archiveTransfers.status,
        envelopeId: archiveTransfers.envelopeId,
        createdById: archiveTransfers.createdById,
      },
      destruction: {
        code: recordDestructions.code,
        status: recordDestructions.status,
        decisionNumber: recordDestructions.decisionNumber,
        decisionDate: recordDestructions.decisionDate,
        destroyedOn: recordDestructions.destroyedOn,
      },
    })
    .from(caseFiles)
    .innerJoin(departments, eq(departments.id, caseFiles.ownerDepartmentId))
    .innerJoin(keeper, eq(keeper.id, caseFiles.keeperId))
    .leftJoin(closer, eq(closer.id, caseFiles.closedById))
    .leftJoin(archiver, eq(archiver.id, caseFiles.archivedById))
    .leftJoin(archiveTransfers, eq(archiveTransfers.id, caseFiles.archiveTransferId))
    .leftJoin(recordDestructions, eq(recordDestructions.id, caseFiles.destructionId))
    .where(eq(caseFiles.id, caseFileId));
  if (!file) return null;
  const rows = await db
    .select({
      id: caseFileItems.id,
      pages: caseFileItems.pages,
      addedAt: caseFileItems.addedAt,
      outgoingId: outgoingDocuments.id,
      outKind: outgoingDocuments.kind,
      outSymbol: outgoingDocuments.symbol,
      outSubject: outgoingDocuments.subject,
      outIssuedAt: outgoingDocuments.issuedAt,
      incomingId: incomingDocuments.id,
      inSymbol: incomingDocuments.originalSymbol,
      inDate: incomingDocuments.originalDate,
      inKind: incomingDocuments.kindName,
      inSubject: incomingDocuments.subject,
      inSender: incomingDocuments.senderName,
      requestId: requests.id,
      reqCode: requests.code,
      reqTitle: requests.title,
      reqSubmittedAt: requests.submittedAt,
      reqType: requestTypes.name,
      reqBy: requester.name,
    })
    .from(caseFileItems)
    .leftJoin(outgoingDocuments, eq(outgoingDocuments.id, caseFileItems.outgoingId))
    .leftJoin(incomingDocuments, eq(incomingDocuments.id, caseFileItems.incomingId))
    .leftJoin(requests, eq(requests.id, caseFileItems.requestId))
    .leftJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .leftJoin(requester, eq(requester.id, requests.requesterId))
    .where(eq(caseFileItems.caseFileId, caseFileId));
  const items = rows.map((r) => {
    if (r.outgoingId) {
      return {
        id: r.id,
        kind: "OUTGOING" as CaseItemKind,
        href: `/workspace/documents/outgoing/${r.outgoingId}`,
        symbol: r.outSymbol ?? "",
        date: r.outIssuedAt as Date | string | null,
        summary: `${DOCUMENT_KIND_META[r.outKind!].label}: ${r.outSubject}`,
        author: null as string | null,
        pages: r.pages,
      };
    }
    if (r.incomingId) {
      return {
        id: r.id,
        kind: "INCOMING" as CaseItemKind,
        href: `/workspace/documents/incoming/${r.incomingId}`,
        symbol: r.inSymbol ?? "",
        date: r.inDate as Date | string | null,
        summary: `${r.inKind}: ${r.inSubject}`,
        author: r.inSender,
        pages: r.pages,
      };
    }
    return {
      id: r.id,
      kind: "REQUEST" as CaseItemKind,
      href: `/workspace/approvals/${r.requestId}`,
      symbol: r.reqCode ?? "",
      date: r.reqSubmittedAt as Date | string | null,
      summary: `${r.reqType}: ${r.reqTitle}`,
      author: r.reqBy,
      pages: r.pages,
    };
  });
  return { ...file, items: sortByDocumentDate(items) };
}

export type CaseFileDetail = NonNullable<Awaited<ReturnType<typeof getCaseFile>>>;

export async function attachableDocuments(access: RecordsAccess, ownerDepartmentId: string, onlyId?: string) {
  const scoped = !access.clerk;
  const [outgoing, incoming, requestRows] = await Promise.all([
    db
      .select({ id: outgoingDocuments.id, symbol: outgoingDocuments.symbol, subject: outgoingDocuments.subject, kind: outgoingDocuments.kind })
      .from(outgoingDocuments)
      .where(
        and(
          inArray(outgoingDocuments.status, ["ISSUED", "RECALLED"]),
          onlyId ? eq(outgoingDocuments.id, onlyId) : undefined,
          scoped ? eq(outgoingDocuments.departmentId, ownerDepartmentId) : undefined,
          notExists(db.select({ id: caseFileItems.id }).from(caseFileItems).where(eq(caseFileItems.outgoingId, outgoingDocuments.id))),
        ),
      )
      .orderBy(desc(outgoingDocuments.issuedAt))
      .limit(300),
    db
      .select({ id: incomingDocuments.id, symbol: incomingDocuments.originalSymbol, subject: incomingDocuments.subject, sender: incomingDocuments.senderName })
      .from(incomingDocuments)
      .where(
        and(
          onlyId ? eq(incomingDocuments.id, onlyId) : undefined,
          scoped
            ? exists(
                db
                  .select({ id: incomingAssignments.id })
                  .from(incomingAssignments)
                  .leftJoin(user, eq(user.id, incomingAssignments.userId))
                  .where(
                    and(
                      eq(incomingAssignments.incomingId, incomingDocuments.id),
                      or(eq(incomingAssignments.departmentId, ownerDepartmentId), eq(user.departmentId, ownerDepartmentId)),
                    ),
                  ),
              )
            : undefined,
          notExists(db.select({ id: caseFileItems.id }).from(caseFileItems).where(eq(caseFileItems.incomingId, incomingDocuments.id))),
        ),
      )
      .orderBy(desc(incomingDocuments.receivedAt))
      .limit(300),
    db
      .select({ id: requests.id, code: requests.code, title: requests.title })
      .from(requests)
      .where(
        and(
          ne(requests.status, "DRAFT"),
          onlyId ? eq(requests.id, onlyId) : undefined,
          scoped ? eq(requests.departmentId, ownerDepartmentId) : undefined,
          notExists(db.select({ id: caseFileItems.id }).from(caseFileItems).where(eq(caseFileItems.requestId, requests.id))),
        ),
      )
      .orderBy(desc(requests.submittedAt))
      .limit(300),
  ]);
  return {
    OUTGOING: outgoing.map((d) => ({ value: d.id, label: `${d.symbol ?? ""} · ${DOCUMENT_KIND_META[d.kind].label}: ${d.subject}` })),
    INCOMING: incoming.map((d) => ({ value: d.id, label: `${d.symbol} · ${d.sender}: ${d.subject}` })),
    REQUEST: requestRows.map((d) => ({ value: d.id, label: `${d.code ?? ""} · ${d.title}` })),
  };
}

export type AttachableDocuments = Awaited<ReturnType<typeof attachableDocuments>>;

export async function overdueArchiveCount(access: RecordsAccess) {
  if (!access.clerk) return 0;
  const [row] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(caseFiles)
    .where(and(eq(caseFiles.status, "CLOSED"), isNull(caseFiles.archivedAt), sql`${caseFiles.closedAt} < now() - interval '1 year'`));
  return row.total;
}

export async function fileListRows(caseFileIds: string[]): Promise<FileListRow[]> {
  if (caseFileIds.length === 0) return [];
  const rows = await db
    .select({
      code: caseFiles.code,
      year: caseFiles.year,
      title: caseFiles.title,
      retention: caseFiles.retention,
      note: caseFiles.note,
      pages: sql<number | null>`(select case when bool_and(${caseFileItems.pages} is not null) then sum(${caseFileItems.pages})::int end from ${caseFileItems} where ${caseFileItems.caseFileId} = "case_files"."id")`,
    })
    .from(caseFiles)
    .where(inArray(caseFiles.id, caseFileIds))
    .orderBy(asc(caseFiles.year), asc(caseFiles.code));
  return rows.map((r) => ({
    code: r.code,
    year: r.year,
    title: r.title,
    period: String(r.year),
    retention: r.retention,
    pages: r.pages ? String(r.pages) : "",
    note: r.note ?? "",
  }));
}

export async function listExpiredFiles(today: string) {
  const rows = await db
    .select({
      id: caseFiles.id,
      code: caseFiles.code,
      year: caseFiles.year,
      title: caseFiles.title,
      retention: caseFiles.retention,
      closedAt: caseFiles.closedAt,
      archivedAt: caseFiles.archivedAt,
      departmentName: departments.name,
    })
    .from(caseFiles)
    .innerJoin(departments, eq(departments.id, caseFiles.ownerDepartmentId))
    .where(and(eq(caseFiles.status, "ARCHIVED"), isNull(caseFiles.destructionId), ne(caseFiles.retention, PERMANENT_RETENTION)))
    .orderBy(asc(caseFiles.year), asc(caseFiles.code));
  return rows
    .filter((r) => retentionExpired(r.retention, r.closedAt, today))
    .map((r) => ({ ...r, expiresOn: retentionExpiresOn(r.retention, r.closedAt!)! }));
}

export type ExpiredFileRow = Awaited<ReturnType<typeof listExpiredFiles>>[number];

const decider = alias(user, "decider");

export async function listDestructions() {
  return db
    .select({
      id: recordDestructions.id,
      code: recordDestructions.code,
      status: recordDestructions.status,
      reason: recordDestructions.reason,
      envelopeId: recordDestructions.envelopeId,
      envelopeStatus: signingEnvelopes.status,
      decisionNumber: recordDestructions.decisionNumber,
      decisionDate: recordDestructions.decisionDate,
      decidedByName: decider.name,
      decisionDocumentId: recordDestructions.decisionDocumentId,
      decisionStatus: outgoingDocuments.status,
      destroyedOn: recordDestructions.destroyedOn,
      method: recordDestructions.method,
      createdById: recordDestructions.createdById,
      createdAt: recordDestructions.createdAt,
      fileCount: sql<number>`(select count(*)::int from ${caseFiles} where ${caseFiles.destructionId} = ${recordDestructions.id})`,
    })
    .from(recordDestructions)
    .leftJoin(signingEnvelopes, eq(signingEnvelopes.id, recordDestructions.envelopeId))
    .leftJoin(decider, eq(decider.id, recordDestructions.decidedById))
    .leftJoin(outgoingDocuments, eq(outgoingDocuments.id, recordDestructions.decisionDocumentId))
    .orderBy(desc(recordDestructions.createdAt))
    .limit(100);
}

export type DestructionRow = Awaited<ReturnType<typeof listDestructions>>[number];

export async function destructionFiles(destructionId: string) {
  const ids = await db.select({ id: caseFiles.id }).from(caseFiles).where(eq(caseFiles.destructionId, destructionId));
  return fileListRows(ids.map((r) => r.id));
}

export async function pendingTransfers() {
  return db
    .select({ id: archiveTransfers.id, code: archiveTransfers.code, envelopeId: archiveTransfers.envelopeId, departmentName: departments.name })
    .from(archiveTransfers)
    .innerJoin(departments, eq(departments.id, archiveTransfers.departmentId))
    .where(eq(archiveTransfers.status, "SIGNING"))
    .orderBy(desc(archiveTransfers.createdAt));
}
