import { desc, eq, isNull } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

import { getRootCa } from "./signatures.ca";
import { signingCertificates, userSignatureImages } from "./signatures.schema";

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
