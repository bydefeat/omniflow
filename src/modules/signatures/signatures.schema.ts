import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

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
  (t) => [
    uniqueIndex("user_signature_images_user").on(t.userId).where(sql`${t.userId} is not null`),
    uniqueIndex("user_signature_images_organization").on(sql`(true)`).where(sql`${t.userId} is null`),
  ],
);

export const signMode = pgEnum("sign_mode", ["DIRECT", "KT", "TL", "TUQ"]);
export const authorizationScope = pgEnum("signing_authorization_scope", ["ORGANIZATION_SEAL", "SIGN_ON_BEHALF"]);
export const authorizationStatus = pgEnum("signing_authorization_status", ["ACTIVE", "REVOKED"]);

export const legalRepresentatives = pgTable(
  "legal_representatives",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    title: varchar({ length: 100 }).notNull(),
    validFrom: timestamp({ withTimezone: true }).notNull().defaultNow(),
    validTo: timestamp({ withTimezone: true }),
    appointedById: text().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("legal_representatives_one_current").on(sql`(true)`).where(sql`${t.validTo} is null`)],
);

export const signerProfiles = pgTable("signer_profiles", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  title: varchar({ length: 100 }).notNull(),
  isDeputy: boolean().notNull().default(false),
  ...timestamps,
});

export const signingAuthorizations = pgTable(
  "signing_authorizations",
  {
    id: id(),
    grantorId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    granteeId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    scope: authorizationScope().notNull(),
    validFrom: timestamp({ withTimezone: true }).notNull(),
    validTo: timestamp({ withTimezone: true }).notNull(),
    documentNumber: varchar({ length: 50 }).notNull(),
    documentStorageKey: varchar({ length: 36 }),
    documentFileName: varchar({ length: 255 }),
    status: authorizationStatus().notNull().default("ACTIVE"),
    revokedAt: timestamp({ withTimezone: true }),
    revokedReason: varchar({ length: 300 }),
    createdById: text().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.granteeId, t.scope, t.status)],
);

export const signatureRecords = pgTable(
  "signature_records",
  {
    id: id(),
    certificateId: text()
      .notNull()
      .references(() => signingCertificates.id),
    signerUserId: text().references(() => user.id),
    kind: certificateKind().notNull(),
    mode: signMode().notNull().default("DIRECT"),
    onBehalfOfUserId: text().references(() => user.id),
    authorizationId: text().references(() => signingAuthorizations.id),
    fieldName: varchar({ length: 100 }).notNull(),
    reason: varchar({ length: 300 }).notNull(),
    sha256Before: char({ length: 64 }).notNull(),
    sha256After: char({ length: 64 }).notNull(),
    consentStatement: text(),
    ipAddress: varchar({ length: 64 }),
    userAgent: varchar({ length: 500 }),
    signedAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.sha256After), index().on(t.sha256Before), index().on(t.signerUserId)],
);
