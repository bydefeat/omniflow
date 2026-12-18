import { and, eq } from "drizzle-orm";

import { requests } from "@/modules/requests/requests.schema";
import { ActionError } from "@/shared/libs/action.lib";
import type { db } from "@/shared/libs/db.lib";
import { formatDateTime } from "@/shared/libs/format.lib";

import { bookingResources, bookings } from "./bookings.schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const CLOSE_REASONS: Record<string, string> = {
  REJECTED: "Đề nghị sử dụng xe bị từ chối",
  CANCELLED: "Đề nghị sử dụng xe đã bị hủy",
  WITHDRAWN: "Người đề nghị đã rút đề nghị sử dụng xe",
};

export function vehicleFormData(
  resource: { name: string; plate: string | null },
  booking: { startsAt: Date; endsAt: Date; destination: string | null; attendees: number },
) {
  return {
    vehicle: `${resource.name} (${resource.plate})`,
    tripTime: `${formatDateTime(booking.startsAt)} → ${formatDateTime(booking.endsAt)}`,
    destination: booking.destination,
    passengers: booking.attendees,
  };
}

export async function beforeSubmitValidate(tx: Tx, requestId: string) {
  const [row] = await tx
    .select({ booking: bookings, resource: bookingResources, formData: requests.formData })
    .from(bookings)
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .innerJoin(requests, eq(requests.id, bookings.requestId))
    .where(eq(bookings.requestId, requestId));
  if (!row) return;
  if (row.booking.status !== "PENDING") {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Lịch xe của đề nghị này đã được nhả; hãy đặt lại xe ở mục Phòng họp & xe");
  }
  const expected = vehicleFormData(row.resource, row.booking);
  const form = row.formData as Record<string, unknown>;
  const changed =
    form.vehicle !== expected.vehicle ||
    form.tripTime !== expected.tripTime ||
    (form.destination ?? null) !== expected.destination ||
    Number(form.passengers) !== expected.passengers;
  if (changed) {
    throw new ActionError(
      "UNPROCESSABLE_CONTENT",
      "Xe, thời gian, nơi đến và số người phải khớp lịch đang giữ. Hãy sửa ở mục Phòng họp & xe → Lịch của tôi → Sửa lịch xe",
    );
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
