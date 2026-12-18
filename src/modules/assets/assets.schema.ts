import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const assetHandoverSeq = pgSequence("asset_handover_seq");

export const assetStatus = pgEnum("asset_status", ["IN_USE", "IN_STOCK", "BROKEN", "DISPOSED"]);
export const assetClass = pgEnum("asset_class", ["FIXED_ASSET", "TOOL"]);
export const assetEventAction = pgEnum("asset_event_action", ["RECORDED", "HANDED_OVER", "STATUS_CHANGED"]);
export const handoverStatus = pgEnum("asset_handover_status", ["PENDING", "COMPLETED", "CANCELLED"]);

export const assets = pgTable(
  "assets",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    name: varchar({ length: 200 }).notNull(),
    category: varchar({ length: 100 }).notNull(),
    serial: varchar({ length: 100 }),
    purchaseDate: date().notNull(),
    cost: numeric({ precision: 18, scale: 0 }).notNull(),
    usefulLifeMonths: integer().notNull(),
    assetClass: assetClass().notNull(),
    holderUserId: text().references(() => user.id),
    departmentId: text().references(() => departments.id),
    status: assetStatus().notNull(),
    sourceRequestId: text().references(() => requests.id),
    sourceItemId: text().references(() => requestItems.id),
    pendingHandoverId: text().references((): AnyPgColumn => assetHandovers.id, { onDelete: "set null" }),
    note: varchar({ length: 1000 }),
    ...timestamps,
  },
  (t) => [
    index().on(t.holderUserId),
    index().on(t.departmentId),
    index().on(t.sourceItemId),
    check("assets_cost_non_negative", sql`${t.cost} >= 0`),
    check("assets_useful_life", sql`${t.usefulLifeMonths} > 0`),
    check("assets_in_use_has_holder", sql`${t.status} <> 'IN_USE' or ${t.holderUserId} is not null`),
  ],
);

export const assetHandovers = pgTable(
  "asset_handovers",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    fromUserId: text()
      .notNull()
      .references(() => user.id),
    toUserId: text()
      .notNull()
      .references(() => user.id),
    toDepartmentId: text()
      .notNull()
      .references(() => departments.id),
    reason: varchar({ length: 500 }).notNull(),
    status: handoverStatus().notNull().default("PENDING"),
    envelopeId: text().references(() => signingEnvelopes.id),
    createdById: text()
      .notNull()
      .references(() => user.id),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.status),
    index().on(t.envelopeId),
    check("asset_handovers_distinct_parties", sql`${t.fromUserId} <> ${t.toUserId}`),
    check("asset_handovers_completed", sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`),
  ],
);

export const assetHandoverItems = pgTable(
  "asset_handover_items",
  {
    handoverId: text()
      .notNull()
      .references(() => assetHandovers.id, { onDelete: "cascade" }),
    assetId: text()
      .notNull()
      .references(() => assets.id),
    condition: varchar({ length: 200 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.handoverId, t.assetId] }), index().on(t.assetId)],
);

export const assetEvents = pgTable(
  "asset_events",
  {
    id: id(),
    assetId: text()
      .notNull()
      .references(() => assets.id),
    action: assetEventAction().notNull(),
    fromUserId: text().references(() => user.id),
    toUserId: text().references(() => user.id),
    handoverId: text().references(() => assetHandovers.id),
    actorId: text()
      .notNull()
      .references(() => user.id),
    note: varchar({ length: 1000 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.assetId, t.createdAt)],
);
