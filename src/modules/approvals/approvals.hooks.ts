import { eq } from "drizzle-orm";

import { createDocumentFromRequest } from "@/modules/documents/documents.service";
import * as finance from "@/modules/finance/finance.hooks";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requests } from "@/modules/requests/requests.schema";
import type { db } from "@/shared/libs/db.lib";

export type HookTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type CloseReason = "REJECTED" | "CANCELLED" | "WITHDRAWN" | "RETURNED";

export async function beforeSubmitValidate(tx: HookTx, requestId: string): Promise<string[]> {
  return (await finance.beforeSubmitValidate(tx, requestId)).warnings;
}

export async function computeOverBudget(tx: HookTx, requestId: string): Promise<boolean> {
  return Boolean((await finance.computeOverBudget(tx, requestId))?.requiresCeo);
}

export async function onSubmitted(tx: HookTx, requestId: string, actorId: string): Promise<void> {
  await finance.onSubmitted(tx, requestId, actorId);
}

export async function onResubmitted(tx: HookTx, requestId: string, actorId: string): Promise<{ requiresFullReview: boolean }> {
  return finance.onResubmitted(tx, requestId, actorId);
}

export async function onFinalApproved(tx: HookTx, requestId: string, actorId?: string): Promise<void> {
  await finance.onFinalApproved(tx, requestId, actorId);
  const [type] = await tx
    .select({ kind: requestTypes.outputDocumentKind })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .where(eq(requests.id, requestId));
  if (type?.kind) await createDocumentFromRequest(tx, requestId, { actorId, kind: type.kind });
}

export async function onClosed(tx: HookTx, requestId: string, reason: CloseReason, actorId?: string): Promise<void> {
  await finance.onClosed(tx, requestId, reason, actorId);
}

export async function onRequesterSigned(tx: HookTx, requestId: string, revisionId: string): Promise<void> {
  void tx;
  void requestId;
  void revisionId;
}
