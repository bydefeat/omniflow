import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { requests } from "@/modules/requests/requests.schema";
import type { SignatureSlot } from "@/modules/signatures/signatures.contract";
import { signMode } from "@/modules/signatures/signatures.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

import {
  ASSIGNMENT_ROLES,
  DOCUMENT_KINDS,
  INCOMING_STATUSES,
  OUTGOING_STATUSES,
  URGENCIES,
} from "./documents.constant";

export const documentKind = pgEnum("document_kind", DOCUMENT_KINDS);
export const outgoingStatus = pgEnum("outgoing_status", OUTGOING_STATUSES);
export const incomingStatus = pgEnum("incoming_status", INCOMING_STATUSES);
export const documentUrgency = pgEnum("document_urgency", URGENCIES);
export const registerDirection = pgEnum("register_direction", ["OUT", "IN"]);
export const assignmentRole = pgEnum("assignment_role", ASSIGNMENT_ROLES);

export const organizationSettings = pgTable(
  "organization_settings",
  {
    id: varchar({ length: 20 }).primaryKey().default("default"),
    parentName: varchar({ length: 200 }),
    name: varchar({ length: 200 }).notNull(),
    abbreviation: varchar({ length: 20 }).notNull(),
    place: varchar({ length: 100 }).notNull(),
    address: varchar({ length: 300 }),
    phone: varchar({ length: 50 }),
    email: varchar({ length: 100 }),
    website: varchar({ length: 100 }),
    legalRepresentativeId: text().references(() => user.id),
    legalRepresentativeTitle: varchar({ length: 150 }),
    ...timestamps,
  },
  (t) => [check("organization_settings_singleton", sql`${t.id} = 'default'`)],
);

export const documentRegisters = pgTable(
  "document_registers",
  {
    id: id(),
    year: integer().notNull(),
    direction: registerDirection().notNull(),
    code: varchar({ length: 30 }).notNull(),
    name: varchar({ length: 150 }).notNull(),
    lastNumber: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.year, t.direction, t.code),
    uniqueIndex("document_registers_one_out_per_year").on(t.year).where(sql`${t.direction} = 'OUT'`),
    check("document_registers_last_number_non_negative", sql`${t.lastNumber} >= 0`),
  ],
);

export type DocumentItem = {
  name: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  amount: string;
  vatRate?: string | null;
  vatAmount?: string | null;
};

export type DocumentApprovalEntry = {
  slotName: string;
  title: string;
  name: string;
  decidedAt: string | null;
  note: string | null;
};

export type DocumentContent = {
  bases?: string[];
  paragraphs?: string[];
  authority?: string;
  articles?: string[];
  leave?: {
    applicantName: string;
    position: string;
    department: string;
    leaveKind: string;
    place: string;
    from: string;
    to: string;
    period?: string | null;
    days?: number | null;
    handover: string | null;
    requestCode: string | null;
    requestDate: string | null;
  };
  payment?: {
    requesterName: string;
    department: string;
    requestCode: string | null;
    purpose: string;
    info: [string, string][];
    items: DocumentItem[];
    subtotal: string;
    vatTotal: string;
    total: string;
    attachments: string[];
    approvals: DocumentApprovalEntry[];
  };
};

export const outgoingDocuments = pgTable(
  "outgoing_documents",
  {
    id: id(),
    verifyCode: varchar({ length: 30 }).notNull().unique(),
    kind: documentKind().notNull(),
    status: outgoingStatus().notNull().default("DRAFT"),
    subject: varchar({ length: 500 }).notNull(),
    urgency: documentUrgency().notNull().default("NORMAL"),
    recipients: jsonb().$type<string[]>().notNull().default([]),
    content: jsonb().$type<DocumentContent>().notNull().default({}),
    uploaded: boolean().notNull().default(false),
    receivers: jsonb().$type<string[]>().notNull().default([]),
    copies: integer().notNull().default(1),
    departmentId: text()
      .notNull()
      .references(() => departments.id),
    drafterId: text()
      .notNull()
      .references(() => user.id),
    reviewerId: text().references(() => user.id),
    signerId: text()
      .notNull()
      .references(() => user.id),
    signMode: signMode().notNull().default("DIRECT"),
    principalId: text().references(() => user.id),
    authorityTitle: varchar({ length: 150 }),
    signerTitle: varchar({ length: 150 }).notNull(),
    requestId: text()
      .unique()
      .references(() => requests.id),
    repliesToId: text().references((): AnyPgColumn => incomingDocuments.id),
    correctsId: text().references((): AnyPgColumn => outgoingDocuments.id),
    contentInitialedById: text().references(() => user.id),
    contentInitialedAt: timestamp({ withTimezone: true }),
    formatInitialedById: text().references(() => user.id),
    formatInitialedAt: timestamp({ withTimezone: true }),
    signedAt: timestamp({ withTimezone: true }),
    registerId: text().references(() => documentRegisters.id),
    number: integer(),
    symbol: varchar({ length: 60 }),
    issuedAt: timestamp({ withTimezone: true }),
    issuedById: text().references(() => user.id),
    recalledAt: timestamp({ withTimezone: true }),
    recalledById: text().references(() => user.id),
    recallReason: varchar({ length: 500 }),
    currentVersion: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.registerId, t.number),
    index().on(t.status),
    index().on(t.drafterId),
    index().on(t.signerId, t.status),
    index().on(t.reviewerId, t.status),
    check(
      "outgoing_documents_number_when_issued",
      sql`(${t.status}::text in ('ISSUED', 'RECALLED')) = (${t.number} is not null and ${t.symbol} is not null and ${t.registerId} is not null and ${t.issuedAt} is not null)`,
    ),
    check("outgoing_documents_recall_reason", sql`(${t.status} = 'RECALLED') = (${t.recallReason} is not null)`),
    check("outgoing_documents_copies_positive", sql`${t.copies} > 0`),
    check("outgoing_documents_authority_for_mode", sql`${t.signMode} = 'DIRECT' or ${t.authorityTitle} is not null`),
  ],
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: id(),
    documentId: text()
      .notNull()
      .references(() => outgoingDocuments.id),
    version: integer().notNull(),
    label: varchar({ length: 200 }).notNull(),
    storageKey: varchar({ length: 100 }).notNull(),
    sha256: varchar({ length: 64 }).notNull(),
    sizeBytes: integer().notNull(),
    signed: boolean().notNull().default(false),
    certificateId: varchar({ length: 100 }),
    slots: jsonb().$type<SignatureSlot[]>().notNull().default([]),
    snapshot: jsonb().$type<Record<string, unknown>>(),
    sourceFileName: varchar({ length: 255 }),
    sourceStorageKey: varchar({ length: 100 }),
    sourceMimeType: varchar({ length: 100 }),
    sourceSha256: varchar({ length: 64 }),
    createdById: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex().on(t.documentId, t.version),
    index().on(t.sha256),
    check(
      "document_versions_source_file",
      sql`(${t.sourceStorageKey} is null) = (${t.sourceSha256} is null) and (${t.sourceStorageKey} is null) = (${t.sourceFileName} is null)`,
    ),
  ],
);

export const documentDistributions = pgTable(
  "document_distributions",
  {
    id: id(),
    documentId: text()
      .notNull()
      .references(() => outgoingDocuments.id),
    departmentId: text().references(() => departments.id),
    userId: text().references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.documentId),
    check("document_distributions_one_target", sql`num_nonnulls(${t.departmentId}, ${t.userId}) = 1`),
  ],
);

export const documentConsultations = pgTable(
  "document_consultations",
  {
    id: id(),
    documentId: text()
      .notNull()
      .references(() => outgoingDocuments.id),
    askedById: text()
      .notNull()
      .references(() => user.id),
    consulteeId: text()
      .notNull()
      .references(() => user.id),
    question: varchar({ length: 1000 }).notNull(),
    answer: varchar({ length: 2000 }),
    answeredAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.documentId),
    index().on(t.consulteeId, t.answeredAt),
    check("document_consultations_answer", sql`(${t.answer} is null) = (${t.answeredAt} is null)`),
  ],
);

export const incomingDocuments = pgTable(
  "incoming_documents",
  {
    id: id(),
    registerId: text()
      .notNull()
      .references(() => documentRegisters.id),
    arrivalNumber: integer().notNull(),
    receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    status: incomingStatus().notNull().default("RECEIVED"),
    senderName: varchar({ length: 200 }).notNull(),
    originalSymbol: varchar({ length: 60 }).notNull(),
    originalDate: date().notNull(),
    kindName: varchar({ length: 100 }).notNull(),
    subject: varchar({ length: 500 }).notNull(),
    urgency: documentUrgency().notNull().default("NORMAL"),
    fileName: varchar({ length: 255 }),
    storageKey: varchar({ length: 100 }),
    mimeType: varchar({ length: 100 }),
    sizeBytes: integer(),
    sha256: varchar({ length: 64 }),
    sourceOutgoingId: text().references((): AnyPgColumn => outgoingDocuments.id),
    receivedById: text()
      .notNull()
      .references(() => user.id),
    leaderId: text().references(() => user.id),
    directive: varchar({ length: 2000 }),
    directedAt: timestamp({ withTimezone: true }),
    deadline: date(),
    completedAt: timestamp({ withTimezone: true }),
    completedById: text().references(() => user.id),
    result: varchar({ length: 2000 }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.registerId, t.arrivalNumber),
    index().on(t.status),
    index().on(t.leaderId, t.status),
    check("incoming_documents_file", sql`(${t.storageKey} is null) = (${t.fileName} is null)`),
    check("incoming_documents_done", sql`(${t.status} = 'DONE') = (${t.completedAt} is not null)`),
    check("incoming_documents_directing_leader", sql`${t.status} <> 'DIRECTING' or ${t.leaderId} is not null`),
  ],
);

export const incomingAssignments = pgTable(
  "incoming_assignments",
  {
    id: id(),
    incomingId: text()
      .notNull()
      .references(() => incomingDocuments.id),
    role: assignmentRole().notNull(),
    departmentId: text().references(() => departments.id),
    userId: text().references(() => user.id),
    assignedById: text()
      .notNull()
      .references(() => user.id),
    active: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.incomingId),
    index().on(t.userId),
    index().on(t.departmentId),
    uniqueIndex("incoming_assignments_one_active_lead")
      .on(t.incomingId)
      .where(sql`${t.role} = 'LEAD' and ${t.active}`),
    check("incoming_assignments_one_target", sql`num_nonnulls(${t.departmentId}, ${t.userId}) = 1`),
  ],
);

export const documentEvents = pgTable(
  "document_events",
  {
    id: id(),
    outgoingId: text().references(() => outgoingDocuments.id),
    incomingId: text().references(() => incomingDocuments.id),
    actorId: text()
      .notNull()
      .references(() => user.id),
    action: varchar({ length: 40 }).notNull(),
    comment: varchar({ length: 2000 }),
    version: integer(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.outgoingId, t.createdAt),
    index().on(t.incomingId, t.createdAt),
    check("document_events_one_target", sql`num_nonnulls(${t.outgoingId}, ${t.incomingId}) = 1`),
  ],
);
