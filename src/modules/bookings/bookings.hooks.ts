import { and, eq } from "drizzle-orm";

import { ActionError } from "@/shared/libs/action.lib";
import type { db } from "@/shared/libs/db.lib";

import { bookings } from "./bookings.schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const CLOSE_REASONS: Record<string, string> = {
  REJECTED: "Đề nghị sử dụng xe bị từ chối",
  CANCELLED: "Đề nghị sử dụng xe đã bị hủy",
  WITHDRAWN: "Người đề nghị đã rút đề nghị sử dụng xe",
};

export async function beforeSubmitValidate(tx: Tx, requestId: string) {
  const rows = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.requestId, requestId));
  if (rows.length > 0 && !rows.some((r) => r.status === "PENDING")) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Lịch xe của đề nghị này đã được nhả; hãy đặt lại xe ở mục Phòng họp & xe");
  }
}

export async function onFinalApproved(tx: Tx, requestId: string) {
  await tx
    .update(bookings)
    .set({ status: "CONFIRMED" })
    .where(and(eq(bookings.requestId, requestId), eq(bookings.status, "PENDING")));
}

export async function onClosed(tx: Tx, requestId: string, reason: string, actorId?: string) {
  const cancelReason = CLOSE_REASONS[reason];
  if (!cancelReason) return;
  await tx
    .update(bookings)
    .set({ status: "CANCELLED", cancelledAt: new Date(), cancelledById: actorId ?? null, cancelReason })
    .where(and(eq(bookings.requestId, requestId), eq(bookings.status, "PENDING")));
}
