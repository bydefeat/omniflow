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
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { requests, type RouteStep } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const stepStatus = pgEnum("step_status", [
  "PENDING",
  "ACTIVE",
  "APPROVED",
  "REJECTED",
  "RETURNED",
  "SKIPPED",
  "CANCELLED",
]);

export const stepInstances = pgTable(
  "step_instances",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    round: integer().notNull(),
    stepOrder: integer().notNull(),
    name: varchar({ length: 100 }).notNull(),
    status: stepStatus().notNull().default("PENDING"),
    reason: varchar({ length: 500 }),
    config: jsonb().$type<RouteStep>().notNull(),
    carriedFromId: text().references((): AnyPgColumn => stepInstances.id),
    activatedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.requestId, t.round, t.stepOrder), index().on(t.status)],
);

export const approvalResult = pgEnum("approval_result", [
  "WAITING",
  "APPROVED",
  "REJECTED",
  "RETURNED",
  "CANCELLED",
  "ESCALATED",
]);

export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id),
    stepInstanceId: text().references(() => stepInstances.id),
    round: integer().notNull().default(1),
    stepOrder: integer().notNull(),
    stepName: varchar({ length: 100 }).notNull(),
    approverId: text().references(() => user.id),
    approverRole: varchar({ length: 30 }),
    required: boolean().notNull().default(false),
    actedById: text().references(() => user.id),
    onBehalfOfId: text().references(() => user.id),
    result: approvalResult().notNull().default("WAITING"),
    comment: varchar({ length: 1000 }),
    dueAt: timestamp({ withTimezone: true }).notNull(),
    decidedAt: timestamp({ withTimezone: true }),
    reassignedById: text().references(() => user.id),
    reassignedAt: timestamp({ withTimezone: true }),
    escalatedFromId: text().references((): AnyPgColumn => approvals.id),
    remindedAt: timestamp({ withTimezone: true }),
    contentHash: varchar({ length: 64 }),
    signedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.requestId, t.stepOrder),
    index().on(t.stepInstanceId),
    uniqueIndex("approvals_one_waiting_per_assignee")
      .on(t.stepInstanceId, t.approverId)
      .where(sql`${t.result} = 'WAITING'`),
    index().on(t.approverId, t.result),
    check("approvals_has_assignee", sql`num_nonnulls(${t.approverId}, ${t.approverRole}) >= 1`),
    check(
      "approvals_reject_needs_comment",
      sql`${t.result}::text not in ('REJECTED', 'RETURNED') or ${t.comment} is not null`,
    ),
    check(
      "approvals_decided_fields",
      sql`(${t.result}::text in ('APPROVED', 'REJECTED', 'RETURNED')) = (${t.actedById} is not null and ${t.decidedAt} is not null)`,
    ),
    check("approvals_signature_fields", sql`(${t.signedAt} is null) = (${t.contentHash} is null)`),
  ],
);

export const approvalLimits = pgTable(
  "approval_limits",
  {
    id: id(),
    role: varchar({ length: 30 }).unique(),
    userId: text()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    maxAmount: numeric({ precision: 18, scale: 0 }),
    ...timestamps,
  },
  (t) => [
    check("approval_limits_single_subject", sql`num_nonnulls(${t.role}, ${t.userId}) = 1`),
    check("approval_limits_non_negative", sql`${t.maxAmount} is null or ${t.maxAmount} >= 0`),
  ],
);

export const requestConsultations = pgTable(
  "request_consultations",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    round: integer().notNull(),
    askedById: text()
      .notNull()
      .references(() => user.id),
    askedToId: text()
      .notNull()
      .references(() => user.id),
    question: varchar({ length: 1000 }).notNull(),
    answer: varchar({ length: 2000 }),
    answeredAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.requestId),
    index().on(t.askedToId, t.answeredAt),
    check("request_consultations_answer_fields", sql`(${t.answer} is null) = (${t.answeredAt} is null)`),
  ],
);
