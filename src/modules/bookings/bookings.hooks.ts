import { and, eq } from "drizzle-orm";

import type { db } from "@/shared/libs/db.lib";

import { bookings } from "./bookings.schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const CLOSE_REASONS: Record<string, string> = {
  REJECTED: "Đề nghị sử dụng xe bị từ chối",
  CANCELLED: "Đề nghị sử dụng xe đã bị hủy",
};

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
