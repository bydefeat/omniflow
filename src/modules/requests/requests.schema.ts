import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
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

export const paymentStatus = pgEnum("payment_status", ["UNPAID", "PARTIALLY_PAID", "PAID", "NOT_REQUIRED"]);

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
    subtotalAmount: numeric({ precision: 18, scale: 0 }),
    taxAmount: numeric({ precision: 18, scale: 0 }),
    totalAmount: numeric({ precision: 18, scale: 0 }),
    approvedAmount: numeric({ precision: 18, scale: 0 }),
    payableAmount: numeric({ precision: 18, scale: 0 }),
    paidAmount: numeric({ precision: 18, scale: 0 }).notNull().default("0"),
    paymentStatus: paymentStatus(),
    snapshot: jsonb().$type<RequestSnapshot>(),
    status: requestStatus().notNull().default("DRAFT"),
    urgency: requestUrgency().notNull().default("NORMAL"),
    round: integer().notNull().default(0),
    clonedFromId: text().references((): AnyPgColumn => requests.id, { onDelete: "set null" }),
    sourceRequestId: text().references((): AnyPgColumn => requests.id),
    cancelReason: varchar({ length: 500 }),
    submittedAt: timestamp({ withTimezone: true }),
    resubmittedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.requesterId, t.status),
    index().on(t.status, t.submittedAt),
    index().on(t.sourceRequestId),
    check("requests_source_not_self", sql`${t.sourceRequestId} is null or ${t.sourceRequestId} <> ${t.id}`),
    check(
      "requests_code_after_submit",
      sql`(${t.status} = 'DRAFT') or (${t.code} is not null and ${t.submittedAt} is not null)`,
    ),
    check("requests_draft_has_no_snapshot", sql`${t.status} <> 'DRAFT' or ${t.snapshot} is null`),
    check("requests_snapshot_after_submit", sql`${t.status} in ('DRAFT', 'CANCELLED') or ${t.snapshot} is not null`),
    check(
      "requests_totals_formula",
      sql`num_nonnulls(${t.subtotalAmount}, ${t.taxAmount}, ${t.totalAmount}) = 0 or (num_nonnulls(${t.subtotalAmount}, ${t.taxAmount}, ${t.totalAmount}) = 3 and ${t.subtotalAmount} >= 0 and ${t.taxAmount} >= 0 and ${t.totalAmount} = ${t.subtotalAmount} + ${t.taxAmount})`,
    ),
    check(
      "requests_approved_within_total",
      sql`${t.approvedAmount} is null or (${t.totalAmount} is not null and ${t.approvedAmount} >= 0 and ${t.approvedAmount} <= ${t.totalAmount})`,
    ),
    check(
      "requests_payable_within_approved",
      sql`${t.payableAmount} is null or (${t.approvedAmount} is not null and ${t.payableAmount} >= 0 and ${t.payableAmount} <= ${t.approvedAmount})`,
    ),
    check(
      "requests_paid_within_payable",
      sql`${t.paidAmount} >= 0 and (${t.paidAmount} = 0 or (${t.payableAmount} is not null and ${t.paidAmount} <= ${t.payableAmount}))`,
    ),
    check(
      "requests_payment_status_matches",
      sql`(${t.paymentStatus} is null and ${t.payableAmount} is null)
        or (${t.paymentStatus} = 'NOT_REQUIRED' and ${t.payableAmount} = 0 and ${t.paidAmount} = 0)
        or (${t.paymentStatus} = 'UNPAID' and ${t.payableAmount} > 0 and ${t.paidAmount} = 0)
        or (${t.paymentStatus} = 'PARTIALLY_PAID' and ${t.paidAmount} > 0 and ${t.paidAmount} < ${t.payableAmount})
        or (${t.paymentStatus} = 'PAID' and ${t.payableAmount} > 0 and ${t.paidAmount} = ${t.payableAmount})`,
    ),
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
    unitPrice: numeric({ precision: 18, scale: 0 }).notNull(),
    vatRate: varchar({ length: 3 }).notNull().default("KCT"),
    amount: numeric({ precision: 18, scale: 0 }).notNull(),
    taxAmount: numeric({ precision: 18, scale: 0 }).notNull(),
    totalAmount: numeric({ precision: 18, scale: 0 }).notNull(),
    approvedQuantity: numeric({ precision: 10, scale: 2 }),
    approvedUnitPrice: numeric({ precision: 18, scale: 0 }),
    approvedAmount: numeric({ precision: 18, scale: 0 }),
    approvedTaxAmount: numeric({ precision: 18, scale: 0 }),
    approvedTotalAmount: numeric({ precision: 18, scale: 0 }),
    reductionReason: varchar({ length: 500 }),
    ...timestamps,
  },
  (t) => [
    index().on(t.requestId),
    check("request_items_quantity_positive", sql`${t.quantity} > 0`),
    check("request_items_unit_price_non_negative", sql`${t.unitPrice} >= 0`),
    check("request_items_vat_rate", sql`${t.vatRate} in ('0', '5', '8', '10', 'KCT')`),
    check("request_items_amount_formula", sql`${t.amount} = round(${t.quantity} * ${t.unitPrice})`),
    check(
      "request_items_tax_formula",
      sql`${t.taxAmount} = case when ${t.vatRate} in ('5', '8', '10') then round(${t.amount} * ${t.vatRate}::numeric / 100) else 0 end`,
    ),
    check("request_items_total_formula", sql`${t.totalAmount} = ${t.amount} + ${t.taxAmount}`),
    check(
      "request_items_approved_all_or_none",
      sql`num_nonnulls(${t.approvedQuantity}, ${t.approvedUnitPrice}, ${t.approvedAmount}, ${t.approvedTaxAmount}, ${t.approvedTotalAmount}) in (0, 5)`,
    ),
    check(
      "request_items_approved_not_above_proposed",
      sql`${t.approvedQuantity} is null or (${t.approvedQuantity} >= 0 and ${t.approvedQuantity} <= ${t.quantity} and ${t.approvedUnitPrice} >= 0 and ${t.approvedUnitPrice} <= ${t.unitPrice})`,
    ),
    check(
      "request_items_approved_formula",
      sql`${t.approvedQuantity} is null or (${t.approvedAmount} = round(${t.approvedQuantity} * ${t.approvedUnitPrice})
        and ${t.approvedTaxAmount} = case when ${t.vatRate} in ('5', '8', '10') then round(${t.approvedAmount} * ${t.vatRate}::numeric / 100) else 0 end
        and ${t.approvedTotalAmount} = ${t.approvedAmount} + ${t.approvedTaxAmount})`,
    ),
    check(
      "request_items_reduction_has_reason",
      sql`${t.approvedQuantity} is null or (${t.approvedQuantity} = ${t.quantity} and ${t.approvedUnitPrice} = ${t.unitPrice}) or ${t.reductionReason} is not null`,
    ),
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
    isAcceptanceRecord: boolean().notNull().default(false),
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
    totalAmount: numeric({ precision: 18, scale: 0 }),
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
