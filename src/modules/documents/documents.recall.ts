import { and, eq, inArray, sql } from "drizzle-orm";

import { notifyUsers } from "@/modules/notifications/notifications.service";
import { user } from "@/modules/users/users.schema";

import { documentDistributions, incomingDocuments, outgoingDocuments } from "./documents.schema";
import { recordEvent, type Tx } from "./documents.service";

export async function expandTargets(tx: Tx, targets: { userId: string | null; departmentId: string | null }[]) {
  const departmentIds = targets.map((t) => t.departmentId).filter((v): v is string => Boolean(v));
  const members = departmentIds.length
    ? await tx
        .select({ id: user.id })
        .from(user)
        .where(and(inArray(user.departmentId, departmentIds), sql`${user.banned} is not true`))
    : [];
  return [...targets.map((t) => t.userId), ...members.map((m) => m.id)];
}

export async function recallOutgoingDocument(
  tx: Tx,
  doc: { id: string; symbol: string | null; drafterId: string; signerId: string | null },
  actorId: string,
  reason: string,
) {
  await tx
    .update(outgoingDocuments)
    .set({ status: "RECALLED", recalledAt: new Date(), recalledById: actorId, recallReason: reason })
    .where(eq(outgoingDocuments.id, doc.id));
  const cancelled = await tx
    .update(incomingDocuments)
    .set({ status: "RECALLED", completedAt: null })
    .where(and(eq(incomingDocuments.sourceOutgoingId, doc.id), sql`${incomingDocuments.status} <> 'RECALLED'`))
    .returning({ id: incomingDocuments.id });
  for (const row of cancelled) {
    await recordEvent(tx, { incomingId: row.id, actorId, action: "CANCELLED", comment: reason });
  }
  await recordEvent(tx, { outgoingId: doc.id, actorId, action: "RECALLED", comment: reason });
  const targets = await tx.select().from(documentDistributions).where(eq(documentDistributions.documentId, doc.id));
  await notifyUsers(
    tx,
    [doc.drafterId, doc.signerId, ...(await expandTargets(tx, targets))],
    { type: "REQUEST_CANCELLED", title: `Thu hồi văn bản ${doc.symbol}: ${reason}`, href: `/workspace/documents/outgoing/${doc.id}` },
    actorId,
  );
}
