import { alias } from "drizzle-orm/pg-core";
import { and, asc, desc, eq, gt, gte, isNotNull, lt, ne, or, sql } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { db } from "@/shared/libs/db.lib";
import { hasRole } from "@/shared/libs/role.lib";

import { OFFICE_MANAGER_ROLE } from "./bookings.constant";
import { bookingResources, bookings, vehicleTrips } from "./bookings.schema";
import { addDays, monthBounds, vnStartOfDay } from "./bookings.service";

export const isOfficeManager = (role: string | null | undefined) => hasRole(role, OFFICE_MANAGER_ROLE) || hasRole(role, ROLES.ADMIN);

export async function listResources(options: { includeInactive?: boolean } = {}) {
  return db
    .select()
    .from(bookingResources)
    .where(options.includeInactive ? undefined : eq(bookingResources.active, true))
    .orderBy(asc(bookingResources.kind), asc(bookingResources.name));
}

export type ResourceRow = Awaited<ReturnType<typeof listResources>>[number];

const bookingColumns = {
  id: bookings.id,
  resourceId: bookings.resourceId,
  resourceName: bookingResources.name,
  resourceKind: bookingResources.kind,
  plate: bookingResources.plate,
  userId: bookings.userId,
  userName: user.name,
  title: bookings.title,
  startsAt: bookings.startsAt,
  endsAt: bookings.endsAt,
  attendees: bookings.attendees,
  destination: bookings.destination,
  note: bookings.note,
  status: bookings.status,
  requestId: bookings.requestId,
  requestCode: requests.code,
  requestStatus: requests.status,
  cancelReason: bookings.cancelReason,
  seriesId: bookings.seriesId,
  tripCode: vehicleTrips.code,
  driverName: vehicleTrips.driverName,
  driverPhone: vehicleTrips.driverPhone,
  tripLoggedAt: vehicleTrips.loggedAt,
};

function bookingsFrom() {
  return db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .leftJoin(requests, eq(requests.id, bookings.requestId))
    .leftJoin(vehicleTrips, eq(vehicleTrips.bookingId, bookings.id));
}

export async function weekBookings(weekStart: string) {
  return bookingsFrom()
    .where(
      and(
        ne(bookings.status, "CANCELLED"),
        lt(bookings.startsAt, vnStartOfDay(addDays(weekStart, 7))),
        gt(bookings.endsAt, vnStartOfDay(weekStart)),
      ),
    )
    .orderBy(asc(bookings.startsAt));
}

export type BookingRow = Awaited<ReturnType<typeof weekBookings>>[number];

export async function myBookings(userId: string) {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  return bookingsFrom()
    .where(and(eq(bookings.userId, userId), or(gte(bookings.endsAt, since), eq(bookings.status, "PENDING"))))
    .orderBy(desc(bookings.startsAt))
    .limit(100);
}

export async function monthVehicleTrips(month: string) {
  const { from, to } = monthBounds(month);
  return db
    .select({
      ...bookingColumns,
      odometerStart: vehicleTrips.odometerStart,
      odometerEnd: vehicleTrips.odometerEnd,
      actualStart: vehicleTrips.actualStart,
      actualEnd: vehicleTrips.actualEnd,
      fuelCost: vehicleTrips.fuelCost,
      tollCost: vehicleTrips.tollCost,
      tripNote: vehicleTrips.tripNote,
    })
    .from(bookings)
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .leftJoin(requests, eq(requests.id, bookings.requestId))
    .leftJoin(vehicleTrips, eq(vehicleTrips.bookingId, bookings.id))
    .where(
      and(
        eq(bookingResources.kind, "VEHICLE"),
        eq(bookings.status, "CONFIRMED"),
        lt(bookings.startsAt, to),
        gte(bookings.startsAt, from),
      ),
    )
    .orderBy(asc(bookings.startsAt));
}

export type TripRow = Awaited<ReturnType<typeof monthVehicleTrips>>[number];

export async function monthVehicleReport(month: string) {
  const { from, to } = monthBounds(month);
  return db
    .select({
      resourceId: bookingResources.id,
      name: bookingResources.name,
      plate: bookingResources.plate,
      fuelNorm: bookingResources.fuelNorm,
      trips: sql<number>`count(*)::int`,
      km: sql<number>`sum(${vehicleTrips.odometerEnd} - ${vehicleTrips.odometerStart})::int`,
      minutes: sql<number>`round(sum(extract(epoch from ${vehicleTrips.actualEnd} - ${vehicleTrips.actualStart})) / 60)::int`,
      fuelCost: sql<string>`sum(${vehicleTrips.fuelCost})::text`,
      tollCost: sql<string>`sum(${vehicleTrips.tollCost})::text`,
    })
    .from(vehicleTrips)
    .innerJoin(bookings, eq(bookings.id, vehicleTrips.bookingId))
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .where(and(isNotNull(vehicleTrips.loggedAt), ne(bookings.status, "CANCELLED"), gte(vehicleTrips.actualStart, from), lt(vehicleTrips.actualStart, to)))
    .groupBy(bookingResources.id, bookingResources.name, bookingResources.plate, bookingResources.fuelNorm)
    .orderBy(asc(bookingResources.name));
}

export type VehicleReportRow = Awaited<ReturnType<typeof monthVehicleReport>>[number];

export async function dispatchDetail(bookingId: string) {
  const dispatcher = alias(user, "dispatcher");
  const [row] = await db
    .select({
      booking: bookings,
      trip: vehicleTrips,
      resource: bookingResources,
      requesterName: user.name,
      departmentName: departments.name,
      dispatcherName: dispatcher.name,
      requestCode: requests.code,
    })
    .from(vehicleTrips)
    .innerJoin(bookings, eq(bookings.id, vehicleTrips.bookingId))
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .innerJoin(dispatcher, eq(dispatcher.id, vehicleTrips.dispatchedById))
    .leftJoin(departments, eq(departments.id, user.departmentId))
    .leftJoin(requests, eq(requests.id, bookings.requestId))
    .where(eq(bookings.id, bookingId));
  return row ?? null;
}
