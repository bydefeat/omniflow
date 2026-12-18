import { eq } from "drizzle-orm";

import * as bookings from "@/modules/bookings/bookings.hooks";
import { createDocumentFromRequest, cancelRequestDocuments } from "@/modules/documents/documents.service";
import * as finance from "@/modules/finance/finance.hooks";
import * as leave from "@/modules/leave/leave.hooks";
import { notifyUsers } from "@/modules/notifications/notifications.service";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requests } from "@/modules/requests/requests.schema";
import type { db } from "@/shared/libs/db.lib";

export type HookTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type CloseReason = "REJECTED" | "CANCELLED" | "WITHDRAWN" | "RETURNED";

export async function beforeSubmitValidate(tx: HookTx, requestId: string): Promise<string[]> {
  await leave.beforeSubmitValidate(tx, requestId);
  await bookings.beforeSubmitValidate(tx, requestId);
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
  await bookings.onFinalApproved(tx, requestId);
  const [type] = await tx
    .select({ kind: requestTypes.outputDocumentKind })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .where(eq(requests.id, requestId));
  if (!type?.kind) return;
  const document = await createDocumentFromRequest(tx, requestId, { actorId, kind: type.kind });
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
  if (reason === "CANCELLED") await cancelRequestDocuments(tx, requestId, actorId, "Đơn đã bị hủy sau khi duyệt");
  await bookings.onClosed(tx, requestId, reason, actorId);
}

export async function onRequesterSigned(tx: HookTx, requestId: string, revisionId: string): Promise<void> {
  void tx;
  void requestId;
  void revisionId;
}
