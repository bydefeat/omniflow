import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { requestTypes, requestUrgency } from "@/modules/request-types/request-types.schema";
import type { ApprovalStepConfig, FormField } from "@/modules/request-types/request-types.validation";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const requestStatus = pgEnum("request_status", [
  "DRAFT",
  "IN_REVIEW",
  "RETURNED",
  "APPROVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
]);

export type RouteUser = { id: string; name: string };

export type StepSnapshot = ApprovalStepConfig & { stepOrder: number };

export type RouteStep = StepSnapshot & {
  applies: boolean;
  reason: string | null;
  origin: "CONFIG" | "LIMIT" | "BUDGET";
  candidates: RouteUser[];
};

export type RequestSnapshot = {
  formSchema: FormField[];
  hasLineItems: boolean;
  slaHours: number;
  allowOverBudget: boolean;
  requiresRequesterSignature: boolean;
  steps: StepSnapshot[];
  route: RouteStep[];
};

export const requests = pgTable(
  "requests",
  {
    id: id(),
    code: varchar({ length: 30 }).unique(),
    requesterId: text()
      .notNull()
      .references(() => user.id),
    requestTypeId: text()
      .notNull()
      .references(() => requestTypes.id),
    departmentId: text().references(() => departments.id),
    title: varchar({ length: 200 }).notNull(),
    reason: text().notNull(),
    formData: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    totalAmount: numeric({ precision: 18, scale: 2 }),
    snapshot: jsonb().$type<RequestSnapshot>(),
    status: requestStatus().notNull().default("DRAFT"),
    urgency: requestUrgency().notNull().default("NORMAL"),
    round: integer().notNull().default(0),
    clonedFromId: text().references((): AnyPgColumn => requests.id, { onDelete: "set null" }),
    cancelReason: varchar({ length: 500 }),
    submittedAt: timestamp({ withTimezone: true }),
    resubmittedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.requesterId, t.status),
    index().on(t.status, t.submittedAt),
    check(
      "requests_code_after_submit",
      sql`(${t.status} = 'DRAFT') or (${t.code} is not null and ${t.submittedAt} is not null)`,
    ),
    check("requests_draft_has_no_snapshot", sql`${t.status} <> 'DRAFT' or ${t.snapshot} is null`),
    check("requests_snapshot_after_submit", sql`${t.status} in ('DRAFT', 'CANCELLED') or ${t.snapshot} is not null`),
  ],
);

export const requestItems = pgTable(
  "request_items",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    sortOrder: integer().notNull(),
    name: varchar({ length: 200 }).notNull(),
    unit: varchar({ length: 20 }).notNull(),
    quantity: numeric({ precision: 10, scale: 2 }).notNull(),
    unitPrice: numeric({ precision: 18, scale: 2 }).notNull(),
    amount: numeric({ precision: 18, scale: 2 }).generatedAlwaysAs(
      sql`quantity * unit_price`,
    ),
    ...timestamps,
  },
  (t) => [
    index().on(t.requestId),
    check("request_items_quantity_positive", sql`${t.quantity} > 0`),
    check("request_items_unit_price_non_negative", sql`${t.unitPrice} >= 0`),
  ],
);

export const requestComments = pgTable(
  "request_comments",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    authorId: text()
      .notNull()
      .references(() => user.id),
    body: varchar({ length: 2000 }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.requestId, t.createdAt)],
);

export const requestFollowers = pgTable(
  "request_followers",
  {
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.requestId, t.userId] }), index().on(t.userId)],
);

export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    fileName: varchar({ length: 255 }).notNull(),
    storageKey: varchar({ length: 500 }).notNull(),
    mimeType: varchar({ length: 100 }).notNull(),
    sizeBytes: integer().notNull(),
    uploadedById: text()
      .notNull()
      .references(() => user.id),
    uploadedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp({ withTimezone: true }),
    removedById: text().references(() => user.id),
    commentId: text().references(() => requestComments.id, { onDelete: "cascade" }),
  },
  (t) => [
    index().on(t.requestId),
    check("attachments_size_positive", sql`${t.sizeBytes} > 0`),
  ],
);

export type RevisionItem = Record<string, unknown>;
export type RevisionAttachment = { id: string; fileName: string; sizeBytes: number };

export const requestRevisions = pgTable(
  "request_revisions",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    revision: integer().notNull(),
    title: varchar({ length: 200 }).notNull(),
    reason: text().notNull(),
    formData: jsonb().$type<Record<string, unknown>>().notNull(),
    totalAmount: numeric({ precision: 18, scale: 2 }),
    items: jsonb().$type<RevisionItem[]>().notNull(),
    attachments: jsonb().$type<RevisionAttachment[]>().notNull(),
    sha256: varchar({ length: 64 }),
    returnReason: varchar({ length: 1000 }),
    signedById: text().references(() => user.id),
    signedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.requestId, t.revision)],
);

export const requestCounters = pgTable("request_counters", {
  year: integer().primaryKey(),
  lastNumber: integer().notNull(),
});
