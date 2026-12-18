"use server";

import { and, eq, gt, ne } from "drizzle-orm";

import { cancelRequest, submitRequest } from "@/modules/approvals/approvals.action";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requests } from "@/modules/requests/requests.schema";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { formatDateTime } from "@/shared/libs/format.lib";

import { RESOURCE_KIND_META, VEHICLE_REQUEST_TYPE } from "./bookings.constant";
import { isOfficeManager } from "./bookings.query";
import { bookingResources, bookings } from "./bookings.schema";
import { bookingWindowError } from "./bookings.service";
import { bookingInput, cancelBookingInput, resourceInput } from "./bookings.validation";

const conflict = (error: unknown) => {
  if (pgErrorCode(error) === PG_ERRORS.EXCLUSION) {
    throw new ActionError("CONFLICT", "Khung giờ này đã có người đặt. Vui lòng chọn giờ hoặc phòng/xe khác");
  }
  throw error;
};

export const createBooking = authedProcedure
  .createServerAction()
  .input(bookingInput)
  .handler(async ({ input, ctx }) => {
    const [resource] = await db
      .select()
      .from(bookingResources)
      .where(and(eq(bookingResources.id, input.resourceId), eq(bookingResources.active, true)));
    if (!resource) throw new ActionError("NOT_FOUND", "Phòng hoặc xe không tồn tại hoặc đã ngừng sử dụng");
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const windowError = bookingWindowError({ kind: resource.kind, startsAt, endsAt });
    if (windowError) throw new ActionError("UNPROCESSABLE_CONTENT", windowError);
    if (input.attendees > resource.capacity) {
      throw new ActionError(
        "UNPROCESSABLE_CONTENT",
        `${RESOURCE_KIND_META[resource.kind].label} ${resource.name} chỉ có ${resource.capacity} chỗ`,
      );
    }
    if (resource.kind === "VEHICLE" && !input.destination) {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Vui lòng nhập nơi đến khi đặt xe");
    }
    const values = {
      resourceId: resource.id,
      userId: ctx.user.id,
      title: input.title,
      startsAt,
      endsAt,
      attendees: input.attendees,
      destination: input.destination,
      note: input.note,
    };

    if (resource.kind === "ROOM") {
      const [created] = await db
        .insert(bookings)
        .values({ ...values, status: "CONFIRMED" })
        .returning({ id: bookings.id })
        .catch(conflict);
      return { id: created.id, status: "CONFIRMED" as const, requestId: null };
    }

    const [type] = await db
      .select({ id: requestTypes.id })
      .from(requestTypes)
      .where(and(eq(requestTypes.code, VEHICLE_REQUEST_TYPE), eq(requestTypes.isActive, true)));
    if (!type) throw new ActionError("PRECONDITION_FAILED", "Chưa cấu hình loại đơn Đề nghị sử dụng xe");
    const vehicle = `${resource.name} (${resource.plate})`;
    const tripTime = `${formatDateTime(startsAt)} → ${formatDateTime(endsAt)}`;
    const created = await db
      .transaction(async (tx) => {
        const [request] = await tx
          .insert(requests)
          .values({
            requesterId: ctx.user.id,
            requestTypeId: type.id,
            departmentId: ctx.user.departmentId,
            title: `Sử dụng xe ${vehicle}: ${input.title}`.slice(0, 200),
            reason: [input.title, input.note].filter(Boolean).join(". "),
            formData: { vehicle, tripTime, destination: input.destination, passengers: input.attendees },
          })
          .returning({ id: requests.id });
        const [booking] = await tx
          .insert(bookings)
          .values({ ...values, status: "PENDING", requestId: request.id })
          .returning({ id: bookings.id });
        return { id: booking.id, requestId: request.id };
      })
      .catch(conflict);

    const [, submitError] = await submitRequest({ requestId: created.requestId });
    if (submitError) {
      await db.transaction(async (tx) => {
        await tx.delete(bookings).where(eq(bookings.id, created.id));
        await tx.delete(requests).where(and(eq(requests.id, created.requestId), eq(requests.status, "DRAFT")));
      });
      throw new ActionError(submitError.code, `Không gửi được đề nghị sử dụng xe: ${submitError.message}`);
    }
    return { id: created.id, status: "PENDING" as const, requestId: created.requestId };
  });

export const cancelBooking = authedProcedure
  .createServerAction()
  .input(cancelBookingInput)
  .handler(async ({ input, ctx }) => {
    const [booking] = await db
      .select({ id: bookings.id, userId: bookings.userId, requestId: bookings.requestId, requestStatus: requests.status, requestCode: requests.code })
      .from(bookings)
      .leftJoin(requests, eq(requests.id, bookings.requestId))
      .where(and(eq(bookings.id, input.id), ne(bookings.status, "CANCELLED"), gt(bookings.endsAt, new Date())));
    if (!booking) throw new ActionError("NOT_FOUND", "Không tìm thấy lịch đặt còn hiệu lực");
    const owner = booking.userId === ctx.user.id;
    if (!owner && !isOfficeManager(ctx.user.role)) throw new ActionError("FORBIDDEN", "Bạn chỉ hủy được lịch của mình");
    const requestOpen =
      booking.requestId &&
      (booking.requestStatus === "IN_REVIEW" || booking.requestStatus === "RETURNED" || (booking.requestStatus === "DRAFT" && booking.requestCode));
    if (owner && requestOpen) {
      const [, error] = await cancelRequest({ requestId: booking.requestId!, reason: input.reason });
      if (error) throw new ActionError(error.code, error.message);
    }
    await db
      .update(bookings)
      .set({ status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.user.id, cancelReason: input.reason })
      .where(and(eq(bookings.id, booking.id), ne(bookings.status, "CANCELLED")));
  });

export const saveResource = authedProcedure
  .createServerAction()
  .input(resourceInput)
  .handler(async ({ input, ctx }) => {
    if (!isOfficeManager(ctx.user.role)) throw new ActionError("FORBIDDEN", "Chỉ bộ phận hành chính được quản lý phòng họp và xe");
    const { id, ...values } = input;
    const row = { ...values, plate: values.kind === "VEHICLE" ? values.plate : null, driverName: values.kind === "VEHICLE" ? values.driverName : null };
    try {
      if (id) {
        const updated = await db.update(bookingResources).set(row).where(eq(bookingResources.id, id)).returning({ id: bookingResources.id });
        if (updated.length === 0) throw new ActionError("NOT_FOUND", "Không tìm thấy phòng hoặc xe");
        return { id };
      }
      const [created] = await db.insert(bookingResources).values(row).returning({ id: bookingResources.id });
      return created;
    } catch (error) {
      if (pgErrorCode(error) === PG_ERRORS.UNIQUE) throw new ActionError("CONFLICT", "Tên hoặc biển số đã tồn tại");
      throw error;
    }
  });
