import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  unique,
  varchar,
} from "drizzle-orm/pg-core";

import { DOCUMENT_KINDS } from "@/modules/documents/documents.constant";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

import type { Condition, FormField } from "./request-types.validation";

export const requestUrgency = pgEnum("request_urgency", ["NORMAL", "URGENT", "VERY_URGENT", "FLASH"]);

export const requestTypes = pgTable(
  "request_types",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    name: varchar({ length: 100 }).notNull(),
    description: varchar({ length: 500 }),
    slaHours: integer().notNull(),
    hasLineItems: boolean().notNull().default(false),
    formSchema: jsonb().$type<FormField[]>().notNull().default([]),
    defaultUrgency: requestUrgency().notNull().default("NORMAL"),
    allowOverBudget: boolean().notNull().default(false),
    requiresRequesterSignature: boolean().notNull().default(false),
    outputDocumentKind: varchar({ length: 40 }).$type<(typeof DOCUMENT_KINDS)[number]>(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    check("request_types_sla_hours_positive", sql`${t.slaHours} > 0`),
    check(
      "request_types_output_document_kind",
      sql`${t.outputDocumentKind} is null or ${t.outputDocumentKind} in (${sql.raw(DOCUMENT_KINDS.map((k) => `'${k}'`).join(", "))})`,
    ),
  ],
);

export const stepMode = pgEnum("step_mode", ["ONE", "ANY", "ALL", "QUORUM"]);
export const returnTarget = pgEnum("return_target", ["REQUESTER", "PREVIOUS_STEP"]);
export const resumeFrom = pgEnum("resume_from", ["RETURNING_STEP", "FIRST_STEP"]);
export const assigneeKind = pgEnum("assignee_kind", ["MANAGER", "DEPARTMENT_HEAD", "ROLE", "USER"]);

export const approvalSteps = pgTable(
  "approval_steps",
  {
    id: id(),
    requestTypeId: text()
      .notNull()
      .references(() => requestTypes.id, { onDelete: "cascade" }),
    stepOrder: integer().notNull(),
    name: varchar({ length: 100 }).notNull(),
    mode: stepMode().notNull().default("ONE"),
    quorum: integer(),
    condition: jsonb().$type<Condition>(),
    returnTarget: returnTarget().notNull().default("REQUESTER"),
    resumeFrom: resumeFrom().notNull().default("RETURNING_STEP"),
    requiresSignature: boolean().notNull().default(false),
    signerTitle: varchar({ length: 100 }),
    slaHours: integer(),
    escalateAfterHours: integer(),
    ...timestamps,
  },
  (t) => [
    unique().on(t.requestTypeId, t.stepOrder),
    check("approval_steps_step_order_positive", sql`${t.stepOrder} > 0`),
    check("approval_steps_quorum_matches_mode", sql`(${t.mode} = 'QUORUM') = (${t.quorum} is not null and ${t.quorum} >= 1)`),
    check("approval_steps_sla_positive", sql`${t.slaHours} is null or ${t.slaHours} > 0`),
    check("approval_steps_escalate_positive", sql`${t.escalateAfterHours} is null or ${t.escalateAfterHours} > 0`),
  ],
);

export const approvalStepAssignees = pgTable(
  "approval_step_assignees",
  {
    id: id(),
    stepId: text()
      .notNull()
      .references(() => approvalSteps.id, { onDelete: "cascade" }),
    sortOrder: integer().notNull(),
    kind: assigneeKind().notNull(),
    role: varchar({ length: 30 }),
    userId: text().references(() => user.id),
    required: boolean().notNull().default(false),
  },
  (t) => [
    index().on(t.stepId),
    check("approval_step_assignees_role_matches_kind", sql`(${t.kind} = 'ROLE') = (${t.role} is not null)`),
    check("approval_step_assignees_user_matches_kind", sql`(${t.kind} = 'USER') = (${t.userId} is not null)`),
  ],
);
