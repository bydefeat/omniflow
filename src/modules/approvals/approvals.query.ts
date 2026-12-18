import { type AnyColumn, and, asc, count, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getActiveDelegators } from "@/modules/delegations/delegations.query";
import { departments } from "@/modules/departments/departments.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { attachments, requestComments, requestFollowers, requestRevisions, requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { db } from "@/shared/libs/db.lib";
import { APP_TIME_ZONE } from "@/shared/libs/format.lib";
import { escapeLike, PAGE_SIZE } from "@/shared/libs/list-params.lib";
import { parseRoles } from "@/shared/libs/role.lib";

import { approvalLimits, approvals, requestConsultations, stepInstances } from "./approvals.schema";
import { decideAct, hasApproverRole } from "./approvals.service";

export async function getActorContext(userId: string) {
  const [[me], delegators] = await Promise.all([
    db.select({ role: user.role }).from(user).where(eq(user.id, userId)),
    getActiveDelegators(userId),
  ]);
  return { id: userId, roles: parseRoles(me?.role), delegators };
}

export type ActorContext = Awaited<ReturnType<typeof getActorContext>>;

function pendingFor(actor: ActorContext) {
  return and(
    eq(approvals.result, "WAITING"),
    eq(requests.status, "IN_REVIEW"),
    ne(requests.requesterId, actor.id),
    or(
      eq(approvals.approverId, actor.id),
      ...actor.delegators.map((d) => and(eq(approvals.approverId, d.id), ne(requests.requesterId, d.id))),
    ),
  );
}

export async function canAccessApprovals(userId: string) {
  const actor = await getActorContext(userId);
  if (hasApproverRole(actor.roles) || actor.delegators.length > 0) return true;
  const [subordinate] = await db.select({ id: user.id }).from(user).where(eq(user.managerId, userId)).limit(1);
  if (subordinate) return true;
  const [involved] = await db
    .select({ id: approvals.id })
    .from(approvals)
    .where(or(eq(approvals.approverId, userId), eq(approvals.actedById, userId), eq(approvals.onBehalfOfId, userId)))
    .limit(1);
  if (involved) return true;
  const [consulted] = await db
    .select({ id: requestConsultations.id })
    .from(requestConsultations)
    .where(eq(requestConsultations.askedToId, userId))
    .limit(1);
  return Boolean(consulted);
}

const requester = alias(user, "requester");

export type PendingScope = "mine" | "delegated";
export type PendingFilters = { q?: string; typeId?: string; scope?: PendingScope; overdue?: "1"; page: number };

function searchText(q: string | undefined, ...columns: AnyColumn[]) {
  if (!q) return undefined;
  const pattern = `%${escapeLike(q)}%`;
  return or(...columns.map((column) => ilike(column, pattern)));
}

function pendingWhere(actor: ActorContext, filters: Omit<PendingFilters, "page">) {
  const mine = eq(approvals.approverId, actor.id);
  return and(
    pendingFor(actor),
    filters.scope === "mine" ? mine : undefined,
    filters.scope === "delegated" ? ne(approvals.approverId, actor.id) : undefined,
    filters.typeId ? eq(requests.requestTypeId, filters.typeId) : undefined,
    filters.overdue ? sql`${approvals.dueAt} < now()` : undefined,
    searchText(filters.q, requests.code, requests.title, requester.name),
  );
}

export async function searchPendingApprovals(userId: string, filters: PendingFilters) {
  const actor = await getActorContext(userId);
  const where = pendingWhere(actor, filters);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        approvalId: approvals.id,
        requestId: requests.id,
        code: requests.code,
        title: requests.title,
        totalAmount: requests.totalAmount,
        urgency: requests.urgency,
        round: requests.round,
        submittedAt: requests.submittedAt,
        typeName: requestTypes.name,
        requesterId: requests.requesterId,
        requesterName: requester.name,
        departmentName: departments.name,
        stepOrder: approvals.stepOrder,
        stepName: approvals.stepName,
        approverId: approvals.approverId,
        result: approvals.result,
        dueAt: approvals.dueAt,
        overdue: sql<boolean>`${approvals.dueAt} < now()`,
      })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
      .innerJoin(requester, eq(requester.id, requests.requesterId))
      .leftJoin(departments, eq(departments.id, requests.departmentId))
      .where(where)
      .orderBy(asc(approvals.dueAt), asc(approvals.id))
      .limit(PAGE_SIZE)
      .offset((filters.page - 1) * PAGE_SIZE),
    db
      .select({ total: count() })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .innerJoin(requester, eq(requester.id, requests.requesterId))
      .where(where),
  ]);

  return {
    total,
    hasDelegators: actor.delegators.length > 0,
    rows: rows.map((row) => {
      const decision = decideAct(row, actor.id, actor.delegators.map((d) => d.id));
      const onBehalfOfId = decision.allowed ? decision.onBehalfOfId : null;
      return { ...row, onBehalfOfName: actor.delegators.find((d) => d.id === onBehalfOfId)?.name ?? null };
    }),
  };
}

export async function summarizePendingApprovals(userId: string) {
  const actor = await getActorContext(userId);
  const [row] = await db
    .select({ total: count(), overdue: sql<number>`count(*) filter (where ${approvals.dueAt} < now())::int` })
    .from(approvals)
    .innerJoin(requests, eq(requests.id, approvals.requestId))
    .where(pendingFor(actor));
  return row;
}

export type PendingApprovalRow = Awaited<ReturnType<typeof searchPendingApprovals>>["rows"][number];

export async function countPendingApprovals(userId: string) {
  const actor = await getActorContext(userId);
  const [row] = await db
    .select({ total: count() })
    .from(approvals)
    .innerJoin(requests, eq(requests.id, approvals.requestId))
    .where(pendingFor(actor));
  const [consults] = await db
    .select({ total: count() })
    .from(requestConsultations)
    .where(and(eq(requestConsultations.askedToId, userId), sql`${requestConsultations.answeredAt} is null`));
  return row.total + consults.total;
}

const onBehalfOf = alias(user, "on_behalf_of");
const actedBy = alias(user, "acted_by");

export type HistoryFilters = { q?: string; result?: "APPROVED" | "REJECTED" | "RETURNED"; page: number };

export async function searchApprovalHistory(userId: string, filters: HistoryFilters) {
  const where = and(
    or(eq(approvals.actedById, userId), eq(approvals.onBehalfOfId, userId)),
    filters.result ? eq(approvals.result, filters.result) : undefined,
    searchText(filters.q, requests.code, requests.title, requester.name),
  );
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        approvalId: approvals.id,
        requestId: requests.id,
        code: requests.code,
        title: requests.title,
        typeName: requestTypes.name,
        requesterName: requester.name,
        stepName: approvals.stepName,
        result: approvals.result,
        comment: approvals.comment,
        decidedAt: approvals.decidedAt,
        onBehalfOfName: onBehalfOf.name,
        actedByName: actedBy.name,
        actedByDelegate: sql<boolean>`${approvals.actedById} <> ${userId}`,
      })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
      .innerJoin(requester, eq(requester.id, requests.requesterId))
      .leftJoin(onBehalfOf, eq(onBehalfOf.id, approvals.onBehalfOfId))
      .leftJoin(actedBy, eq(actedBy.id, approvals.actedById))
      .where(where)
      .orderBy(desc(approvals.decidedAt), desc(approvals.id))
      .limit(PAGE_SIZE)
      .offset((filters.page - 1) * PAGE_SIZE),
    db
      .select({ total: count() })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .innerJoin(requester, eq(requester.id, requests.requesterId))
      .where(where),
  ]);
  return { rows, total };
}

export type ApprovalHistoryRow = Awaited<ReturnType<typeof searchApprovalHistory>>["rows"][number];

const approver = alias(user, "approver");
const reassignedBy = alias(user, "reassigned_by");

const hasNoActiveAssignee = sql<boolean>`not exists (
  select 1 from "user" u where u.id = ${approvals.approverId} and (
    u.banned is not true
    or exists (
      select 1 from delegations d join "user" dg on dg.id = d.delegate_id
      where d.delegator_id = u.id and d.status = 'ACTIVE' and d.starts_at <= now() and d.ends_at > now()
        and dg.banned is not true
    )
  )
)`;

export async function getRequestFlow(requestId: string) {
  const [request] = await db
    .select({ status: requests.status, round: requests.round, cancelReason: requests.cancelReason })
    .from(requests)
    .where(eq(requests.id, requestId));
  if (!request) return null;
  const signer = alias(user, "signer");
  const askedBy = alias(user, "asked_by");
  const askedTo = alias(user, "asked_to");
  const [instances, rows, consultations, revisions] = await Promise.all([
    db
      .select()
      .from(stepInstances)
      .where(eq(stepInstances.requestId, requestId))
      .orderBy(asc(stepInstances.round), asc(stepInstances.stepOrder), asc(stepInstances.id)),
    db
      .select({
        id: approvals.id,
        stepInstanceId: approvals.stepInstanceId,
        round: approvals.round,
        stepOrder: approvals.stepOrder,
        stepName: approvals.stepName,
        result: approvals.result,
        comment: approvals.comment,
        required: approvals.required,
        approverName: approver.name,
        approverRole: approvals.approverRole,
        actedByName: actedBy.name,
        onBehalfOfName: onBehalfOf.name,
        reassignedByName: reassignedBy.name,
        reassignedAt: approvals.reassignedAt,
        escalatedFromId: approvals.escalatedFromId,
        contentHash: approvals.contentHash,
        signedAt: approvals.signedAt,
        createdAt: approvals.createdAt,
        dueAt: approvals.dueAt,
        decidedAt: approvals.decidedAt,
        overdue: sql<boolean>`${approvals.result} = 'WAITING' and ${approvals.dueAt} < now()`,
      })
      .from(approvals)
      .leftJoin(approver, eq(approver.id, approvals.approverId))
      .leftJoin(actedBy, eq(actedBy.id, approvals.actedById))
      .leftJoin(onBehalfOf, eq(onBehalfOf.id, approvals.onBehalfOfId))
      .leftJoin(reassignedBy, eq(reassignedBy.id, approvals.reassignedById))
      .where(eq(approvals.requestId, requestId))
      .orderBy(asc(approvals.createdAt), asc(approvals.id)),
    db
      .select({
        id: requestConsultations.id,
        round: requestConsultations.round,
        question: requestConsultations.question,
        answer: requestConsultations.answer,
        createdAt: requestConsultations.createdAt,
        answeredAt: requestConsultations.answeredAt,
        askedById: requestConsultations.askedById,
        askedToId: requestConsultations.askedToId,
        askedByName: askedBy.name,
        askedToName: askedTo.name,
      })
      .from(requestConsultations)
      .innerJoin(askedBy, eq(askedBy.id, requestConsultations.askedById))
      .innerJoin(askedTo, eq(askedTo.id, requestConsultations.askedToId))
      .where(eq(requestConsultations.requestId, requestId))
      .orderBy(asc(requestConsultations.createdAt)),
    db
      .select({
        revision: requestRevisions.revision,
        createdAt: requestRevisions.createdAt,
        sha256: requestRevisions.sha256,
        returnReason: requestRevisions.returnReason,
        signedAt: requestRevisions.signedAt,
        signerName: signer.name,
      })
      .from(requestRevisions)
      .leftJoin(signer, eq(signer.id, requestRevisions.signedById))
      .where(eq(requestRevisions.requestId, requestId))
      .orderBy(asc(requestRevisions.revision)),
  ]);

  const latest = new Map<string, string>();
  for (const i of instances) latest.set(`${i.round}:${i.stepOrder}`, i.id);
  return {
    ...request,
    instances: instances.map((i) => ({
      id: i.id,
      round: i.round,
      stepOrder: i.stepOrder,
      name: i.name,
      status: i.status,
      reason: i.reason,
      mode: i.config.mode,
      quorum: i.config.quorum,
      origin: i.config.origin,
      requiresSignature: i.config.requiresSignature,
      signerTitle: i.config.signerTitle,
      returnTarget: i.config.returnTarget,
      carried: Boolean(i.carriedFromId),
      live: latest.get(`${i.round}:${i.stepOrder}`) === i.id,
      activatedAt: i.activatedAt,
      completedAt: i.completedAt,
      approvals: rows.filter((r) => r.stepInstanceId === (i.carriedFromId ?? i.id)),
    })),
    legacy: rows.filter((r) => !r.stepInstanceId),
    consultations,
    revisions,
  };
}

export type RequestFlow = NonNullable<Awaited<ReturnType<typeof getRequestFlow>>>;

export async function getActionableApproval(requestId: string, userId: string) {
  const actor = await getActorContext(userId);
  const rows = await db
    .select({
      approvalId: approvals.id,
      stepName: approvals.stepName,
      result: approvals.result,
      approverId: approvals.approverId,
      requesterId: requests.requesterId,
      config: stepInstances.config,
    })
    .from(approvals)
    .innerJoin(requests, eq(requests.id, approvals.requestId))
    .innerJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
    .where(
      and(
        eq(approvals.requestId, requestId),
        eq(approvals.result, "WAITING"),
        eq(requests.status, "IN_REVIEW"),
        eq(stepInstances.status, "ACTIVE"),
      ),
    );
  const ranked = rows
    .map((row) => ({ row, decision: decideAct(row, actor.id, actor.delegators.map((d) => d.id)) }))
    .filter((r) => r.decision.allowed)
    .sort((a, b) => Number(a.row.approverId !== actor.id) - Number(b.row.approverId !== actor.id));
  const found = ranked[0];
  if (!found || !found.decision.allowed) return null;
  const onBehalfOfId = found.decision.onBehalfOfId;
  return {
    approvalId: found.row.approvalId,
    stepName: found.row.stepName,
    mode: found.row.config.mode,
    quorum: found.row.config.quorum,
    requiresSignature: found.row.config.requiresSignature,
    signerTitle: found.row.config.signerTitle,
    returnTarget: found.row.config.returnTarget,
    resumeFrom: found.row.config.resumeFrom,
    onBehalfOfName: actor.delegators.find((d) => d.id === onBehalfOfId)?.name ?? null,
  };
}

export const seesAllRequests = (roles: string[]) => roles.includes(ROLES.ADMIN) || roles.includes("ceo");

export function requestVisibility(actor: ActorContext) {
  if (seesAllRequests(actor.roles)) return undefined;
  const people = [actor.id, ...actor.delegators.map((d) => d.id)];
  return sql`(${requests.requesterId} = ${actor.id}
    or exists (select 1 from ${approvals} a where a.request_id = ${requests.id}
      and (a.approver_id = ${actor.id} or a.acted_by_id = ${actor.id} or a.on_behalf_of_id = ${actor.id}
        or (a.result = 'WAITING' and a.approver_id in ${people})))
    or exists (select 1 from ${requestFollowers} f where f.request_id = ${requests.id} and f.user_id = ${actor.id})
    or exists (select 1 from ${requestConsultations} c where c.request_id = ${requests.id} and (c.asked_to_id = ${actor.id} or c.asked_by_id = ${actor.id}))
    or (${requests.status} <> 'DRAFT' and exists (select 1 from ${departments} d where d.id = ${requests.departmentId} and d.head_id = ${actor.id})))`;
}

export async function canViewRequest(requestId: string, userId: string) {
  const actor = await getActorContext(userId);
  if (seesAllRequests(actor.roles)) return true;
  const [row] = await db
    .select({ id: requests.id })
    .from(requests)
    .where(and(eq(requests.id, requestId), requestVisibility(actor)));
  return Boolean(row);
}

export async function getLatestReturn(requestId: string) {
  const [row] = await db
    .select({
      stepName: approvals.stepName,
      comment: approvals.comment,
      actedByName: actedBy.name,
      decidedAt: approvals.decidedAt,
      resumeFrom: sql<string | null>`${stepInstances.config} ->> 'resumeFrom'`,
    })
    .from(approvals)
    .leftJoin(actedBy, eq(actedBy.id, approvals.actedById))
    .leftJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
    .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "RETURNED")))
    .orderBy(desc(approvals.decidedAt))
    .limit(1);
  return row ?? null;
}

export async function getWaitingRounds(requestId: string) {
  return db
    .select({
      approvalId: approvals.id,
      stepName: approvals.stepName,
      approverName: approver.name,
      requesterId: requests.requesterId,
      unassignable: hasNoActiveAssignee,
    })
    .from(approvals)
    .innerJoin(requests, eq(requests.id, approvals.requestId))
    .leftJoin(approver, eq(approver.id, approvals.approverId))
    .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "WAITING"), eq(requests.status, "IN_REVIEW")));
}

export type WaitingRound = Awaited<ReturnType<typeof getWaitingRounds>>[number];

export async function listUnassignableApprovals() {
  return db
    .select({
      approvalId: approvals.id,
      requestId: requests.id,
      code: requests.code,
      title: requests.title,
      stepName: approvals.stepName,
      approverName: approver.name,
      approverRole: approvals.approverRole,
      dueAt: approvals.dueAt,
    })
    .from(approvals)
    .innerJoin(requests, eq(requests.id, approvals.requestId))
    .leftJoin(approver, eq(approver.id, approvals.approverId))
    .where(and(eq(approvals.result, "WAITING"), eq(requests.status, "IN_REVIEW"), hasNoActiveAssignee))
    .orderBy(asc(approvals.dueAt));
}

export type UnassignableApprovalRow = Awaited<ReturnType<typeof listUnassignableApprovals>>[number];

export async function getAdminOverview() {
  const [[pending], [overdue], byApprover, byStep, unassignable] = await Promise.all([
    db.select({ total: count() }).from(requests).where(eq(requests.status, "IN_REVIEW")),
    db
      .select({ total: count() })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .where(and(eq(approvals.result, "WAITING"), eq(requests.status, "IN_REVIEW"), sql`${approvals.dueAt} < now()`)),
    db
      .select({ id: approver.id, name: approver.name, code: approver.employeeCode, total: count() })
      .from(approvals)
      .innerJoin(approver, eq(approver.id, approvals.approverId))
      .where(eq(approvals.result, "WAITING"))
      .groupBy(approver.id, approver.name, approver.employeeCode)
      .orderBy(desc(count()))
      .limit(5),
    db
      .select({ role: approvals.stepName, total: sql<number>`count(distinct ${approvals.requestId})`.mapWith(Number) })
      .from(approvals)
      .where(eq(approvals.result, "WAITING"))
      .groupBy(approvals.stepName)
      .orderBy(desc(sql`count(distinct ${approvals.requestId})`))
      .limit(8),
    listUnassignableApprovals(),
  ]);
  return { pending: pending.total, overdue: overdue.total, byApprover, byRole: byStep, unassignable };
}

export async function getReportData() {
  const zone = sql.raw(`'${APP_TIME_ZONE}'`);
  const localMonth = sql`date_trunc('month', ${requests.submittedAt} at time zone ${zone})`;
  const [byType, monthly, stepDurations, [sla]] = await Promise.all([
    db
      .select({ typeName: requestTypes.name, status: requests.status, total: count() })
      .from(requests)
      .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
      .where(ne(requests.status, "DRAFT"))
      .groupBy(requestTypes.name, requests.status)
      .orderBy(asc(requestTypes.name)),
    db
      .select({
        month: sql<string>`to_char(${localMonth}, 'MM/YYYY')`,
        total: count(),
        approved: sql<number>`count(*) filter (where ${requests.status} in ('APPROVED', 'COMPLETED'))`.mapWith(Number),
        rejected: sql<number>`count(*) filter (where ${requests.status} = 'REJECTED')`.mapWith(Number),
      })
      .from(requests)
      .where(
        and(
          ne(requests.status, "DRAFT"),
          sql`${requests.submittedAt} >= (date_trunc('month', now() at time zone ${zone}) - interval '5 months') at time zone ${zone}`,
        ),
      )
      .groupBy(localMonth)
      .orderBy(localMonth),
    db
      .select({
        key: sql<string>`${requestTypes.id} || ':' || ${approvals.stepOrder} || ':' || ${approvals.stepName}`,
        typeName: requestTypes.name,
        stepOrder: approvals.stepOrder,
        stepName: approvals.stepName,
        decided: count(),
        avgHours: sql<number>`round(avg(extract(epoch from ${approvals.decidedAt} - ${approvals.createdAt}) / 3600)::numeric, 1)`.mapWith(
          Number,
        ),
        onTime: sql<number>`count(*) filter (where ${approvals.decidedAt} <= ${approvals.dueAt})`.mapWith(Number),
      })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
      .where(inArray(approvals.result, ["APPROVED", "REJECTED", "RETURNED"]))
      .groupBy(requestTypes.id, requestTypes.name, approvals.stepOrder, approvals.stepName)
      .orderBy(asc(requestTypes.name), asc(approvals.stepOrder)),
    db
      .select({
        decided: count(),
        onTime: sql<number>`count(*) filter (where ${approvals.decidedAt} <= ${approvals.dueAt})`.mapWith(Number),
      })
      .from(approvals)
      .where(inArray(approvals.result, ["APPROVED", "REJECTED", "RETURNED"])),
  ]);
  return { byType, monthly, stepDurations, sla };
}

export type ReportData = Awaited<ReturnType<typeof getReportData>>;

export async function listApprovalLimits() {
  return db
    .select({
      id: approvalLimits.id,
      role: approvalLimits.role,
      userId: approvalLimits.userId,
      userName: user.name,
      maxAmount: approvalLimits.maxAmount,
      updatedAt: approvalLimits.updatedAt,
    })
    .from(approvalLimits)
    .leftJoin(user, eq(user.id, approvalLimits.userId))
    .orderBy(sql`${approvalLimits.maxAmount} asc nulls last`);
}

export type ApprovalLimitRow = Awaited<ReturnType<typeof listApprovalLimits>>[number];

export async function getRequestDiscussion(requestId: string) {
  const author = alias(user, "author");
  const follower = alias(user, "follower");
  const [comments, files, followers] = await Promise.all([
    db
      .select({ id: requestComments.id, body: requestComments.body, createdAt: requestComments.createdAt, authorName: author.name })
      .from(requestComments)
      .innerJoin(author, eq(author.id, requestComments.authorId))
      .where(eq(requestComments.requestId, requestId))
      .orderBy(asc(requestComments.createdAt)),
    db
      .select({ id: attachments.id, commentId: attachments.commentId, fileName: attachments.fileName, sizeBytes: attachments.sizeBytes })
      .from(attachments)
      .where(and(eq(attachments.requestId, requestId), sql`${attachments.commentId} is not null`)),
    db
      .select({ id: follower.id, name: follower.name })
      .from(requestFollowers)
      .innerJoin(follower, eq(follower.id, requestFollowers.userId))
      .where(eq(requestFollowers.requestId, requestId)),
  ]);
  return {
    comments: comments.map((c) => ({ ...c, files: files.filter((f) => f.commentId === c.id) })),
    followers,
  };
}

export type RequestDiscussion = Awaited<ReturnType<typeof getRequestDiscussion>>;

export async function listMyOpenConsultations(requestId: string, userId: string) {
  return db
    .select({ id: requestConsultations.id, question: requestConsultations.question, createdAt: requestConsultations.createdAt })
    .from(requestConsultations)
    .where(
      and(
        eq(requestConsultations.requestId, requestId),
        eq(requestConsultations.askedToId, userId),
        sql`${requestConsultations.answeredAt} is null`,
      ),
    );
}
