import { createHash } from "node:crypto";

import { and, eq, isNull, sql } from "drizzle-orm";

import { type AuditActor, recordAudit } from "@/modules/audit/audit.service";
import { departments } from "@/modules/departments/departments.schema";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { formatDateTime } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";
import { deleteStoredFile, readStoredFile, saveFile } from "@/shared/libs/storage.lib";

import { getRootCa, rootCaDer, signingSecret } from "./signatures.ca";
import {
  CERTIFICATE_YEARS,
  ORGANIZATION_NAME,
  ORGANIZATION_SHORT_NAME,
  PIN_HINT,
  PIN_LOCK_MINUTES,
  PIN_MAX_ATTEMPTS,
  PIN_PATTERN,
  SIGNATURE_IMAGE_MAX_BYTES,
  SIGNATURE_IMAGE_MAX_SIDE,
  SIGNATURE_IMAGE_MIN_SIDE,
  SIGNED_AT_TOLERANCE_MS,
} from "./signatures.constant";
import type { OrganizationSignInput, PersonSignInput, SignResult, VerifyResult } from "./signatures.contract";
import { decryptPrivateKey, encryptPrivateKey, issueCertificate, pemToDer, WrongSecretError } from "./signatures.crypto";
import { signPdfBytes, verifySignedPdf } from "./signatures.pdf";
import { InternalCaProvider } from "./signatures.provider";
import { signingCertificates, userSignatureImages } from "./signatures.schema";

type Certificate = typeof signingCertificates.$inferSelect;

export const SYSTEM_ACTOR: AuditActor = { id: "system", name: "Hệ thống", email: "system@omniflow.local" };

const sha256Hex = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

function assertPin(pin: string) {
  if (!PIN_PATTERN.test(pin)) throw new ActionError("INPUT_PARSE_ERROR", PIN_HINT);
}

async function userActor(userId: string): Promise<AuditActor> {
  const [row] = await db.select({ id: user.id, name: user.name, email: user.email }).from(user).where(eq(user.id, userId));
  if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy người dùng");
  return row;
}

async function currentActor(): Promise<AuditActor> {
  const session = await getSession().catch(() => null);
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : SYSTEM_ACTOR;
}

async function activeCertificate(kind: "PERSON" | "ORGANIZATION", userId?: string) {
  const [row] = await db
    .select()
    .from(signingCertificates)
    .where(
      and(
        eq(signingCertificates.kind, kind),
        eq(signingCertificates.status, "ACTIVE"),
        userId ? eq(signingCertificates.userId, userId) : undefined,
      ),
    );
  return row;
}

function assertUsable(certificate: Certificate | undefined, missing: string): asserts certificate is Certificate {
  if (!certificate) throw new ActionError("PRECONDITION_FAILED", missing);
  if (certificate.notAfter <= new Date()) {
    throw new ActionError("PRECONDITION_FAILED", "Chứng thư số đã hết hạn, cần cấp lại");
  }
}

async function unlockPersonalKey(certificate: Certificate, pin: string, actor: AuditActor) {
  if (certificate.lockedUntil && certificate.lockedUntil > new Date()) {
    throw new ActionError(
      "PRECONDITION_FAILED",
      `Đã nhập sai PIN ${PIN_MAX_ATTEMPTS} lần. Chức năng ký bị khóa đến ${formatDateTime(certificate.lockedUntil)}`,
    );
  }
  try {
    const key = decryptPrivateKey(certificate.encryptedPrivateKey, pin, certificate.serialNumber);
    if (certificate.failedPinAttempts) {
      await db.update(signingCertificates).set({ failedPinAttempts: 0 }).where(eq(signingCertificates.id, certificate.id));
    }
    return key;
  } catch (error) {
    if (!(error instanceof WrongSecretError)) throw error;
  }
  const [row] = await db
    .update(signingCertificates)
    .set({
      failedPinAttempts: sql`case when ${signingCertificates.failedPinAttempts} + 1 >= ${PIN_MAX_ATTEMPTS} then 0 else ${signingCertificates.failedPinAttempts} + 1 end`,
      lockedUntil: sql`case when ${signingCertificates.failedPinAttempts} + 1 >= ${PIN_MAX_ATTEMPTS} then now() + make_interval(mins => ${PIN_LOCK_MINUTES}) else ${signingCertificates.lockedUntil} end`,
    })
    .where(eq(signingCertificates.id, certificate.id))
    .returning({ failed: signingCertificates.failedPinAttempts, lockedUntil: signingCertificates.lockedUntil });
  if (row.lockedUntil && row.lockedUntil > new Date() && row.failed === 0) {
    await recordAudit(db, actor, {
      action: "SIGNING_PIN_LOCKED",
      targetType: "signing_certificate",
      targetId: certificate.id,
      summary: `Khóa ký số ${PIN_LOCK_MINUTES} phút do nhập sai PIN ${PIN_MAX_ATTEMPTS} lần`,
    });
    throw new ActionError(
      "PRECONDITION_FAILED",
      `Đã nhập sai PIN ${PIN_MAX_ATTEMPTS} lần. Chức năng ký bị khóa ${PIN_LOCK_MINUTES} phút`,
    );
  }
  throw new ActionError("UNPROCESSABLE_CONTENT", `Mã PIN không đúng (còn ${PIN_MAX_ATTEMPTS - row.failed} lần thử)`);
}

async function storedImage(userId: string | null) {
  const [row] = await db
    .select({ storageKey: userSignatureImages.storageKey })
    .from(userSignatureImages)
    .where(userId ? eq(userSignatureImages.userId, userId) : isNull(userSignatureImages.userId));
  return row ? new Uint8Array(await readStoredFile(row.storageKey)) : undefined;
}

function assertSignedAt(signedAt: Date) {
  if (Math.abs(signedAt.getTime() - Date.now()) > SIGNED_AT_TOLERANCE_MS) {
    throw new Error("signedAt must be the current time");
  }
}

export async function issuePersonCertificate(userId: string, pin: string) {
  assertPin(pin);
  const [profile] = await db
    .select({ name: user.name, email: user.email, departmentName: departments.name })
    .from(user)
    .innerJoin(departments, eq(departments.id, user.departmentId))
    .where(eq(user.id, userId));
  if (!profile) throw new ActionError("NOT_FOUND", "Không tìm thấy người dùng");
  if (await activeCertificate("PERSON", userId)) {
    throw new ActionError("CONFLICT", "Bạn đã có chứng thư số đang hiệu lực");
  }
  const ca = await getRootCa();
  const { certificate, privateKey } = issueCertificate(
    ca,
    {
      commonName: profile.name,
      organization: ORGANIZATION_SHORT_NAME,
      organizationalUnit: profile.departmentName,
      email: profile.email,
    },
    CERTIFICATE_YEARS,
  );
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(signingCertificates)
        .values({
          userId,
          kind: "PERSON",
          serialNumber: certificate.serialNumber,
          subject: certificate.subject,
          certificatePem: certificate.certificatePem,
          encryptedPrivateKey: encryptPrivateKey(privateKey, pin, certificate.serialNumber),
          notBefore: certificate.notBefore,
          notAfter: certificate.notAfter,
        })
        .returning({ id: signingCertificates.id });
      await recordAudit(tx, { id: userId, name: profile.name, email: profile.email }, {
        action: "SIGNING_CERTIFICATE_ISSUED",
        targetType: "signing_certificate",
        targetId: row.id,
        summary: `Cấp chứng thư số cá nhân cho ${profile.name} (serial ${certificate.serialNumber})`,
        changes: { serialNumber: certificate.serialNumber, subject: certificate.subject },
      });
      return { id: row.id, serialNumber: certificate.serialNumber };
    });
  } catch (error) {
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) {
      throw new ActionError("CONFLICT", "Bạn đã có chứng thư số đang hiệu lực");
    }
    throw error;
  }
}

export async function changeCertificatePin(userId: string, currentPin: string, newPin: string) {
  assertPin(newPin);
  const certificate = await activeCertificate("PERSON", userId);
  assertUsable(certificate, "Bạn chưa kích hoạt chữ ký số");
  const actor = await userActor(userId);
  const key = await unlockPersonalKey(certificate, currentPin, actor);
  await db.transaction(async (tx) => {
    await tx
      .update(signingCertificates)
      .set({ encryptedPrivateKey: encryptPrivateKey(key, newPin, certificate.serialNumber), failedPinAttempts: 0 })
      .where(eq(signingCertificates.id, certificate.id));
    await recordAudit(tx, actor, {
      action: "SIGNING_PIN_CHANGED",
      targetType: "signing_certificate",
      targetId: certificate.id,
      summary: `Đổi PIN chứng thư số (serial ${certificate.serialNumber})`,
    });
  });
}

export async function revokeCertificate(actor: AuditActor, certificateId: string, reason: string) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(signingCertificates)
      .set({ status: "REVOKED", revokedAt: new Date(), revokedReason: reason.slice(0, 300) })
      .where(and(eq(signingCertificates.id, certificateId), eq(signingCertificates.status, "ACTIVE")))
      .returning({ serialNumber: signingCertificates.serialNumber, subject: signingCertificates.subject });
    if (!row) throw new ActionError("NOT_FOUND", "Chứng thư không tồn tại hoặc đã bị thu hồi");
    await recordAudit(tx, actor, {
      action: "SIGNING_CERTIFICATE_REVOKED",
      targetType: "signing_certificate",
      targetId: certificateId,
      summary: `Thu hồi chứng thư ${row.subject.split(",")[0]} (serial ${row.serialNumber}): ${reason}`,
      changes: { reason },
    });
  });
}

export async function issueOrganizationCertificate(actor: AuditActor) {
  const ca = await getRootCa();
  const secret = signingSecret();
  const { certificate, privateKey } = issueCertificate(
    ca,
    { commonName: ORGANIZATION_NAME, organization: ORGANIZATION_SHORT_NAME },
    CERTIFICATE_YEARS,
  );
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('omniflow:organization-certificate'))`);
    const revoked = await tx
      .update(signingCertificates)
      .set({ status: "REVOKED", revokedAt: new Date(), revokedReason: "Cấp lại chứng thư tổ chức" })
      .where(and(eq(signingCertificates.kind, "ORGANIZATION"), eq(signingCertificates.status, "ACTIVE")))
      .returning({ id: signingCertificates.id });
    const [row] = await tx
      .insert(signingCertificates)
      .values({
        kind: "ORGANIZATION",
        serialNumber: certificate.serialNumber,
        subject: certificate.subject,
        certificatePem: certificate.certificatePem,
        encryptedPrivateKey: encryptPrivateKey(privateKey, secret, certificate.serialNumber),
        notBefore: certificate.notBefore,
        notAfter: certificate.notAfter,
      })
      .returning({ id: signingCertificates.id });
    await recordAudit(tx, actor, {
      action: "SIGNING_CERTIFICATE_ISSUED",
      targetType: "signing_certificate",
      targetId: row.id,
      summary: `${revoked.length ? "Cấp lại" : "Cấp"} chứng thư số tổ chức (serial ${certificate.serialNumber})`,
      changes: { serialNumber: certificate.serialNumber, replaced: revoked.map((r) => r.id) },
    });
    return { id: row.id, serialNumber: certificate.serialNumber };
  });
}

function inspectPng(data: Uint8Array) {
  const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (buffer.length > SIGNATURE_IMAGE_MAX_BYTES) {
    throw new ActionError("PAYLOAD_TOO_LARGE", `Ảnh tối đa ${SIGNATURE_IMAGE_MAX_BYTES / 1024} KB`);
  }
  if (buffer.length < 33 || buffer.toString("hex", 0, 8) !== "89504e470d0a1a0a" || buffer.toString("latin1", 12, 16) !== "IHDR") {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Ảnh phải là tệp PNG");
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const colorType = buffer[25];
  let transparent = colorType === 4 || colorType === 6;
  for (let at = 8; !transparent && at + 8 <= buffer.length; ) {
    const length = buffer.readUInt32BE(at);
    const type = buffer.toString("latin1", at + 4, at + 8);
    if (type === "tRNS") transparent = true;
    if (type === "IDAT" || type === "IEND") break;
    at += length + 12;
  }
  if (Math.min(width, height) < SIGNATURE_IMAGE_MIN_SIDE || Math.max(width, height) > SIGNATURE_IMAGE_MAX_SIDE) {
    throw new ActionError(
      "UNPROCESSABLE_CONTENT",
      `Kích thước ảnh phải từ ${SIGNATURE_IMAGE_MIN_SIDE} đến ${SIGNATURE_IMAGE_MAX_SIDE} điểm ảnh mỗi chiều`,
    );
  }
  if (!transparent) throw new ActionError("UNPROCESSABLE_CONTENT", "Ảnh PNG phải có nền trong suốt");
  return { width, height, sizeBytes: buffer.length };
}

export async function setSignatureImage(actor: AuditActor, ownerUserId: string | null, png: Uint8Array) {
  const info = inspectPng(png);
  const storageKey = await saveFile(png);
  const ownerFilter = ownerUserId ? eq(userSignatureImages.userId, ownerUserId) : isNull(userSignatureImages.userId);
  try {
    const previous = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(userSignatureImages).where(ownerFilter).for("update");
      if (existing) {
        await tx.update(userSignatureImages).set({ storageKey, ...info }).where(eq(userSignatureImages.id, existing.id));
      } else {
        await tx.insert(userSignatureImages).values({ userId: ownerUserId, storageKey, ...info });
      }
      await recordAudit(tx, actor, {
        action: "SIGNATURE_IMAGE_UPDATED",
        targetType: ownerUserId ? "user" : "signing_certificate",
        targetId: ownerUserId,
        summary: ownerUserId ? "Cập nhật ảnh chữ ký" : "Cập nhật ảnh con dấu tổ chức",
        changes: info,
      });
      return existing?.storageKey;
    });
    if (previous) await deleteStoredFile(previous);
  } catch (error) {
    await deleteStoredFile(storageKey);
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) throw new ActionError("CONFLICT", "Ảnh vừa được cập nhật ở nơi khác, vui lòng thử lại");
    throw error;
  }
}

export async function removeSignatureImage(actor: AuditActor, ownerUserId: string | null) {
  const [removed] = await db.transaction(async (tx) => {
    const rows = await tx
      .delete(userSignatureImages)
      .where(ownerUserId ? eq(userSignatureImages.userId, ownerUserId) : isNull(userSignatureImages.userId))
      .returning({ storageKey: userSignatureImages.storageKey });
    if (rows.length) {
      await recordAudit(tx, actor, {
        action: "SIGNATURE_IMAGE_UPDATED",
        targetType: ownerUserId ? "user" : "signing_certificate",
        targetId: ownerUserId,
        summary: ownerUserId ? "Xóa ảnh chữ ký" : "Xóa ảnh con dấu tổ chức",
      });
    }
    return rows;
  });
  if (removed) await deleteStoredFile(removed.storageKey);
}

export async function signPdfAsPerson(input: PersonSignInput): Promise<SignResult> {
  assertSignedAt(input.appearance.signedAt);
  const certificate = await activeCertificate("PERSON", input.signerUserId);
  assertUsable(certificate, "Bạn chưa kích hoạt chữ ký số. Vào Hồ sơ → Chữ ký số để đặt mã PIN");
  const actor = await userActor(input.signerUserId);
  const key = await unlockPersonalKey(certificate, input.pin, actor);
  const imagePng = input.appearance.imagePng ?? (await storedImage(input.signerUserId));
  const provider = new InternalCaProvider(key, [pemToDer(certificate.certificatePem), await rootCaDer()]);
  const pdf = await signPdfBytes(input.pdf, provider, {
    slot: input.slot,
    reason: input.reason,
    signerName: input.appearance.signerName,
    signedAt: input.appearance.signedAt,
    appearance: { kind: "PERSON", appearance: { ...input.appearance, imagePng } },
  });
  const sha256 = sha256Hex(pdf);
  await recordAudit(db, actor, {
    action: "PDF_SIGNED",
    targetType: "signing_certificate",
    targetId: certificate.id,
    summary: `Ký số ô "${input.slot.name}" (${input.reason})`,
    changes: { field: input.slot.name, reason: input.reason, mode: input.appearance.mode, sha256 },
  });
  return { pdf, certificateId: certificate.id, sha256 };
}

export async function signPdfAsOrganization(input: OrganizationSignInput): Promise<SignResult> {
  const certificate = await activeCertificate("ORGANIZATION");
  assertUsable(certificate, "Chưa có chứng thư số tổ chức. Quản trị viên cần cấp tại trang Chữ ký số");
  const key = decryptPrivateKey(certificate.encryptedPrivateKey, signingSecret(), certificate.serialNumber);
  const sealPng = input.sealPng ?? (await storedImage(null));
  const signedAt = new Date();
  const provider = new InternalCaProvider(key, [pemToDer(certificate.certificatePem), await rootCaDer()]);
  const pdf = await signPdfBytes(input.pdf, provider, {
    slot: input.slot,
    reason: input.reason,
    signerName: ORGANIZATION_NAME,
    signedAt,
    appearance: { kind: "ORGANIZATION", organizationName: ORGANIZATION_NAME, signedAt, sealPng },
  });
  const sha256 = sha256Hex(pdf);
  await recordAudit(db, await currentActor(), {
    action: "PDF_SIGNED",
    targetType: "signing_certificate",
    targetId: certificate.id,
    summary: `Ký số tổ chức ô "${input.slot.name}" (${input.reason})`,
    changes: { field: input.slot.name, reason: input.reason, sha256 },
  });
  return { pdf, certificateId: certificate.id, sha256 };
}

export async function verifyPdf(pdf: Uint8Array): Promise<VerifyResult> {
  return verifySignedPdf(pdf, await rootCaDer(), async (serialNumber) => {
    const [row] = await db
      .select({ status: signingCertificates.status, revokedAt: signingCertificates.revokedAt })
      .from(signingCertificates)
      .where(eq(signingCertificates.serialNumber, serialNumber));
    return row && { revokedAt: row.status === "REVOKED" ? row.revokedAt : null };
  });
}
