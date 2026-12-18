import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgEnum, pgTable, primaryKey, text, varchar } from "drizzle-orm/pg-core";

import { delegations } from "@/modules/delegations/delegations.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { timestamps } from "@/shared/libs/schema.lib";

export const holidays = pgTable("holidays", {
  date: date({ mode: "string" }).primaryKey(),
  name: varchar({ length: 150 }).notNull(),
  confirmed: boolean().notNull().default(true),
  ...timestamps,
});

export const leaveBalances = pgTable(
  "leave_balances",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    year: integer().notNull(),
    entitledDays: integer(),
    carriedDays: integer().notNull().default(0),
    adjustment: integer().notNull().default(0),
    note: varchar({ length: 255 }),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.year] }),
    check("leave_balances_entitled_range", sql`${t.entitledDays} is null or ${t.entitledDays} between 0 and 60`),
    check("leave_balances_carried_range", sql`${t.carriedDays} between 0 and 60`),
    check("leave_balances_adjustment_range", sql`${t.adjustment} between -60 and 60`),
  ],
);

export const leaveRecordStatus = pgEnum("leave_record_status", ["PENDING", "APPROVED"]);

export const leaveRecords = pgTable(
  "leave_records",
  {
    requestId: text()
      .primaryKey()
      .references(() => requests.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id),
    kind: varchar({ length: 100 }).notNull(),
    annual: boolean().notNull(),
    startDate: date({ mode: "string" }).notNull(),
    endDate: date({ mode: "string" }).notNull(),
    year: integer().notNull(),
    days: integer().notNull(),
    status: leaveRecordStatus().notNull().default("PENDING"),
    delegationId: text().references(() => delegations.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index().on(t.userId, t.year),
    check("leave_records_days_positive", sql`${t.days} > 0`),
    check("leave_records_range", sql`${t.endDate} >= ${t.startDate}`),
  ],
);
