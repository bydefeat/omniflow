import { renderDispatchPdf } from "@/modules/bookings/bookings.pdf";
import { dispatchDetail, isOfficeManager } from "@/modules/bookings/bookings.query";
import { getOrganization } from "@/modules/documents/documents.service";
import { db } from "@/shared/libs/db.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/bookings/[bookingId]/dispatch">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { bookingId } = await params;
  const detail = await dispatchDetail(bookingId);
  if (!detail) return new Response("Chưa có lệnh điều xe", { status: 404 });
  if (detail.booking.userId !== session.user.id && !isOfficeManager(session.user.role)) {
    return new Response("Không có quyền", { status: 403 });
  }
  const { booking, trip, resource } = detail;
  const bytes = await renderDispatchPdf({
    org: await getOrganization(db),
    code: trip.code,
    dispatchedAt: trip.dispatchedAt,
    dispatcher: detail.dispatcherName,
    requestCode: detail.requestCode,
    requester: { name: detail.requesterName, department: detail.departmentName },
    vehicle: { name: resource.name, plate: resource.plate ?? "", seats: resource.capacity },
    driver: { name: trip.driverName, phone: trip.driverPhone },
    title: booking.title,
    destination: booking.destination,
    attendees: booking.attendees,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    note: trip.dispatchNote,
    log: trip.loggedAt
      ? {
          odometerStart: trip.odometerStart!,
          odometerEnd: trip.odometerEnd!,
          actualStart: trip.actualStart!,
          actualEnd: trip.actualEnd!,
          fuelCost: trip.fuelCost!,
          tollCost: trip.tollCost!,
        }
      : null,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`lenh-dieu-xe-${trip.code}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
