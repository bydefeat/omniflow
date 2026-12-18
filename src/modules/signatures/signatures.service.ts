import { createHash } from "node:crypto";

import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { type AuditActor, recordAudit } from "@/modules/audit/audit.service";
import { departments } from "@/modules/departments/departments.schema";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { formatDateTime } from "@/shared/libs/format.lib";
import { clientIp } from "@/shared/libs/request-ip.lib";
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
import type {
  OrganizationSignInput,
  PersonSignInput,
  SignatureRecordInfo,
  SignConsent,
  SignMode,
  SignResult,
  SignTx,
  VerifyResult,
} from "./signatures.contract";
import { decryptPrivateKey, encryptPrivateKey, issueCertificate, pemToDer, WrongSecretError } from "./signatures.crypto";
import { signPdfBytes, verifySignedPdf } from "./signatures.pdf";
import { InternalCaProvider } from "./signatures.provider";
import {
  legalRepresentatives,
  signatureRecords,
  signerProfiles,
  signingAuthorizations,
  signingCertificates,
  userSignatureImages,
} from "./signatures.schema";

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

export async function verifySignerPin(userId: string, pin: string) {
  assertPin(pin);
  const certificate = await activeCertificate("PERSON", userId);
  assertUsable(certificate, "Bạn chưa kích hoạt chữ ký số. Vào Hồ sơ → Chữ ký số để đặt mã PIN");
  await unlockPersonalKey(certificate, pin, await userActor(userId));
  return certificate.serialNumber;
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
  const representative = await currentLegalRepresentative();
  const { certificate, privateKey } = issueCertificate(
    ca,
    {
      commonName: ORGANIZATION_NAME,
      organization: ORGANIZATION_SHORT_NAME,
      organizationalUnit: representative
        ? `Đại diện theo pháp luật: ${representative.name} - ${representative.title}`
        : undefined,
    },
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

async function requestMeta() {
  try {
    const requestHeaders = await headers();
    return { ipAddress: await clientIp(), userAgent: requestHeaders.get("user-agent")?.slice(0, 500) ?? null };
  } catch (error) {
    unstable_rethrow(error);
    return { ipAddress: null, userAgent: null };
  }
}

function assertConsent(pdf: Uint8Array, consent: SignConsent | undefined) {
  if (consent && consent.previewSha256 !== sha256Hex(pdf)) {
    throw new ActionError("CONFLICT", "Tài liệu đã thay đổi so với bản bạn đã xem. Vui lòng tải lại và kiểm tra trước khi ký");
  }
}

export async function currentLegalRepresentative() {
  const [row] = await db
    .select({ userId: legalRepresentatives.userId, title: legalRepresentatives.title, name: user.name })
    .from(legalRepresentatives)
    .innerJoin(user, eq(user.id, legalRepresentatives.userId))
    .where(isNull(legalRepresentatives.validTo));
  return row;
}

export async function setLegalRepresentative(actor: AuditActor, userId: string, title: string) {
  const [target] = await db.select({ name: user.name, banned: user.banned }).from(user).where(eq(user.id, userId));
  if (!target || target.banned) throw new ActionError("UNPROCESSABLE_CONTENT", "Người được chọn không tồn tại hoặc đang bị khóa");
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('omniflow:legal-representative'))`);
    await tx.update(legalRepresentatives).set({ validTo: new Date() }).where(isNull(legalRepresentatives.validTo));
    await tx.insert(legalRepresentatives).values({ userId, title, appointedById: actor.id });
    await recordAudit(tx, actor, {
      action: "LEGAL_REPRESENTATIVE_SET",
      targetType: "user",
      targetId: userId,
      summary: `Đặt người đại diện theo pháp luật: ${target.name} - ${title}`,
    });
  });
  return issueOrganizationCertificate(actor);
}

export async function activeAuthorization(granteeId: string, scope: "ORGANIZATION_SEAL" | "SIGN_ON_BEHALF", grantorId?: string) {
  const now = new Date();
  const [row] = await db
    .select()
    .from(signingAuthorizations)
    .where(
      and(
        eq(signingAuthorizations.granteeId, granteeId),
        eq(signingAuthorizations.scope, scope),
        eq(signingAuthorizations.status, "ACTIVE"),
        lte(signingAuthorizations.validFrom, now),
        gt(signingAuthorizations.validTo, now),
        grantorId ? eq(signingAuthorizations.grantorId, grantorId) : undefined,
      ),
    )
    .orderBy(signingAuthorizations.validTo);
  return row;
}

async function resolvePersonalMode(signerUserId: string, mode: SignMode, onBehalfOfUserId?: string) {
  if (mode === "DIRECT") return { onBehalfOfUserId: null, authorizationId: null, note: undefined };
  if (mode === "KT") {
    const [profile] = await db.select().from(signerProfiles).where(eq(signerProfiles.userId, signerUserId));
    if (!profile?.isDeputy) {
      throw new ActionError("FORBIDDEN", "Chỉ cấp phó được giao (quản trị viên đánh dấu) mới được ký thay (KT.)");
    }
    return { onBehalfOfUserId: onBehalfOfUserId ?? null, authorizationId: null, note: undefined };
  }
  if (!onBehalfOfUserId) {
    const now = new Date();
    const held = await db
      .select({ id: signingAuthorizations.id })
      .from(signingAuthorizations)
      .where(
        and(
          eq(signingAuthorizations.granteeId, signerUserId),
          eq(signingAuthorizations.scope, "SIGN_ON_BEHALF"),
          eq(signingAuthorizations.status, "ACTIVE"),
          lte(signingAuthorizations.validFrom, now),
          gt(signingAuthorizations.validTo, now),
        ),
      )
      .limit(2);
    if (held.length > 1) {
      throw new ActionError("PRECONDITION_FAILED", "Bạn đang giữ nhiều giấy ủy quyền; văn bản phải ghi rõ ký thừa ủy quyền cho ai");
    }
  }
  const authorization = await activeAuthorization(signerUserId, "SIGN_ON_BEHALF", onBehalfOfUserId);
  if (!authorization) {
    throw new ActionError(
      "FORBIDDEN",
      `Ký ${mode === "TUQ" ? "TUQ." : "TL."} cần giấy ủy quyền còn hiệu lực. Liên hệ quản trị viên để ghi nhận văn bản ủy quyền`,
    );
  }
  return {
    onBehalfOfUserId: authorization.grantorId,
    authorizationId: authorization.id,
    note: `Theo văn bản ủy quyền số ${authorization.documentNumber}`,
  };
}

async function resolveOrganizationActor(actorUserId: string | undefined) {
  const actorId = actorUserId ?? (await getSession().catch(() => null))?.user.id;
  if (!actorId) throw new ActionError("NOT_AUTHORIZED", "Cần xác định người thực hiện ký số tổ chức");
  const representative = await currentLegalRepresentative();
  if (!representative) {
    throw new ActionError("PRECONDITION_FAILED", "Chưa khai báo người đại diện theo pháp luật của tổ chức");
  }
  if (representative.userId === actorId) {
    return { actorId, representative, authorizationId: null, onBehalfOfUserId: null };
  }
  const authorization = await activeAuthorization(actorId, "ORGANIZATION_SEAL", representative.userId);
  if (!authorization) {
    throw new ActionError(
      "FORBIDDEN",
      "Chỉ người đại diện theo pháp luật hoặc người được ủy quyền bằng văn bản còn hiệu lực mới được ký số tổ chức",
    );
  }
  return { actorId, representative, authorizationId: authorization.id, onBehalfOfUserId: representative.userId };
}

function inTx<T>(outer: SignTx | undefined, run: (tx: SignTx) => Promise<T>) {
  return outer ? run(outer) : db.transaction(run);
}

export async function signPdfAsPerson(input: PersonSignInput): Promise<SignResult> {
  assertSignedAt(input.appearance.signedAt);
  assertConsent(input.pdf, input.consent);
  const certificate = await activeCertificate("PERSON", input.signerUserId);
  assertUsable(certificate, "Bạn chưa kích hoạt chữ ký số. Vào Hồ sơ → Chữ ký số để đặt mã PIN");
  const actor = await userActor(input.signerUserId);
  const delegation = await resolvePersonalMode(input.signerUserId, input.appearance.mode, input.onBehalfOfUserId);
  const key = await unlockPersonalKey(certificate, input.pin, actor);
  const imagePng = input.appearance.imagePng ?? (await storedImage(input.signerUserId));
  const provider = new InternalCaProvider(key, [pemToDer(certificate.certificatePem), await rootCaDer()]);
  const pdf = await signPdfBytes(input.pdf, provider, {
    slot: input.slot,
    reason: input.reason,
    signerName: input.appearance.signerName,
    signedAt: input.appearance.signedAt,
    appearance: { kind: "PERSON", appearance: { ...input.appearance, imagePng }, note: delegation.note },
  });
  const sha256 = sha256Hex(pdf);
  const recordId = await inTx(input.tx, async (tx) => {
    const [record] = await tx
      .insert(signatureRecords)
      .values({
        certificateId: certificate.id,
        signerUserId: input.signerUserId,
        kind: "PERSON",
        mode: input.appearance.mode,
        onBehalfOfUserId: delegation.onBehalfOfUserId,
        authorizationId: delegation.authorizationId,
        fieldName: input.slot.name,
        reason: input.reason.slice(0, 300),
        sha256Before: sha256Hex(input.pdf),
        sha256After: sha256,
        consentStatement: input.consent?.statement ?? null,
        signedAt: input.appearance.signedAt,
        ...(await requestMeta()),
      })
      .returning({ id: signatureRecords.id });
    await recordAudit(tx, actor, {
      action: "PDF_SIGNED",
      targetType: "signing_certificate",
      targetId: certificate.id,
      summary: `Ký số ô "${input.slot.name}" (${input.reason})`,
      changes: { field: input.slot.name, reason: input.reason, mode: input.appearance.mode, sha256, recordId: record.id },
    });
    return record.id;
  });
  return { pdf, certificateId: certificate.id, sha256, recordId };
}

export async function signPdfAsOrganization(input: OrganizationSignInput): Promise<SignResult> {
  assertConsent(input.pdf, input.consent);
  const { actorId, representative, authorizationId, onBehalfOfUserId } = await resolveOrganizationActor(input.actorUserId);
  const certificate = await activeCertificate("ORGANIZATION");
  assertUsable(certificate, "Chưa có chứng thư số tổ chức. Quản trị viên cần cấp tại trang Chữ ký số");
  const key = decryptPrivateKey(certificate.encryptedPrivateKey, signingSecret(), certificate.serialNumber);
  const sealPng = input.sealPng ?? (await storedImage(null));
  const signedAt = new Date();
  const provider = new InternalCaProvider(key, [pemToDer(certificate.certificatePem), await rootCaDer()]);
  const pdf = await signPdfBytes(input.pdf, provider, {
    slot: input.slot,
    reason: `${input.reason}. Đại diện theo pháp luật: ${representative.name} - ${representative.title}`,
    signerName: ORGANIZATION_NAME,
    signedAt,
    appearance: { kind: "ORGANIZATION", organizationName: ORGANIZATION_NAME, signedAt, sealPng },
  });
  const sha256 = sha256Hex(pdf);
  const actor = await userActor(actorId);
  const recordId = await inTx(input.tx, async (tx) => {
    const [record] = await tx
      .insert(signatureRecords)
      .values({
        certificateId: certificate.id,
        signerUserId: actorId,
        kind: "ORGANIZATION",
        mode: authorizationId ? "TUQ" : "DIRECT",
        onBehalfOfUserId,
        authorizationId,
        fieldName: input.slot.name,
        reason: input.reason.slice(0, 300),
        sha256Before: sha256Hex(input.pdf),
        sha256After: sha256,
        consentStatement: input.consent?.statement ?? null,
        signedAt,
        ...(await requestMeta()),
      })
      .returning({ id: signatureRecords.id });
    await recordAudit(tx, actor, {
      action: "PDF_SIGNED",
      targetType: "signing_certificate",
      targetId: certificate.id,
      summary: `Ký số tổ chức ô "${input.slot.name}" (${input.reason})`,
      changes: { field: input.slot.name, reason: input.reason, sha256, recordId: record.id, authorizationId },
    });
    return record.id;
  });
  return { pdf, certificateId: certificate.id, sha256, recordId };
}

const signer = alias(user, "signer");
const principal = alias(user, "principal");

async function recordInfo(sha256After: string): Promise<SignatureRecordInfo | null> {
  const [row] = await db
    .select({
      kind: signatureRecords.kind,
      signerName: signer.name,
      mode: signatureRecords.mode,
      onBehalfOfName: principal.name,
      authorizationNumber: signingAuthorizations.documentNumber,
      consentStatement: signatureRecords.consentStatement,
      ipAddress: signatureRecords.ipAddress,
      signedAt: signatureRecords.signedAt,
    })
    .from(signatureRecords)
    .leftJoin(signer, eq(signer.id, signatureRecords.signerUserId))
    .leftJoin(principal, eq(principal.id, signatureRecords.onBehalfOfUserId))
    .leftJoin(signingAuthorizations, eq(signingAuthorizations.id, signatureRecords.authorizationId))
    .where(eq(signatureRecords.sha256After, sha256After));
  if (!row) return null;
  const [representative] =
    row.kind === "ORGANIZATION"
      ? await db
          .select({ name: user.name, title: legalRepresentatives.title })
          .from(legalRepresentatives)
          .innerJoin(user, eq(user.id, legalRepresentatives.userId))
          .where(
            and(
              lte(legalRepresentatives.validFrom, row.signedAt),
              or(isNull(legalRepresentatives.validTo), gt(legalRepresentatives.validTo, row.signedAt)),
            ),
          )
      : [];
  return {
    signerName: row.signerName,
    mode: row.mode,
    onBehalfOfName: row.onBehalfOfName,
    authorizationNumber: row.authorizationNumber,
    consentStatement: row.consentStatement,
    ipAddress: row.ipAddress,
    signedAt: row.signedAt,
    legalRepresentative: representative ? `${representative.name} - ${representative.title}` : null };
}

export async function verifyPdf(pdf: Uint8Array): Promise<VerifyResult> {
  const result = await verifySignedPdf(pdf, await rootCaDer(), async (serialNumber) => {
    const [row] = await db
      .select({ status: signingCertificates.status, revokedAt: signingCertificates.revokedAt })
      .from(signingCertificates)
      .where(eq(signingCertificates.serialNumber, serialNumber));
    return row && { revokedAt: row.status === "REVOKED" ? row.revokedAt : null };
  });
  for (const signature of result.signatures) {
    if (signature.revisionSha256) signature.record = await recordInfo(signature.revisionSha256);
  }
  return result;
}

export async function saveSignerProfile(actor: AuditActor, userId: string, title: string, isDeputy: boolean) {
  await db.transaction(async (tx) => {
    await tx
      .insert(signerProfiles)
      .values({ userId, title, isDeputy })
      .onConflictDoUpdate({ target: signerProfiles.userId, set: { title, isDeputy } });
    await recordAudit(tx, actor, {
      action: "SIGNER_PROFILE_UPDATED",
      targetType: "user",
      targetId: userId,
      summary: `Chức danh ký: ${title}${isDeputy ? " (cấp phó, được ký KT.)" : ""}`,
    });
  });
}

export async function createAuthorization(
  actor: AuditActor,
  input: {
    grantorId: string;
    granteeId: string;
    scope: "ORGANIZATION_SEAL" | "SIGN_ON_BEHALF";
    validFrom: Date;
    validTo: Date;
    documentNumber: string;
    file?: File;
  },
) {
  if (input.grantorId === input.granteeId) throw new ActionError("UNPROCESSABLE_CONTENT", "Người ủy quyền và người được ủy quyền phải khác nhau");
  if (input.validTo <= input.validFrom) throw new ActionError("UNPROCESSABLE_CONTENT", "Ngày hết hạn phải sau ngày hiệu lực");
  if (input.scope === "ORGANIZATION_SEAL") {
    const representative = await currentLegalRepresentative();
    if (representative?.userId !== input.grantorId) {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Chỉ người đại diện theo pháp luật mới ủy quyền đóng dấu số của tổ chức");
    }
  }
  let documentStorageKey: string | null = null;
  if (input.file && input.file.size > 0) {
    if (input.file.size > 10 * 1024 * 1024) throw new ActionError("PAYLOAD_TOO_LARGE", "Tệp văn bản ủy quyền tối đa 10 MB");
    const bytes = new Uint8Array(await input.file.arrayBuffer());
    if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Văn bản ủy quyền phải là tệp PDF (bản scan hoặc bản ký số)");
    }
    documentStorageKey = await saveFile(bytes);
  }
  try {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(signingAuthorizations)
        .values({
          grantorId: input.grantorId,
          granteeId: input.granteeId,
          scope: input.scope,
          validFrom: input.validFrom,
          validTo: input.validTo,
          documentNumber: input.documentNumber,
          documentStorageKey,
          documentFileName: input.file?.name.slice(0, 255) ?? null,
          createdById: actor.id,
        })
        .returning({ id: signingAuthorizations.id });
      await recordAudit(tx, actor, {
        action: "SIGNING_AUTHORIZATION_CREATED",
        targetType: "user",
        targetId: input.granteeId,
        summary: `Ghi nhận văn bản ủy quyền số ${input.documentNumber} (${input.scope})`,
        changes: { authorizationId: row.id, ...input, file: undefined },
      });
    });
  } catch (error) {
    if (documentStorageKey) await deleteStoredFile(documentStorageKey);
    throw error;
  }
}

export async function revokeAuthorization(actor: AuditActor, authorizationId: string, reason: string) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(signingAuthorizations)
      .set({ status: "REVOKED", revokedAt: new Date(), revokedReason: reason.slice(0, 300) })
      .where(and(eq(signingAuthorizations.id, authorizationId), eq(signingAuthorizations.status, "ACTIVE")))
      .returning({ number: signingAuthorizations.documentNumber, granteeId: signingAuthorizations.granteeId });
    if (!row) throw new ActionError("NOT_FOUND", "Ủy quyền không tồn tại hoặc đã thu hồi");
    await recordAudit(tx, actor, {
      action: "SIGNING_AUTHORIZATION_REVOKED",
      targetType: "user",
      targetId: row.granteeId,
      summary: `Thu hồi ủy quyền số ${row.number}: ${reason}`,
    });
  });
}
