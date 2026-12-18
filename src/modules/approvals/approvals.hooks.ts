import type { db } from "@/shared/libs/db.lib";

export type HookTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type CloseReason = "REJECTED" | "CANCELLED" | "WITHDRAWN" | "RETURNED";

export async function beforeSubmitValidate(tx: HookTx, requestId: string): Promise<void> {
  void tx;
  void requestId;
}

export async function computeOverBudget(tx: HookTx, requestId: string): Promise<boolean> {
  void tx;
  void requestId;
  return false;
}

export async function onSubmitted(tx: HookTx, requestId: string): Promise<void> {
  void tx;
  void requestId;
}

export async function onResubmitted(tx: HookTx, requestId: string): Promise<void> {
  void tx;
  void requestId;
}

export async function onFinalApproved(tx: HookTx, requestId: string): Promise<void> {
  void tx;
  void requestId;
}

export async function onClosed(tx: HookTx, requestId: string, reason: CloseReason): Promise<void> {
  void tx;
  void requestId;
  void reason;
}

export async function onRequesterSigned(tx: HookTx, requestId: string, revisionId: string): Promise<void> {
  void tx;
  void requestId;
  void revisionId;
}
