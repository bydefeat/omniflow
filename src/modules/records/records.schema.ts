import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { incomingDocuments, outgoingDocuments } from "@/modules/documents/documents.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const caseFileStatus = pgEnum("case_file_status", ["OPEN", "CLOSED", "ARCHIVED"]);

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
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.year, t.code),
    index().on(t.ownerDepartmentId, t.year),
    check("case_files_closed", sql`(${t.status} = 'OPEN') = (${t.closedAt} is null)`),
    check("case_files_archived", sql`(${t.status} = 'ARCHIVED') = (${t.archivedAt} is not null)`),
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
