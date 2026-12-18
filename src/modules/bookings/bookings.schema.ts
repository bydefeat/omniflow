import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";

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
    fuelNorm: numeric({ precision: 4, scale: 1, mode: "number" }),
    maintenanceDue: date({ mode: "string" }),
    inspectionExpires: date({ mode: "string" }),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.name),
    uniqueIndex().on(t.plate),
    check("booking_resources_capacity", sql`${t.capacity} > 0`),
    check("booking_resources_fuel_norm", sql`${t.fuelNorm} > 0`),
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
    seriesId: text(),
    ...timestamps,
  },
  (t) => [
    index().on(t.resourceId, t.startsAt),
    index().on(t.seriesId, t.startsAt),
    index().on(t.userId, t.startsAt),
    check("bookings_valid_range", sql`${t.endsAt} > ${t.startsAt}`),
    check("bookings_attendees", sql`${t.attendees} > 0`),
    check("bookings_cancelled", sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} is not null)`),
  ],
);

export const vehicleTrips = pgTable(
  "vehicle_trips",
  {
    id: id(),
    bookingId: text()
      .notNull()
      .unique()
      .references(() => bookings.id, { onDelete: "cascade" }),
    code: varchar({ length: 30 }).notNull().unique(),
    driverName: varchar({ length: 100 }).notNull(),
    driverPhone: varchar({ length: 20 }),
    dispatchNote: varchar({ length: 500 }),
    dispatchedById: text()
      .notNull()
      .references(() => user.id),
    dispatchedAt: timestamp({ withTimezone: true }).notNull(),
    odometerStart: integer(),
    odometerEnd: integer(),
    actualStart: timestamp({ withTimezone: true }),
    actualEnd: timestamp({ withTimezone: true }),
    fuelCost: numeric({ precision: 18, scale: 0 }),
    tollCost: numeric({ precision: 18, scale: 0 }),
    tripNote: varchar({ length: 1000 }),
    loggedById: text().references(() => user.id),
    loggedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.actualStart),
    check("vehicle_trips_odometer", sql`${t.odometerEnd} >= ${t.odometerStart} and ${t.odometerStart} >= 0`),
    check("vehicle_trips_actual_range", sql`${t.actualEnd} > ${t.actualStart}`),
    check("vehicle_trips_costs", sql`${t.fuelCost} >= 0 and ${t.tollCost} >= 0`),
    check(
      "vehicle_trips_logged",
      sql`num_nulls(${t.loggedAt}, ${t.odometerStart}, ${t.odometerEnd}, ${t.actualStart}, ${t.actualEnd}, ${t.fuelCost}, ${t.tollCost}) in (0, 7)`,
    ),
  ],
);
