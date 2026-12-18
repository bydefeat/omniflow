import { createHash } from "node:crypto";

import { PDFDocument } from "@cantoo/pdf-lib";
import { and, asc, eq, inArray, min, sql } from "drizzle-orm";

import { onEnvelopeCancelled, onEnvelopeCompleted } from "@/modules/assets/assets.hooks";
import { onRecordsEnvelopeCancelled, onRecordsEnvelopeCompleted } from "@/modules/records/records.hooks";
import type { AuditActor } from "@/modules/audit/audit.service";
import { notifyUsers as notifyAndMail } from "@/modules/notifications/notifications.service";
import type { SignMode } from "@/modules/signatures/signatures.contract";
import { signatureRecords, signingAuthorizations, signingCertificates } from "@/modules/signatures/signatures.schema";
import {
  activeAuthorization,
  currentLegalRepresentative,
  signPdfAsOrganization,
  signPdfAsPerson,
} from "@/modules/signatures/signatures.service";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { ConversionError, convertToPdf } from "@/shared/libs/convert.lib";
import { db } from "@/shared/libs/db.lib";
import { clientIp } from "@/shared/libs/request-ip.lib";
import { deleteStoredFile, readStoredFile, saveFile } from "@/shared/libs/storage.lib";

import { CONSENT_STATEMENT, EVENT_LABELS, MIN_SLOT_SIZE, SIGNING_UPLOAD_MAX_BYTES } from "./signing.constant";
import { renderAuditReport } from "./signing.report";
import { signingEnvelopeEvents, signingEnvelopes, signingEnvelopeSigners, signingEnvelopeVersions } from "./signing.schema";
import type { EnvelopeSignerValues } from "./signing.validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Tx | typeof db;

const sha256Hex = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const href = (envelopeId: string) => `/workspace/signing/${envelopeId}`;

async function preparePdf(file: File) {
  if (file.size === 0) throw new ActionError("UNPROCESSABLE_CONTENT", "Tệp rỗng");
  if (file.size > SIGNING_UPLOAD_MAX_BYTES) throw new ActionError("PAYLOAD_TOO_LARGE", "Tệp tối đa 10 MB");
  const source = new Uint8Array(await file.arrayBuffer());
  let pdf: Uint8Array;
  try {
    pdf = await convertToPdf(source, file.name);
    await PDFDocument.load(pdf, { updateMetadata: false });
  } catch (error) {
    if (error instanceof ConversionError) throw new ActionError("UNPROCESSABLE_CONTENT", error.message);
    throw new ActionError("UNPROCESSABLE_CONTENT", "Không đọc được tệp PDF (tệp hỏng hoặc có mật khẩu)");
  }
  const [sourceStorageKey, storageKey] = await Promise.all([saveFile(source), saveFile(pdf)]);
  return {
    storageKey,
    sha256: sha256Hex(pdf),
    sizeBytes: pdf.length,
    sourceFileName: file.name.slice(0, 255),
    sourceStorageKey,
    sourceSha256: sha256Hex(source),
  };
}

async function notifyUsers(executor: Executor, userIds: string[], type: "SIGNING_NEEDED" | "SIGNING_REFUSED" | "SIGNING_COMPLETED", title: string, envelopeId: string) {
  await notifyAndMail(executor, userIds, { type, title, href: href(envelopeId) });
}

async function logEvent(
  executor: Executor,
  envelopeId: string,
  actorId: string,
  action: keyof typeof EVENT_LABELS,
  extra: { note?: string; version?: number; sha256?: string } = {},
) {
  await executor.insert(signingEnvelopeEvents).values({ envelopeId, actorId, action, ipAddress: await clientIp(), ...extra });
}

async function assertSealSigner(userId: string) {
  const representative = await currentLegalRepresentative();
  if (!representative) throw new ActionError("PRECONDITION_FAILED", "Chưa khai báo người đại diện theo pháp luật");
  if (representative.userId !== userId && !(await activeAuthorization(userId, "ORGANIZATION_SEAL", representative.userId))) {
    throw new ActionError(
      "UNPROCESSABLE_CONTENT",
      "Người đóng dấu số phải là người đại diện theo pháp luật hoặc người được ủy quyền bằng văn bản còn hiệu lực",
    );
  }
  return representative;
}

async function activateNextStep(tx: Tx, envelopeId: string, title: string) {
  const [{ next }] = await tx
    .select({ next: min(signingEnvelopeSigners.stepOrder) })
    .from(signingEnvelopeSigners)
    .where(and(eq(signingEnvelopeSigners.envelopeId, envelopeId), eq(signingEnvelopeSigners.status, "WAITING")));
  if (next == null) return false;
  const activated = await tx
    .update(signingEnvelopeSigners)
    .set({ status: "PENDING" })
    .where(
      and(
        eq(signingEnvelopeSigners.envelopeId, envelopeId),
        eq(signingEnvelopeSigners.stepOrder, next),
        eq(signingEnvelopeSigners.status, "WAITING"),
      ),
    )
    .returning({ userId: signingEnvelopeSigners.userId });
  await notifyUsers(tx, activated.map((a) => a.userId), "SIGNING_NEEDED", `Chờ bạn ký số: ${title}`, envelopeId);
  return true;
}

export async function createEnvelope(
  actor: AuditActor,
  input: { title: string; note?: string; file: File; signers: EnvelopeSignerValues[]; sealSignerId?: string },
) {
  const ids = [...new Set([...input.signers.map((s) => s.userId), ...(input.sealSignerId ? [input.sealSignerId] : [])])];
  const found = await db.select({ id: user.id, banned: user.banned }).from(user).where(inArray(user.id, ids));
  if (found.length !== ids.length || found.some((u) => u.banned)) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Có người ký không tồn tại hoặc đang bị khóa");
  }
  if (new Set(input.signers.map((s) => s.userId)).size !== input.signers.length) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Mỗi người chỉ ký một lần trong một lượt trình ký");
  }
  const representative = input.sealSignerId ? await assertSealSigner(input.sealSignerId) : null;
  const version = await preparePdf(input.file);
  try {
    return await db.transaction(async (tx) => {
      const [envelope] = await tx
        .insert(signingEnvelopes)
        .values({ title: input.title, note: input.note || null, createdById: actor.id, sealRequired: Boolean(input.sealSignerId) })
        .returning({ id: signingEnvelopes.id });
      await tx.insert(signingEnvelopeVersions).values({ envelopeId: envelope.id, version: 1, createdById: actor.id, ...version });
      const lastStep = Math.max(...input.signers.map((s) => s.stepOrder));
      await tx.insert(signingEnvelopeSigners).values([
        ...input.signers.map((s) => ({ envelopeId: envelope.id, ...s })),
        ...(input.sealSignerId && representative
          ? [
              {
                envelopeId: envelope.id,
                userId: input.sealSignerId,
                stepOrder: lastStep + 1,
                kind: "ORGANIZATION" as const,
                mode: (representative.userId === input.sealSignerId ? "DIRECT" : "TUQ") as SignMode,
                title: "Đóng dấu số của tổ chức",
              },
            ]
          : []),
      ]);
      await logEvent(tx, envelope.id, actor.id, "CREATED", { version: 1, sha256: version.sha256, note: version.sourceFileName });
      await activateNextStep(tx, envelope.id, input.title);
      return { id: envelope.id };
    });
  } catch (error) {
    await Promise.all([deleteStoredFile(version.storageKey), deleteStoredFile(version.sourceStorageKey)]);
    throw error;
  }
}

async function lockEnvelope(tx: Tx, envelopeId: string) {
  const [envelope] = await tx.select().from(signingEnvelopes).where(eq(signingEnvelopes.id, envelopeId)).for("update");
  if (!envelope) throw new ActionError("NOT_FOUND", "Không tìm thấy hồ sơ trình ký");
  return envelope;
}

async function currentVersion(executor: Executor, envelopeId: string, version: number) {
  const [row] = await executor
    .select()
    .from(signingEnvelopeVersions)
    .where(and(eq(signingEnvelopeVersions.envelopeId, envelopeId), eq(signingEnvelopeVersions.version, version)));
  return row;
}

async function assertSlotInside(pdf: Uint8Array, page: number, rect: [number, number, number, number]) {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  if (page >= doc.getPageCount()) throw new ActionError("UNPROCESSABLE_CONTENT", "Trang được chọn không tồn tại");
  const { width, height } = doc.getPage(page).getSize();
  const [x, y, w, h] = rect;
  if (w < MIN_SLOT_SIZE.width || h < MIN_SLOT_SIZE.height || x < 0 || y < 0 || x + w > width + 0.5 || y + h > height + 0.5) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Ô chữ ký phải nằm trọn trong trang và đủ lớn");
  }
}

export async function signEnvelopeStep(
  actor: AuditActor,
  input: { envelopeId: string; page: number; rect: [number, number, number, number]; pin?: string; previewSha256: string },
) {
  let savedKey: string | undefined;
  try {
    return await db.transaction(async (tx) => {
      const envelope = await lockEnvelope(tx, input.envelopeId);
      if (envelope.status !== "IN_PROGRESS") throw new ActionError("CONFLICT", "Hồ sơ không còn ở trạng thái trình ký");
      const [step] = await tx
        .select()
        .from(signingEnvelopeSigners)
        .where(
          and(
            eq(signingEnvelopeSigners.envelopeId, envelope.id),
            eq(signingEnvelopeSigners.userId, actor.id),
            eq(signingEnvelopeSigners.status, "PENDING"),
          ),
        );
      if (!step) throw new ActionError("FORBIDDEN", "Chưa đến lượt bạn ký hoặc bạn đã ký");
      const version = await currentVersion(tx, envelope.id, envelope.currentVersion);
      if (version.sha256 !== input.previewSha256) {
        throw new ActionError("CONFLICT", "Tài liệu đã có phiên bản mới so với bản bạn đã xem. Vui lòng tải lại trang");
      }
      const pdf = new Uint8Array(await readStoredFile(version.storageKey));
      await assertSlotInside(pdf, input.page, input.rect);
      const slot = { name: `Sig_${step.id}`, page: input.page, rect: input.rect };
      const consent = { statement: CONSENT_STATEMENT, previewSha256: input.previewSha256 };
      const result =
        step.kind === "ORGANIZATION"
          ? await signPdfAsOrganization({ pdf, slot, reason: `Đóng dấu số: ${envelope.title}`.slice(0, 300), actorUserId: actor.id, consent })
          : await (async () => {
              if (!input.pin) throw new ActionError("INPUT_PARSE_ERROR", "Vui lòng nhập mã PIN ký số");
              return signPdfAsPerson({
                pdf,
                slot,
                signerUserId: actor.id,
                pin: input.pin,
                reason: `Ký: ${envelope.title}`.slice(0, 300),
                consent,
                appearance: { signerName: actor.name, title: step.title, mode: step.mode, signedAt: new Date() },
              });
            })();
      savedKey = await saveFile(result.pdf);
      const nextVersion = envelope.currentVersion + 1;
      await tx.insert(signingEnvelopeVersions).values({
        envelopeId: envelope.id,
        version: nextVersion,
        storageKey: savedKey,
        sha256: result.sha256,
        sizeBytes: result.pdf.length,
        recordId: result.recordId,
        createdById: actor.id,
      });
      await tx.update(signingEnvelopeSigners).set({ status: "SIGNED", actedAt: new Date() }).where(eq(signingEnvelopeSigners.id, step.id));
      await logEvent(tx, envelope.id, actor.id, "SIGNED", { version: nextVersion, sha256: result.sha256, note: step.title });
      const [{ pending }] = await tx
        .select({ pending: sql<number>`count(*)::int` })
        .from(signingEnvelopeSigners)
        .where(and(eq(signingEnvelopeSigners.envelopeId, envelope.id), eq(signingEnvelopeSigners.status, "PENDING")));
      const finished = pending === 0 && !(await activateNextStep(tx, envelope.id, envelope.title));
      await tx
        .update(signingEnvelopes)
        .set({ currentVersion: nextVersion, ...(finished ? { status: "COMPLETED" as const, completedAt: new Date() } : {}) })
        .where(eq(signingEnvelopes.id, envelope.id));
      if (finished) {
        await logEvent(tx, envelope.id, actor.id, "COMPLETED", { version: nextVersion, sha256: result.sha256 });
        await onEnvelopeCompleted(tx, envelope.id, actor.id);
        await onRecordsEnvelopeCompleted(tx, envelope.id);
        const auditKey = await saveFile(await buildAuditReport(tx, envelope.id));
        await tx.update(signingEnvelopes).set({ auditStorageKey: auditKey }).where(eq(signingEnvelopes.id, envelope.id));
        const signers = await tx
          .select({ userId: signingEnvelopeSigners.userId })
          .from(signingEnvelopeSigners)
          .where(eq(signingEnvelopeSigners.envelopeId, envelope.id));
        await notifyUsers(
          tx,
          [envelope.createdById, ...signers.map((s) => s.userId)].filter((id) => id !== actor.id),
          "SIGNING_COMPLETED",
          `Đã ký xong: ${envelope.title}`,
          envelope.id,
        );
      }
      return { version: nextVersion, sha256: result.sha256, completed: finished };
    });
  } catch (error) {
    if (savedKey) await deleteStoredFile(savedKey);
    throw error;
  }
}

export async function refuseEnvelopeStep(actor: AuditActor, envelopeId: string, reason: string) {
  await db.transaction(async (tx) => {
    const envelope = await lockEnvelope(tx, envelopeId);
    if (envelope.status !== "IN_PROGRESS") throw new ActionError("CONFLICT", "Hồ sơ không còn ở trạng thái trình ký");
    const [step] = await tx
      .update(signingEnvelopeSigners)
      .set({ status: "REFUSED", actedAt: new Date() })
      .where(
        and(
          eq(signingEnvelopeSigners.envelopeId, envelopeId),
          eq(signingEnvelopeSigners.userId, actor.id),
          eq(signingEnvelopeSigners.status, "PENDING"),
        ),
      )
      .returning({ id: signingEnvelopeSigners.id });
    if (!step) throw new ActionError("FORBIDDEN", "Chưa đến lượt bạn ký hoặc bạn đã xử lý");
    await tx.update(signingEnvelopes).set({ status: "REFUSED" }).where(eq(signingEnvelopes.id, envelopeId));
    await logEvent(tx, envelopeId, actor.id, "REFUSED", { note: reason, version: envelope.currentVersion });
    await notifyUsers(tx, [envelope.createdById], "SIGNING_REFUSED", `${actor.name} từ chối ký: ${envelope.title}`, envelopeId);
  });
}

export async function resubmitEnvelope(actor: AuditActor, envelopeId: string, file: File) {
  const version = await preparePdf(file);
  try {
    await db.transaction(async (tx) => {
      const envelope = await lockEnvelope(tx, envelopeId);
      if (envelope.createdById !== actor.id) throw new ActionError("FORBIDDEN", "Chỉ người trình mới được trình lại");
      if (envelope.status !== "REFUSED") throw new ActionError("CONFLICT", "Chỉ trình lại được hồ sơ bị từ chối");
      const nextVersion = envelope.currentVersion + 1;
      await tx.insert(signingEnvelopeVersions).values({ envelopeId, version: nextVersion, createdById: actor.id, ...version });
      await tx
        .update(signingEnvelopeSigners)
        .set({ status: "WAITING", actedAt: null })
        .where(eq(signingEnvelopeSigners.envelopeId, envelopeId));
      await tx.update(signingEnvelopes).set({ status: "IN_PROGRESS", currentVersion: nextVersion }).where(eq(signingEnvelopes.id, envelopeId));
      await logEvent(tx, envelopeId, actor.id, "RESUBMITTED", { version: nextVersion, sha256: version.sha256, note: version.sourceFileName });
      await activateNextStep(tx, envelopeId, envelope.title);
    });
  } catch (error) {
    await Promise.all([deleteStoredFile(version.storageKey), deleteStoredFile(version.sourceStorageKey)]);
    throw error;
  }
}

export async function cancelEnvelope(actor: AuditActor, envelopeId: string) {
  await db.transaction(async (tx) => {
    const envelope = await lockEnvelope(tx, envelopeId);
    if (envelope.createdById !== actor.id) throw new ActionError("FORBIDDEN", "Chỉ người trình mới được hủy");
    if (envelope.status === "COMPLETED" || envelope.status === "CANCELLED") {
      throw new ActionError("CONFLICT", "Hồ sơ đã hoàn tất hoặc đã hủy");
    }
    await tx.update(signingEnvelopes).set({ status: "CANCELLED" }).where(eq(signingEnvelopes.id, envelopeId));
    await tx
      .update(signingEnvelopeSigners)
      .set({ status: "WAITING" })
      .where(and(eq(signingEnvelopeSigners.envelopeId, envelopeId), eq(signingEnvelopeSigners.status, "PENDING")));
    await logEvent(tx, envelopeId, actor.id, "CANCELLED");
    await onEnvelopeCancelled(tx, envelopeId);
    await onRecordsEnvelopeCancelled(tx, envelopeId);
  });
}

async function buildAuditReport(tx: Tx, envelopeId: string) {
  const [envelope] = await tx
    .select({ id: signingEnvelopes.id, title: signingEnvelopes.title, createdBy: user.name, completedAt: signingEnvelopes.completedAt })
    .from(signingEnvelopes)
    .innerJoin(user, eq(user.id, signingEnvelopes.createdById))
    .where(eq(signingEnvelopes.id, envelopeId));
  const versions = await tx
    .select()
    .from(signingEnvelopeVersions)
    .where(eq(signingEnvelopeVersions.envelopeId, envelopeId))
    .orderBy(asc(signingEnvelopeVersions.version));
  const recordIds = versions.flatMap((v) => (v.recordId ? [v.recordId] : []));
  const records = recordIds.length
    ? await tx
        .select({
          id: signatureRecords.id,
          signerUserId: signatureRecords.signerUserId,
          signerName: user.name,
          kind: signatureRecords.kind,
          mode: signatureRecords.mode,
          serial: signingCertificates.serialNumber,
          authorizationNumber: signingAuthorizations.documentNumber,
          onBehalfOfUserId: signatureRecords.onBehalfOfUserId,
          sha256Before: signatureRecords.sha256Before,
          sha256After: signatureRecords.sha256After,
          ipAddress: signatureRecords.ipAddress,
          userAgent: signatureRecords.userAgent,
          consent: signatureRecords.consentStatement,
          signedAt: signatureRecords.signedAt,
        })
        .from(signatureRecords)
        .innerJoin(signingCertificates, eq(signingCertificates.id, signatureRecords.certificateId))
        .leftJoin(user, eq(user.id, signatureRecords.signerUserId))
        .leftJoin(signingAuthorizations, eq(signingAuthorizations.id, signatureRecords.authorizationId))
        .where(inArray(signatureRecords.id, recordIds))
        .orderBy(asc(signatureRecords.signedAt))
    : [];
  const principalIds = records.flatMap((r) => (r.onBehalfOfUserId ? [r.onBehalfOfUserId] : []));
  const principals = principalIds.length
    ? new Map((await tx.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, principalIds))).map((p) => [p.id, p.name]))
    : new Map<string, string>();
  const steps = await tx
    .select({ userId: signingEnvelopeSigners.userId, title: signingEnvelopeSigners.title })
    .from(signingEnvelopeSigners)
    .where(eq(signingEnvelopeSigners.envelopeId, envelopeId));
  const events = await tx
    .select({ at: signingEnvelopeEvents.createdAt, actor: user.name, action: signingEnvelopeEvents.action, note: signingEnvelopeEvents.note })
    .from(signingEnvelopeEvents)
    .innerJoin(user, eq(user.id, signingEnvelopeEvents.actorId))
    .where(eq(signingEnvelopeEvents.envelopeId, envelopeId))
    .orderBy(asc(signingEnvelopeEvents.createdAt));
  return renderAuditReport({
    envelopeId,
    title: envelope.title,
    createdBy: envelope.createdBy,
    completedAt: envelope.completedAt ?? new Date(),
    finalSha256: versions.at(-1)!.sha256,
    versions: versions.map((v) => ({
      version: v.version,
      sha256: v.sha256,
      sourceFileName: v.sourceFileName,
      sourceSha256: v.sourceSha256,
      createdAt: v.createdAt,
    })),
    signatures: records.map((r) => ({
      signerName: r.signerName ?? "",
      title: steps.find((step) => step.userId === r.signerUserId)?.title ?? "",
      kind: r.kind,
      mode: r.mode,
      certificateSerial: r.serial,
      authorizationNumber: r.authorizationNumber,
      onBehalfOf: r.onBehalfOfUserId ? (principals.get(r.onBehalfOfUserId) ?? null) : null,
      sha256Before: r.sha256Before,
      sha256After: r.sha256After,
      ipAddress: r.ipAddress,
      userAgent: r.userAgent,
      consent: r.consent,
      signedAt: r.signedAt,
    })),
    events: events.map((e) => ({ at: e.at, actor: e.actor, action: EVENT_LABELS[e.action], note: e.note })),
  });
}
