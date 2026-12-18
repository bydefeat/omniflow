import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { incomingDocuments, outgoingDocuments } from "@/modules/documents/documents.schema";
import { requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const caseFileStatus = pgEnum("case_file_status", ["OPEN", "CLOSED", "ARCHIVED", "DESTROYED"]);
export const archiveTransferStatus = pgEnum("archive_transfer_status", ["SIGNING", "COMPLETED", "CANCELLED"]);
export const destructionStatus = pgEnum("record_destruction_status", ["APPRAISING", "APPRAISED", "DECIDED", "DESTROYED", "CANCELLED"]);

export const archiveTransferSeq = pgSequence("archive_transfer_seq");
export const recordDestructionSeq = pgSequence("record_destruction_seq");

export const caseFiles = pgTable(
  "case_files",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull(),
    title: varchar({ length: 500 }).notNull(),
    year: integer().notNull(),
    retention: varchar({ length: 30 }).notNull(),
    ownerDepartmentId: text()
      .notNull()
      .references(() => departments.id),
    keeperId: text()
      .notNull()
      .references(() => user.id),
    status: caseFileStatus().notNull().default("OPEN"),
    note: varchar({ length: 1000 }),
    createdById: text()
      .notNull()
      .references(() => user.id),
    closedAt: timestamp({ withTimezone: true }),
    closedById: text().references(() => user.id),
    archivedAt: timestamp({ withTimezone: true }),
    archivedById: text().references(() => user.id),
    archiveTransferId: text().references((): AnyPgColumn => archiveTransfers.id, { onDelete: "set null" }),
    destructionId: text().references((): AnyPgColumn => recordDestructions.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.year, t.code),
    index().on(t.ownerDepartmentId, t.year),
    check("case_files_closed", sql`(${t.status} = 'OPEN') = (${t.closedAt} is null)`),
    check("case_files_archived", sql`(${t.status}::text in ('ARCHIVED', 'DESTROYED')) = (${t.archivedAt} is not null)`),
    check("case_files_permanent_kept", sql`not (${t.status}::text = 'DESTROYED' and ${t.retention} = 'Vĩnh viễn')`),
    index().on(t.archiveTransferId),
    index().on(t.destructionId),
  ],
);

export const caseFileItems = pgTable(
  "case_file_items",
  {
    id: id(),
    caseFileId: text()
      .notNull()
      .references(() => caseFiles.id, { onDelete: "cascade" }),
    outgoingId: text().references(() => outgoingDocuments.id),
    incomingId: text().references(() => incomingDocuments.id),
    requestId: text().references(() => requests.id),
    pages: integer(),
    addedById: text()
      .notNull()
      .references(() => user.id),
    addedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.caseFileId),
    uniqueIndex().on(t.outgoingId),
    uniqueIndex().on(t.incomingId),
    uniqueIndex().on(t.requestId),
    check("case_file_items_one_target", sql`num_nonnulls(${t.outgoingId}, ${t.incomingId}, ${t.requestId}) = 1`),
    check("case_file_items_pages", sql`${t.pages} is null or ${t.pages} > 0`),
  ],
);

export const archiveTransfers = pgTable(
  "archive_transfers",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    departmentId: text()
      .notNull()
      .references(() => departments.id),
    giverId: text()
      .notNull()
      .references(() => user.id),
    receiverId: text()
      .notNull()
      .references(() => user.id),
    status: archiveTransferStatus().notNull().default("SIGNING"),
    envelopeId: text().references(() => signingEnvelopes.id),
    createdById: text()
      .notNull()
      .references(() => user.id),
    completedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.envelopeId),
    check("archive_transfers_parties", sql`${t.giverId} <> ${t.receiverId}`),
    check("archive_transfers_completed", sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`),
  ],
);

export const recordDestructions = pgTable(
  "record_destructions",
  {
    id: id(),
    code: varchar({ length: 30 }).notNull().unique(),
    reason: varchar({ length: 1000 }).notNull(),
    councilIds: text().array().notNull(),
    status: destructionStatus().notNull().default("APPRAISING"),
    envelopeId: text().references(() => signingEnvelopes.id),
    decisionNumber: varchar({ length: 50 }),
    decisionDate: date(),
    decisionDocumentId: text().references(() => outgoingDocuments.id),
    decidedById: text().references(() => user.id),
    destroyedOn: date(),
    method: varchar({ length: 200 }),
    destroyedById: text().references(() => user.id),
    createdById: text()
      .notNull()
      .references(() => user.id),
    ...timestamps,
  },
  (t) => [
    index().on(t.envelopeId),
    index().on(t.decisionDocumentId),
    check("record_destructions_council", sql`cardinality(${t.councilIds}) between 3 and 15`),
    check(
      "record_destructions_decided",
      sql`(${t.status} in ('DECIDED', 'DESTROYED')) = (${t.decisionNumber} is not null and ${t.decisionDate} is not null)`,
    ),
    check("record_destructions_destroyed", sql`(${t.status} = 'DESTROYED') = (${t.destroyedOn} is not null and ${t.method} is not null)`),
  ],
);
