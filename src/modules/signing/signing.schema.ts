import {
  boolean,
  char,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/pg-core";

import { certificateKind, signatureRecords, signMode } from "@/modules/signatures/signatures.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const envelopeStatus = pgEnum("signing_envelope_status", ["IN_PROGRESS", "REFUSED", "COMPLETED", "CANCELLED"]);
export const envelopeSignerStatus = pgEnum("signing_envelope_signer_status", ["WAITING", "PENDING", "SIGNED", "REFUSED"]);
export const envelopeEventAction = pgEnum("signing_envelope_event_action", [
  "CREATED",
  "SIGNED",
  "REFUSED",
  "RESUBMITTED",
  "COMPLETED",
  "CANCELLED",
]);

export const signingEnvelopes = pgTable(
  "signing_envelopes",
  {
    id: id(),
    title: varchar({ length: 200 }).notNull(),
    note: varchar({ length: 1000 }),
    createdById: text()
      .notNull()
      .references(() => user.id),
    status: envelopeStatus().notNull().default("IN_PROGRESS"),
    sealRequired: boolean().notNull().default(false),
    currentVersion: integer().notNull().default(1),
    completedAt: timestamp({ withTimezone: true }),
    auditStorageKey: varchar({ length: 36 }),
    ...timestamps,
  },
  (t) => [index().on(t.createdById, t.createdAt)],
);

export const signingEnvelopeVersions = pgTable(
  "signing_envelope_versions",
  {
    id: id(),
    envelopeId: text()
      .notNull()
      .references(() => signingEnvelopes.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    storageKey: varchar({ length: 36 }).notNull(),
    sha256: char({ length: 64 }).notNull(),
    sizeBytes: integer().notNull(),
    sourceFileName: varchar({ length: 255 }),
    sourceStorageKey: varchar({ length: 36 }),
    sourceSha256: char({ length: 64 }),
    recordId: text().references(() => signatureRecords.id),
    createdById: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.envelopeId, t.version)],
);

export const signingEnvelopeSigners = pgTable(
  "signing_envelope_signers",
  {
    id: id(),
    envelopeId: text()
      .notNull()
      .references(() => signingEnvelopes.id, { onDelete: "cascade" }),
    stepOrder: integer().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id),
    kind: certificateKind().notNull().default("PERSON"),
    mode: signMode().notNull().default("DIRECT"),
    title: varchar({ length: 100 }).notNull(),
    status: envelopeSignerStatus().notNull().default("WAITING"),
    actedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.envelopeId, t.stepOrder), index().on(t.userId, t.status)],
);

export const signingEnvelopeEvents = pgTable(
  "signing_envelope_events",
  {
    id: id(),
    envelopeId: text()
      .notNull()
      .references(() => signingEnvelopes.id, { onDelete: "cascade" }),
    actorId: text()
      .notNull()
      .references(() => user.id),
    action: envelopeEventAction().notNull(),
    note: varchar({ length: 1000 }),
    version: integer(),
    sha256: char({ length: 64 }),
    ipAddress: varchar({ length: 64 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.envelopeId, t.createdAt)],
);
