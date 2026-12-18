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
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { outgoingDocuments } from "@/modules/documents/documents.schema";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const assetHandoverSeq = pgSequence("asset_handover_seq");
export const assetInventorySeq = pgSequence("asset_inventory_seq");
export const assetDisposalSeq = pgSequence("asset_disposal_seq");

export const assetStatus = pgEnum("asset_status", ["IN_USE", "IN_STOCK", "BROKEN", "DISPOSED"]);
export const assetClass = pgEnum("asset_class", ["FIXED_ASSET", "TOOL"]);
export const assetEventAction = pgEnum("asset_event_action", ["RECORDED", "HANDED_OVER", "STATUS_CHANGED", "COUNTED", "DISPOSED"]);
export const handoverStatus = pgEnum("asset_handover_status", ["PENDING", "COMPLETED", "CANCELLED"]);
export const depreciationRunStatus = pgEnum("asset_depreciation_run_status", ["DRAFT", "POSTED"]);
export const inventoryStatus = pgEnum("asset_inventory_status", ["COUNTING", "SIGNING", "COMPLETED", "CANCELLED"]);
export const countResult = pgEnum("asset_count_result", ["FOUND", "DAMAGED", "MISSING"]);
export const disposalStatus = pgEnum("asset_disposal_status", ["SIGNING", "SIGNED", "COMPLETED", "CANCELLED"]);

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
    disposedAt: date(),
    ...timestamps,
  },
  (t) => [
    index().on(t.holderUserId),
    index().on(t.departmentId),
    index().on(t.sourceItemId),
    check("assets_cost_non_negative", sql`${t.cost} >= 0`),
    check("assets_useful_life", sql`${t.usefulLifeMonths} > 0`),
    check("assets_in_use_has_holder", sql`${t.status} <> 'IN_USE' or ${t.holderUserId} is not null`),
    check("assets_disposed_at", sql`(${t.status} = 'DISPOSED') = (${t.disposedAt} is not null)`),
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

const money = () => numeric({ precision: 18, scale: 0 });

export const assetDepreciationRuns = pgTable(
  "asset_depreciation_runs",
  {
    id: id(),
    period: varchar({ length: 7 }).notNull().unique(),
    status: depreciationRunStatus().notNull().default("DRAFT"),
    totalAmount: money().notNull(),
    assetCount: integer().notNull(),
    createdById: text()
      .notNull()
      .references(() => user.id),
    postedAt: timestamp({ withTimezone: true }),
    postedById: text().references(() => user.id),
    ...timestamps,
  },
  (t) => [
    check("asset_depreciation_runs_period", sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("asset_depreciation_runs_posted", sql`(${t.status} = 'POSTED') = (${t.postedAt} is not null)`),
  ],
);

export const assetDepreciationLines = pgTable(
  "asset_depreciation_lines",
  {
    runId: text()
      .notNull()
      .references(() => assetDepreciationRuns.id, { onDelete: "cascade" }),
    assetId: text()
      .notNull()
      .references(() => assets.id),
    amount: money().notNull(),
    accumulated: money().notNull(),
    remaining: money().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.assetId] }),
    index().on(t.assetId),
    check("asset_depreciation_lines_amounts", sql`${t.amount} >= 0 and ${t.accumulated} >= 0 and ${t.remaining} >= 0`),
  ],
);

export const assetInventories = pgTable(
  "asset_inventories",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    title: varchar({ length: 200 }).notNull(),
    countDate: date().notNull(),
    departmentId: text().references(() => departments.id),
    councilIds: text().array().notNull(),
    status: inventoryStatus().notNull().default("COUNTING"),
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
    check("asset_inventories_council", sql`cardinality(${t.councilIds}) between 2 and 15`),
    check("asset_inventories_completed", sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`),
  ],
);

export const assetInventoryLines = pgTable(
  "asset_inventory_lines",
  {
    inventoryId: text()
      .notNull()
      .references(() => assetInventories.id, { onDelete: "cascade" }),
    assetId: text()
      .notNull()
      .references(() => assets.id),
    bookStatus: assetStatus().notNull(),
    bookHolderId: text().references(() => user.id),
    bookValue: money().notNull(),
    result: countResult(),
    condition: varchar({ length: 200 }),
    note: varchar({ length: 500 }),
  },
  (t) => [primaryKey({ columns: [t.inventoryId, t.assetId] }), index().on(t.assetId)],
);

export const assetDisposals = pgTable(
  "asset_disposals",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    assetId: text()
      .notNull()
      .references(() => assets.id),
    reason: varchar({ length: 1000 }).notNull(),
    method: varchar({ length: 100 }).notNull(),
    councilIds: text().array().notNull(),
    status: disposalStatus().notNull().default("SIGNING"),
    envelopeId: text().references(() => signingEnvelopes.id),
    proposedResidual: money().notNull(),
    decisionNumber: varchar({ length: 50 }),
    decisionDate: date(),
    decisionDocumentId: text().references(() => outgoingDocuments.id),
    decidedById: text().references(() => user.id),
    residualValue: money(),
    proceeds: money(),
    disposalCost: money(),
    createdById: text()
      .notNull()
      .references(() => user.id),
    ...timestamps,
  },
  (t) => [
    index().on(t.envelopeId),
    index().on(t.decisionDocumentId),
    uniqueIndex("asset_disposals_open_asset").on(t.assetId).where(sql`${t.status} in ('SIGNING', 'SIGNED')`),
    check("asset_disposals_council", sql`cardinality(${t.councilIds}) between 2 and 15`),
    check(
      "asset_disposals_completed",
      sql`(${t.status} = 'COMPLETED') = (${t.decisionDate} is not null and ${t.residualValue} is not null and ${t.proceeds} is not null and ${t.disposalCost} is not null)`,
    ),
    check("asset_disposals_amounts", sql`${t.proceeds} >= 0 and ${t.disposalCost} >= 0 and ${t.residualValue} >= 0`),
  ],
);
