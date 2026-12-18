import { createDocumentFromRequest } from "@/modules/documents/documents.service";
import * as finance from "@/modules/finance/finance.hooks";
import * as leave from "@/modules/leave/leave.hooks";
import { notifyUsers } from "@/modules/notifications/notifications.service";
import type { db } from "@/shared/libs/db.lib";

export type HookTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type CloseReason = "REJECTED" | "CANCELLED" | "WITHDRAWN" | "RETURNED";

export async function beforeSubmitValidate(tx: HookTx, requestId: string): Promise<string[]> {
  await leave.beforeSubmitValidate(tx, requestId);
  return (await finance.beforeSubmitValidate(tx, requestId)).warnings;
}

export async function computeOverBudget(tx: HookTx, requestId: string): Promise<boolean> {
  return Boolean((await finance.computeOverBudget(tx, requestId))?.requiresCeo);
}

export async function onSubmitted(tx: HookTx, requestId: string, actorId: string): Promise<void> {
  await finance.onSubmitted(tx, requestId, actorId);
  await leave.onSubmitted(tx, requestId);
}

export async function onResubmitted(tx: HookTx, requestId: string, actorId: string): Promise<{ requiresFullReview: boolean }> {
  await leave.onSubmitted(tx, requestId);
  return finance.onResubmitted(tx, requestId, actorId);
}

export async function onFinalApproved(tx: HookTx, requestId: string, actorId?: string): Promise<void> {
  await finance.onFinalApproved(tx, requestId, actorId);
  await leave.onFinalApproved(tx, requestId);
  const document = await createDocumentFromRequest(tx, requestId, { actorId });
  if ("signerId" in document) {
    await notifyUsers(tx, [document.signerId], {
      type: "SIGNING_NEEDED",
      title: `Văn bản chờ bạn ký: ${document.subject}`,
      href: `/workspace/documents/outgoing/${document.id}`,
    });
  }
}

export async function onClosed(tx: HookTx, requestId: string, reason: CloseReason, actorId?: string): Promise<void> {
  await finance.onClosed(tx, requestId, reason, actorId);
  await leave.onClosed(tx, requestId);
}

export async function onRequesterSigned(tx: HookTx, requestId: string, revisionId: string): Promise<void> {
  void tx;
  void requestId;
  void revisionId;
}
