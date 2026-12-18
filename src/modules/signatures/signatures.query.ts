import { and, desc, eq, gt, isNull, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

import { getRootCa } from "./signatures.ca";
import {
  legalRepresentatives,
  signerProfiles,
  signingAuthorizations,
  signingCertificates,
  userSignatureImages,
} from "./signatures.schema";

const certificateColumns = {
  id: signingCertificates.id,
  kind: signingCertificates.kind,
  serialNumber: signingCertificates.serialNumber,
  subject: signingCertificates.subject,
  status: signingCertificates.status,
  notBefore: signingCertificates.notBefore,
  notAfter: signingCertificates.notAfter,
  revokedAt: signingCertificates.revokedAt,
  revokedReason: signingCertificates.revokedReason,
  lockedUntil: signingCertificates.lockedUntil,
  createdAt: signingCertificates.createdAt,
};

export type CertificateSummary = Awaited<ReturnType<typeof listOwnCertificates>>[number];

export async function listOwnCertificates(userId: string) {
  return db
    .select(certificateColumns)
    .from(signingCertificates)
    .where(eq(signingCertificates.userId, userId))
    .orderBy(desc(signingCertificates.createdAt));
}

export async function signatureImageDataUrl(userId: string | null) {
  const [row] = await db
    .select({ storageKey: userSignatureImages.storageKey })
    .from(userSignatureImages)
    .where(userId ? eq(userSignatureImages.userId, userId) : isNull(userSignatureImages.userId));
  if (!row) return null;
  const data = await readStoredFile(row.storageKey).catch(() => null);
  return data ? `data:image/png;base64,${Buffer.from(data).toString("base64")}` : null;
}

export async function rootCaConfigured() {
  return getRootCa().then(
    () => true,
    () => false,
  );
}

export type AdminCertificateRow = Awaited<ReturnType<typeof listAllCertificates>>[number];

export async function listAllCertificates() {
  return db
    .select({
      ...certificateColumns,
      userId: signingCertificates.userId,
      userName: user.name,
      userEmail: user.email,
      departmentName: departments.name,
    })
    .from(signingCertificates)
    .leftJoin(user, eq(user.id, signingCertificates.userId))
    .leftJoin(departments, eq(departments.id, user.departmentId))
    .orderBy(desc(signingCertificates.createdAt))
    .limit(500);
}

export async function getCertificateForDownload(certificateId: string) {
  const [row] = await db
    .select({ userId: signingCertificates.userId, serialNumber: signingCertificates.serialNumber, pem: signingCertificates.certificatePem })
    .from(signingCertificates)
    .where(eq(signingCertificates.id, certificateId));
  return row;
}

const grantor = alias(user, "grantor");
const grantee = alias(user, "grantee");

export async function listAuthorizations() {
  return db
    .select({
      id: signingAuthorizations.id,
      scope: signingAuthorizations.scope,
      grantorName: grantor.name,
      granteeName: grantee.name,
      granteeId: signingAuthorizations.granteeId,
      validFrom: signingAuthorizations.validFrom,
      validTo: signingAuthorizations.validTo,
      documentNumber: signingAuthorizations.documentNumber,
      hasDocument: signingAuthorizations.documentStorageKey,
      status: signingAuthorizations.status,
      revokedReason: signingAuthorizations.revokedReason,
      createdAt: signingAuthorizations.createdAt,
    })
    .from(signingAuthorizations)
    .innerJoin(grantor, eq(grantor.id, signingAuthorizations.grantorId))
    .innerJoin(grantee, eq(grantee.id, signingAuthorizations.granteeId))
    .orderBy(desc(signingAuthorizations.createdAt))
    .limit(500);
}

export type AuthorizationRow = Awaited<ReturnType<typeof listAuthorizations>>[number];

export async function listSignerProfiles() {
  return db
    .select({ userId: signerProfiles.userId, name: user.name, email: user.email, title: signerProfiles.title, isDeputy: signerProfiles.isDeputy })
    .from(signerProfiles)
    .innerJoin(user, eq(user.id, signerProfiles.userId))
    .orderBy(user.name);
}

export type SignerProfileRow = Awaited<ReturnType<typeof listSignerProfiles>>[number];

export async function getSignerProfile(userId: string) {
  const [row] = await db.select().from(signerProfiles).where(eq(signerProfiles.userId, userId));
  return row ?? null;
}

export async function listOwnAuthorizations(userId: string) {
  return db
    .select({
      id: signingAuthorizations.id,
      scope: signingAuthorizations.scope,
      grantorName: grantor.name,
      documentNumber: signingAuthorizations.documentNumber,
      validFrom: signingAuthorizations.validFrom,
      validTo: signingAuthorizations.validTo,
      status: signingAuthorizations.status,
    })
    .from(signingAuthorizations)
    .innerJoin(grantor, eq(grantor.id, signingAuthorizations.grantorId))
    .where(eq(signingAuthorizations.granteeId, userId))
    .orderBy(desc(signingAuthorizations.validTo));
}

export async function getAuthorizationFile(authorizationId: string) {
  const [row] = await db
    .select({
      key: signingAuthorizations.documentStorageKey,
      fileName: signingAuthorizations.documentFileName,
      grantorId: signingAuthorizations.grantorId,
      granteeId: signingAuthorizations.granteeId,
    })
    .from(signingAuthorizations)
    .where(eq(signingAuthorizations.id, authorizationId));
  return row;
}

export async function listSealCandidates() {
  const [representative] = await db
    .select({ id: legalRepresentatives.userId, name: user.name, title: legalRepresentatives.title })
    .from(legalRepresentatives)
    .innerJoin(user, eq(user.id, legalRepresentatives.userId))
    .where(isNull(legalRepresentatives.validTo));
  if (!representative) return [];
  const now = new Date();
  const delegates = await db
    .select({ id: grantee.id, name: grantee.name, documentNumber: signingAuthorizations.documentNumber })
    .from(signingAuthorizations)
    .innerJoin(grantee, eq(grantee.id, signingAuthorizations.granteeId))
    .where(
      and(
        eq(signingAuthorizations.scope, "ORGANIZATION_SEAL"),
        eq(signingAuthorizations.status, "ACTIVE"),
        eq(signingAuthorizations.grantorId, representative.id),
        lte(signingAuthorizations.validFrom, now),
        gt(signingAuthorizations.validTo, now),
      ),
    );
  return [
    { id: representative.id, name: representative.name, label: `${representative.name} – ${representative.title} (đại diện theo pháp luật)` },
    ...delegates.map((d) => ({ id: d.id, name: d.name, label: `${d.name} – được ủy quyền theo văn bản số ${d.documentNumber}` })),
  ];
}

export async function hasActivePersonalCertificate(userId: string) {
  const [row] = await db
    .select({ id: signingCertificates.id })
    .from(signingCertificates)
    .where(and(eq(signingCertificates.userId, userId), eq(signingCertificates.status, "ACTIVE"), gt(signingCertificates.notAfter, new Date())));
  return Boolean(row);
}
