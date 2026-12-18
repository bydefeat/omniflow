import { and, eq, gt, inArray, lte, type SQLWrapper, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { delegations } from "@/modules/delegations/delegations.schema";
import { outgoingDocuments } from "@/modules/documents/documents.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { approvals, stepInstances } from "./approvals.schema";
import { buildWhereabouts, type RequestState, type Whereabouts } from "./approvals.whereabouts";

const requester = alias(user, "wa_requester");
const approver = alias(user, "wa_approver");
const drafter = alias(user, "wa_drafter");
const reviewer = alias(user, "wa_reviewer");
const signer = alias(user, "wa_signer");
const delegate = alias(user, "wa_delegate");

const ageOf = (value: SQLWrapper) =>
  sql<number | null>`floor(extract(epoch from now() - ${value}))`.mapWith((v) => (v == null ? null : Number(v)));

export async function getWhereabouts(requestIds: string[]) {
  const result = new Map<string, Whereabouts>();
  if (requestIds.length === 0) return result;
  const [states, waiting] = await Promise.all([
    db
      .select({
        id: requests.id,
        status: requests.status,
        paymentStatus: requests.paymentStatus,
        requesterName: requester.name,
        updatedSeconds: ageOf(requests.updatedAt),
        completedSeconds: ageOf(requests.completedAt),
        documentStatus: outgoingDocuments.status,
        documentSeconds: ageOf(outgoingDocuments.updatedAt),
        drafterName: drafter.name,
        reviewerName: reviewer.name,
        signerName: signer.name,
      })
      .from(requests)
      .innerJoin(requester, eq(requester.id, requests.requesterId))
      .leftJoin(outgoingDocuments, eq(outgoingDocuments.requestId, requests.id))
      .leftJoin(drafter, eq(drafter.id, outgoingDocuments.drafterId))
      .leftJoin(reviewer, eq(reviewer.id, outgoingDocuments.reviewerId))
      .leftJoin(signer, eq(signer.id, outgoingDocuments.signerId))
      .where(inArray(requests.id, requestIds)),
    db
      .select({
        requestId: approvals.requestId,
        stepName: approvals.stepName,
        approverId: approvals.approverId,
        approverName: approver.name,
        approverRole: approvals.approverRole,
        waitingSeconds: ageOf(sql`coalesce(${stepInstances.activatedAt}, ${approvals.createdAt})`),
        dueAt: approvals.dueAt,
        overdue: sql<boolean>`${approvals.dueAt} < now()`,
      })
      .from(approvals)
      .innerJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
      .leftJoin(approver, eq(approver.id, approvals.approverId))
      .where(and(inArray(approvals.requestId, requestIds), eq(approvals.result, "WAITING"), eq(stepInstances.status, "ACTIVE"))),
  ]);
  const approverIds = [...new Set(waiting.map((w) => w.approverId).filter((id): id is string => Boolean(id)))];
  const acting = approverIds.length
    ? await db
        .select({ delegatorId: delegations.delegatorId, delegateName: delegate.name })
        .from(delegations)
        .innerJoin(delegate, eq(delegate.id, delegations.delegateId))
        .where(
          and(
            inArray(delegations.delegatorId, approverIds),
            eq(delegations.status, "ACTIVE"),
            lte(delegations.startsAt, sql`now()`),
            gt(delegations.endsAt, sql`now()`),
            sql`${delegate.banned} is not true`,
          ),
        )
    : [];
  for (const row of states) {
    const state: RequestState = {
      id: row.id,
      status: row.status,
      paymentStatus: row.paymentStatus,
      requesterName: row.requesterName,
      updatedSeconds: row.updatedSeconds ?? 0,
      completedSeconds: row.completedSeconds,
      document:
        row.documentStatus && row.drafterName && row.signerName
          ? {
              status: row.documentStatus,
              updatedSeconds: row.documentSeconds ?? 0,
              drafterName: row.drafterName,
              reviewerName: row.reviewerName,
              signerName: row.signerName,
            }
          : null,
    };
    const where = buildWhereabouts(state, waiting.map((w) => ({ ...w, waitingSeconds: w.waitingSeconds ?? 0 })), acting);
    if (where) result.set(row.id, where);
  }
  return result;
}

export async function withWhereabouts<T extends { id: string }>(rows: T[]) {
  const map = await getWhereabouts(rows.map((r) => r.id));
  return rows.map((row) => ({ ...row, where: map.get(row.id) ?? null }));
}
