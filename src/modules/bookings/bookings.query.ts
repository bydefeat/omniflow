import { and, asc, desc, eq, gt, gte, lt, ne, or } from "drizzle-orm";

import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { db } from "@/shared/libs/db.lib";
import { hasRole } from "@/shared/libs/role.lib";

import { OFFICE_MANAGER_ROLE } from "./bookings.constant";
import { bookingResources, bookings } from "./bookings.schema";
import { addDays, vnStartOfDay } from "./bookings.service";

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
};

export async function weekBookings(weekStart: string) {
  return db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .leftJoin(requests, eq(requests.id, bookings.requestId))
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
  return db
    .select(bookingColumns)
    .from(bookings)
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .innerJoin(user, eq(user.id, bookings.userId))
    .leftJoin(requests, eq(requests.id, bookings.requestId))
    .where(and(eq(bookings.userId, userId), or(gte(bookings.endsAt, since), eq(bookings.status, "PENDING"))))
    .orderBy(desc(bookings.startsAt))
    .limit(100);
}
