import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";

import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const resourceKind = pgEnum("booking_resource_kind", ["ROOM", "VEHICLE"]);
export const bookingStatus = pgEnum("booking_status", ["PENDING", "CONFIRMED", "CANCELLED"]);

export const bookingResources = pgTable(
  "booking_resources",
  {
    id: id(),
    kind: resourceKind().notNull(),
    name: varchar({ length: 100 }).notNull(),
    capacity: integer().notNull(),
    plate: varchar({ length: 20 }),
    location: varchar({ length: 200 }),
    driverName: varchar({ length: 100 }),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.name),
    uniqueIndex().on(t.plate),
    check("booking_resources_capacity", sql`${t.capacity} > 0`),
    check("booking_resources_vehicle_plate", sql`${t.kind} <> 'VEHICLE' or ${t.plate} is not null`),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    resourceId: text()
      .notNull()
      .references(() => bookingResources.id),
    userId: text()
      .notNull()
      .references(() => user.id),
    title: varchar({ length: 200 }).notNull(),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    attendees: integer().notNull(),
    destination: varchar({ length: 300 }),
    note: varchar({ length: 1000 }),
    status: bookingStatus().notNull(),
    requestId: text()
      .unique()
      .references(() => requests.id, { onDelete: "set null" }),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledById: text().references(() => user.id),
    cancelReason: varchar({ length: 500 }),
    ...timestamps,
  },
  (t) => [
    index().on(t.resourceId, t.startsAt),
    index().on(t.userId, t.startsAt),
    check("bookings_valid_range", sql`${t.endsAt} > ${t.startsAt}`),
    check("bookings_attendees", sql`${t.attendees} > 0`),
    check("bookings_cancelled", sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} is not null)`),
  ],
);
