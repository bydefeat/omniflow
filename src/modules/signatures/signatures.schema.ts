import { sql } from "drizzle-orm";
import { index, integer, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, varchar } from "drizzle-orm/pg-core";

import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const certificateKind = pgEnum("certificate_kind", ["PERSON", "ORGANIZATION"]);
export const certificateProvider = pgEnum("certificate_provider", ["INTERNAL_CA"]);
export const certificateStatus = pgEnum("certificate_status", ["ACTIVE", "REVOKED"]);

export const signingCertificates = pgTable(
  "signing_certificates",
  {
    id: id(),
    userId: text().references(() => user.id, { onDelete: "restrict" }),
    kind: certificateKind().notNull(),
    provider: certificateProvider().notNull().default("INTERNAL_CA"),
    serialNumber: varchar({ length: 64 }).notNull().unique(),
    subject: varchar({ length: 500 }).notNull(),
    certificatePem: text().notNull(),
    encryptedPrivateKey: text().notNull(),
    status: certificateStatus().notNull().default("ACTIVE"),
    revokedAt: timestamp({ withTimezone: true }),
    revokedReason: varchar({ length: 300 }),
    notBefore: timestamp({ withTimezone: true }).notNull(),
    notAfter: timestamp({ withTimezone: true }).notNull(),
    failedPinAttempts: integer().notNull().default(0),
    lockedUntil: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index().on(t.userId),
    uniqueIndex("signing_certificates_one_active_person")
      .on(t.userId)
      .where(sql`${t.status} = 'ACTIVE' and ${t.kind} = 'PERSON'`),
    uniqueIndex("signing_certificates_one_active_organization")
      .on(t.kind)
      .where(sql`${t.status} = 'ACTIVE' and ${t.kind} = 'ORGANIZATION'`),
  ],
);

export const userSignatureImages = pgTable(
  "user_signature_images",
  {
    id: id(),
    userId: text().references(() => user.id, { onDelete: "cascade" }),
    storageKey: varchar({ length: 36 }).notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    sizeBytes: integer().notNull(),
    ...timestamps,
  },
  (t) => [unique("user_signature_images_owner").on(t.userId).nullsNotDistinct()],
);
