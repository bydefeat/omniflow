"use server";

import { and, asc, eq, gt, gte, isNull, like, lt, ne, notInArray, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";

import { cancelRequest, submitRequest } from "@/modules/approvals/approvals.action";
import { notifyUsers } from "@/modules/notifications/notifications.service";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import { DISPATCH_PREFIX, RESOURCE_KIND_META, VEHICLE_REQUEST_TYPE } from "./bookings.constant";
import { vehicleFormData } from "./bookings.hooks";
import { isOfficeManager } from "./bookings.query";
import { bookingResources, bookings, vehicleTrips } from "./bookings.schema";
import { bookingWindowError, inspectionBlocks, retimeOccurrence, seriesOccurrences, tripLogError, vnDate } from "./bookings.service";
import {
  bookingInput,
  bookingSeriesInput,
  cancelBookingInput,
  dispatchInput,
  editSeriesInput,
  rescheduleVehicleInput,
  resourceInput,
  tripLogInput,
} from "./bookings.validation";

const conflict = (error: unknown) => {
  if (pgErrorCode(error) === PG_ERRORS.EXCLUSION) {
    throw new ActionError("CONFLICT", "Khung giờ này đã có người đặt. Vui lòng chọn giờ hoặc phòng/xe khác");
  }
  throw error;
};

async function activeResource(id: string) {
  const [resource] = await db
    .select()
    .from(bookingResources)
    .where(and(eq(bookingResources.id, id), eq(bookingResources.active, true)));
  if (!resource) throw new ActionError("NOT_FOUND", "Phòng hoặc xe không tồn tại hoặc đã ngừng sử dụng");
  return resource;
}

function assertCapacity(resource: { kind: "ROOM" | "VEHICLE"; name: string; capacity: number }, attendees: number) {
  if (attendees > resource.capacity) {
    throw new ActionError(
      "UNPROCESSABLE_CONTENT",
      `${RESOURCE_KIND_META[resource.kind].label} ${resource.name} chỉ có ${resource.capacity} chỗ`,
    );
  }
}

export const createBooking = authedProcedure
  .createServerAction()
  .input(bookingInput)
  .handler(async ({ input, ctx }) => {
    const resource = await activeResource(input.resourceId);
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const windowError = bookingWindowError({ kind: resource.kind, startsAt, endsAt });
    if (windowError) throw new ActionError("UNPROCESSABLE_CONTENT", windowError);
    assertCapacity(resource, input.attendees);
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
    const formData = vehicleFormData(resource, { startsAt, endsAt, destination: input.destination, attendees: input.attendees });
    const created = await db
      .transaction(async (tx) => {
        const [request] = await tx
          .insert(requests)
          .values({
            requesterId: ctx.user.id,
            requestTypeId: type.id,
            departmentId: ctx.user.departmentId,
            title: `Sử dụng xe ${formData.vehicle}: ${input.title}`.slice(0, 200),
            reason: [input.title, input.note].filter(Boolean).join(". "),
            formData,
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
      .select({
        id: bookings.id,
        userId: bookings.userId,
        startsAt: bookings.startsAt,
        seriesId: bookings.seriesId,
        requestId: bookings.requestId,
        requestStatus: requests.status,
        requestCode: requests.code,
      })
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
    const target =
      input.scope === "FOLLOWING" && booking.seriesId
        ? and(eq(bookings.seriesId, booking.seriesId), gte(bookings.startsAt, booking.startsAt), gt(bookings.endsAt, new Date()))
        : eq(bookings.id, booking.id);
    const cancelled = await db
      .update(bookings)
      .set({ status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.user.id, cancelReason: input.reason })
      .where(and(target, ne(bookings.status, "CANCELLED")))
      .returning({ id: bookings.id });
    return { cancelled: cancelled.length };
  });

export const createBookingSeries = authedProcedure
  .createServerAction()
  .input(bookingSeriesInput)
  .handler(async ({ input, ctx }) => {
    const resource = await activeResource(input.resourceId);
    if (resource.kind !== "ROOM") {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Chỉ phòng họp đặt lặp lại được; xe công đặt theo từng chuyến để hành chính duyệt");
    }
    assertCapacity(resource, input.attendees);
    const { occurrences, error } = seriesOccurrences({
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      frequency: input.frequency,
      weekdays: input.weekdays,
      until: input.until,
    });
    if (error) throw new ActionError("UNPROCESSABLE_CONTENT", error);
    for (const o of occurrences) {
      const windowError = bookingWindowError({ kind: "ROOM", startsAt: o.startsAt, endsAt: o.endsAt });
      if (windowError) throw new ActionError("UNPROCESSABLE_CONTENT", `Buổi ${formatDateTime(o.startsAt)}: ${windowError}`);
    }
    const existing = await db
      .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt, title: bookings.title, userName: user.name })
      .from(bookings)
      .innerJoin(user, eq(user.id, bookings.userId))
      .where(
        and(
          eq(bookings.resourceId, resource.id),
          ne(bookings.status, "CANCELLED"),
          lt(bookings.startsAt, occurrences[occurrences.length - 1].endsAt),
          gt(bookings.endsAt, occurrences[0].startsAt),
        ),
      )
      .orderBy(asc(bookings.startsAt));
    const conflicts = occurrences.flatMap((o) => {
      const hit = existing.find((e) => e.startsAt < o.endsAt && e.endsAt > o.startsAt);
      return hit ? [{ startsAt: o.startsAt.toISOString(), endsAt: o.endsAt.toISOString(), title: hit.title, userName: hit.userName }] : [];
    });
    if (conflicts.length > 0 && !input.skipConflicts) {
      return { status: "CONFLICTS" as const, total: occurrences.length, conflicts, created: 0, seriesId: null };
    }
    const taken = new Set(conflicts.map((c) => c.startsAt));
    const free = occurrences.filter((o) => !taken.has(o.startsAt.toISOString()));
    if (free.length === 0) throw new ActionError("CONFLICT", "Tất cả các buổi đều trùng lịch đã có");
    const seriesId = uuidv7();
    await db
      .insert(bookings)
      .values(
        free.map((o) => ({
          resourceId: resource.id,
          userId: ctx.user.id,
          title: input.title,
          startsAt: o.startsAt,
          endsAt: o.endsAt,
          attendees: input.attendees,
          note: input.note,
          status: "CONFIRMED" as const,
          seriesId,
        })),
      )
      .catch(conflict);
    return { status: "CREATED" as const, total: occurrences.length, conflicts, created: free.length, seriesId };
  });

export const editBookingSeries = authedProcedure
  .createServerAction()
  .input(editSeriesInput)
  .handler(async ({ input, ctx }) => {
    const resource = await activeResource(input.resourceId);
    if (resource.kind !== "ROOM") throw new ActionError("UNPROCESSABLE_CONTENT", "Lịch họp định kỳ chỉ chuyển sang phòng họp khác");
    return db
      .transaction(async (tx) => {
        const [anchor] = await tx
          .select()
          .from(bookings)
          .where(and(eq(bookings.id, input.id), ne(bookings.status, "CANCELLED")));
        if (!anchor?.seriesId) throw new ActionError("NOT_FOUND", "Không tìm thấy buổi họp định kỳ còn hiệu lực");
        if (anchor.userId !== ctx.user.id && !isOfficeManager(ctx.user.role)) throw new ActionError("FORBIDDEN", "Bạn chỉ sửa được lịch của mình");
        const targets = await tx
          .select()
          .from(bookings)
          .where(
            and(
              eq(bookings.seriesId, anchor.seriesId),
              ne(bookings.status, "CANCELLED"),
              gte(bookings.startsAt, anchor.startsAt),
              gt(bookings.startsAt, new Date()),
            ),
          )
          .orderBy(asc(bookings.startsAt))
          .for("update");
        if (targets.length === 0) throw new ActionError("CONFLICT", "Buổi này đã bắt đầu; chỉ sửa được các buổi chưa diễn ra");
        assertCapacity(resource, Math.max(...targets.map((t) => t.attendees)));
        const planned = targets.map((t) => ({ id: t.id, ...retimeOccurrence(vnDate(t.startsAt), input.startTime, input.endTime)! }));
        for (const o of planned) {
          const windowError = bookingWindowError({ kind: "ROOM", startsAt: o.startsAt, endsAt: o.endsAt });
          if (windowError) throw new ActionError("UNPROCESSABLE_CONTENT", `Buổi ${formatDateTime(o.startsAt)}: ${windowError}`);
        }
        const ids = planned.map((o) => o.id);
        const existing = await tx
          .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt, title: bookings.title, userName: user.name })
          .from(bookings)
          .innerJoin(user, eq(user.id, bookings.userId))
          .where(
            and(
              eq(bookings.resourceId, resource.id),
              ne(bookings.status, "CANCELLED"),
              notInArray(bookings.id, ids),
              lt(bookings.startsAt, planned[planned.length - 1].endsAt),
              gt(bookings.endsAt, planned[0].startsAt),
            ),
          );
        const conflicts = planned.flatMap((o) => {
          const hit = existing.find((e) => e.startsAt < o.endsAt && e.endsAt > o.startsAt);
          return hit ? [{ startsAt: o.startsAt.toISOString(), endsAt: o.endsAt.toISOString(), title: hit.title, userName: hit.userName }] : [];
        });
        if (conflicts.length > 0) return { status: "CONFLICTS" as const, total: planned.length, conflicts, updated: 0 };
        for (const o of planned) {
          await tx
            .update(bookings)
            .set({ resourceId: resource.id, title: input.title, startsAt: o.startsAt, endsAt: o.endsAt })
            .where(eq(bookings.id, o.id));
        }
        return { status: "UPDATED" as const, total: planned.length, conflicts, updated: planned.length };
      })
      .catch(conflict);
  });

export const rescheduleVehicleBooking = authedProcedure
  .createServerAction()
  .input(rescheduleVehicleInput)
  .handler(async ({ input, ctx }) => {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    await db
      .transaction(async (tx) => {
        const [row] = await tx
          .select({ booking: bookings, resource: bookingResources, requestStatus: requests.status, formData: requests.formData })
          .from(bookings)
          .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
          .innerJoin(requests, eq(requests.id, bookings.requestId))
          .where(and(eq(bookings.id, input.id), eq(bookings.userId, ctx.user.id)))
          .for("update", { of: [bookings, requests] });
        if (!row || row.resource.kind !== "VEHICLE") throw new ActionError("NOT_FOUND", "Không tìm thấy lịch xe của bạn");
        if (row.booking.status !== "PENDING" || row.requestStatus !== "RETURNED") {
          throw new ActionError(
            "CONFLICT",
            "Chỉ sửa được lịch xe khi đề nghị đang bị trả lại để sửa. Lịch đã duyệt hoặc đã hủy thì hủy và đặt lại",
          );
        }
        const windowError = bookingWindowError({ kind: "VEHICLE", startsAt, endsAt });
        if (windowError) throw new ActionError("UNPROCESSABLE_CONTENT", windowError);
        assertCapacity(row.resource, input.attendees);
        await tx
          .update(bookings)
          .set({ startsAt, endsAt, attendees: input.attendees, destination: input.destination })
          .where(eq(bookings.id, row.booking.id));
        const formData = vehicleFormData(row.resource, { startsAt, endsAt, destination: input.destination, attendees: input.attendees });
        await tx
          .update(requests)
          .set({ formData: { ...(row.formData as Record<string, unknown>), ...formData } })
          .where(eq(requests.id, row.booking.requestId!));
      })
      .catch(conflict);
  });

async function nextDispatchCode(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], year: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('vehicle_trips_code'))`);
  const prefix = `${DISPATCH_PREFIX}-${year}-`;
  const [row] = await tx
    .select({ last: sql<string | null>`max(${vehicleTrips.code})` })
    .from(vehicleTrips)
    .where(like(vehicleTrips.code, `${prefix}%`));
  const next = row?.last ? Number(row.last.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(next).padStart(4, "0")}`;
}

export const dispatchVehicle = authedProcedure
  .createServerAction()
  .input(dispatchInput)
  .handler(async ({ input, ctx }) => {
    if (!isOfficeManager(ctx.user.role)) throw new ActionError("FORBIDDEN", "Chỉ bộ phận hành chính được lập lệnh điều xe");
    return db
      .transaction(async (tx) => {
        const [row] = await tx
          .select({ booking: bookings, resource: bookingResources })
          .from(bookings)
          .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
          .where(eq(bookings.id, input.bookingId))
          .for("update", { of: bookings });
        if (!row || row.resource.kind !== "VEHICLE" || row.booking.status !== "CONFIRMED") {
          throw new ActionError("CONFLICT", "Chỉ lập lệnh điều xe cho lịch xe đã được duyệt");
        }
        const [trip] = await tx.select().from(vehicleTrips).where(eq(vehicleTrips.bookingId, row.booking.id));
        if (trip?.loggedAt) throw new ActionError("CONFLICT", "Chuyến xe đã ghi nhật trình, không sửa lệnh điều xe được nữa");
        let inspectionExpires = row.resource.inspectionExpires;
        if (input.resourceId !== row.booking.resourceId) {
          const [vehicle] = await tx
            .select()
            .from(bookingResources)
            .where(and(eq(bookingResources.id, input.resourceId), eq(bookingResources.kind, "VEHICLE"), eq(bookingResources.active, true)));
          if (!vehicle) throw new ActionError("NOT_FOUND", "Xe không tồn tại hoặc đã ngừng sử dụng");
          assertCapacity(vehicle, row.booking.attendees);
          inspectionExpires = vehicle.inspectionExpires;
          await tx.update(bookings).set({ resourceId: vehicle.id }).where(eq(bookings.id, row.booking.id));
        }
        if (inspectionBlocks(inspectionExpires, row.booking.endsAt)) {
          throw new ActionError("CONFLICT", `Xe đã hết hạn đăng kiểm (${formatDate(inspectionExpires!)}), không được điều xe; hãy chọn xe khác hoặc cập nhật ngày đăng kiểm`);
        }
        const now = new Date();
        const values = {
          driverName: input.driverName,
          driverPhone: input.driverPhone,
          dispatchNote: input.note,
          dispatchedById: ctx.user.id,
          dispatchedAt: now,
        };
        const code = trip?.code ?? (await nextDispatchCode(tx, Number(vnDate(now).slice(0, 4))));
        if (trip) await tx.update(vehicleTrips).set(values).where(eq(vehicleTrips.id, trip.id));
        else await tx.insert(vehicleTrips).values({ ...values, bookingId: row.booking.id, code });
        await notifyUsers(
          tx,
          [row.booking.userId],
          { type: "REQUEST_PROGRESS", title: `Đã có lệnh điều xe ${code} cho chuyến: ${row.booking.title}`, href: "/workspace/bookings" },
          ctx.user.id,
        );
        return { code };
      })
      .catch((error) => {
        if (pgErrorCode(error) === PG_ERRORS.EXCLUSION) {
          throw new ActionError("CONFLICT", "Xe được chọn đã có lịch trong khung giờ này, hãy chọn xe khác");
        }
        throw error;
      });
  });

export const logTrip = authedProcedure
  .createServerAction()
  .input(tripLogInput)
  .handler(async ({ input, ctx }) => {
    const [row] = await db
      .select({ booking: bookings, tripId: vehicleTrips.id, loggedAt: vehicleTrips.loggedAt })
      .from(bookings)
      .innerJoin(vehicleTrips, eq(vehicleTrips.bookingId, bookings.id))
      .where(eq(bookings.id, input.bookingId));
    if (!row) throw new ActionError("NOT_FOUND", "Chuyến xe chưa có lệnh điều xe");
    const manager = isOfficeManager(ctx.user.role);
    if (row.loggedAt && !manager) throw new ActionError("CONFLICT", "Nhật trình đã ghi; chỉ bộ phận hành chính được sửa");
    if (row.booking.userId !== ctx.user.id && !isOfficeManager(ctx.user.role)) {
      throw new ActionError("FORBIDDEN", "Chỉ người sử dụng xe hoặc hành chính được ghi nhật trình");
    }
    if (row.booking.status !== "CONFIRMED") throw new ActionError("CONFLICT", "Lịch xe đã bị hủy");
    const actualStart = new Date(input.actualStart);
    const actualEnd = new Date(input.actualEnd);
    const logError = tripLogError({
      odometerStart: input.odometerStart,
      odometerEnd: input.odometerEnd,
      actualStart,
      actualEnd,
      bookingStart: row.booking.startsAt,
    });
    if (logError) throw new ActionError("UNPROCESSABLE_CONTENT", logError);
    await db
      .update(vehicleTrips)
      .set({
        odometerStart: input.odometerStart,
        odometerEnd: input.odometerEnd,
        actualStart,
        actualEnd,
        fuelCost: input.fuelCost,
        tollCost: input.tollCost,
        tripNote: input.note,
        loggedById: ctx.user.id,
        loggedAt: new Date(),
      })
      .where(and(eq(vehicleTrips.id, row.tripId), manager ? undefined : isNull(vehicleTrips.loggedAt)))
      .returning({ id: vehicleTrips.id })
      .then((rows) => {
        if (rows.length === 0) throw new ActionError("CONFLICT", "Nhật trình đã ghi; chỉ bộ phận hành chính được sửa");
      });
  });

export const saveResource = authedProcedure
  .createServerAction()
  .input(resourceInput)
  .handler(async ({ input, ctx }) => {
    if (!isOfficeManager(ctx.user.role)) throw new ActionError("FORBIDDEN", "Chỉ bộ phận hành chính được quản lý phòng họp và xe");
    const { id, ...values } = input;
    const vehicle = values.kind === "VEHICLE";
    const row = {
      ...values,
      plate: vehicle ? values.plate : null,
      driverName: vehicle ? values.driverName : null,
      fuelNorm: vehicle ? values.fuelNorm : null,
      maintenanceDue: vehicle ? values.maintenanceDue : null,
      inspectionExpires: vehicle ? values.inspectionExpires : null,
    };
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
