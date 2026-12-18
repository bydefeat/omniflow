"use server";

import { and, eq, inArray, or, sql } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { notifications } from "@/modules/notifications/notifications.schema";
import { requests } from "@/modules/requests/requests.schema";
import type { SignatureSlot } from "@/modules/signatures/signatures.contract";
import { signPdfAsOrganization, signPdfAsPerson } from "@/modules/signatures/signatures.service";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { ActionError, authedProcedure, roleProcedure } from "@/shared/libs/action.lib";
import { convertToPdf } from "@/shared/libs/convert.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { fillTextFields, formatPlaceDate, mm } from "@/shared/libs/pdf.lib";
import { hasRole } from "@/shared/libs/role.lib";
import { readStoredFile, saveFile } from "@/shared/libs/storage.lib";

import { CLERK_ROLE, DOCUMENT_KIND_META } from "./documents.constant";
import { type DocActor, isClerk } from "./documents.query";
import {
  documentConsultations,
  documentDistributions,
  documentRegisters,
  documentVersions,
  incomingAssignments,
  incomingDocuments,
  organizationSettings,
  outgoingDocuments,
} from "./documents.schema";
import {
  ensureRegister,
  formatSymbol,
  generateVerifyCode,
  getOrganization,
  recordEvent,
  renderVersion,
  sha256Hex,
  signerLines,
  storeVersion,
  takeNextNumber,
  type Tx,
  unitAbbreviation,
  vietnamYear,
} from "./documents.service";
import { DATE_FIELD, NUMBER_FIELD, ORGANIZATION_SLOT, SIGNER_SLOT } from "./documents.template";
import {
  answerInput,
  commentInput,
  completeInput,
  consultInput,
  directInput,
  documentIdInput,
  forwardInput,
  incomingInput,
  issueInput,
  outgoingDraftInput,
  reasonInput,
  registerInput,
  sendToLeaderInput,
  settingsInput,
  signInput,
  uploadDraftInput,
} from "./documents.validation";

type NotificationType = (typeof notifications.$inferInsert)["type"];
type Me = DocActor & { name: string; email: string };

const meOf = (ctx: { user: { id: string; role?: string | null; departmentId: string; name: string; email: string } }): Me => ctx.user;

const outgoingHref = (id: string) => `/workspace/documents/outgoing/${id}`;
const incomingHref = (id: string) => `/workspace/documents/incoming/${id}`;

async function notifyUsers(tx: Tx, userIds: (string | null | undefined)[], type: NotificationType, title: string, href: string, exceptId?: string) {
  const unique = [...new Set(userIds.filter((id): id is string => Boolean(id) && id !== exceptId))];
  if (unique.length === 0) return;
  await tx.insert(notifications).values(unique.map((userId) => ({ userId, type, title: title.slice(0, 200), href })));
}

async function clerkIds(tx: Tx) {
  const rows = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(sql`(',' || coalesce(${user.role}, '') || ',') like ${`%,${CLERK_ROLE},%`}`, sql`${user.banned} is not true`));
  return rows.map((r) => r.id);
}

async function expandTargets(tx: Tx, targets: { userId: string | null; departmentId: string | null }[]) {
  const departmentIds = targets.map((t) => t.departmentId).filter((v): v is string => Boolean(v));
  const members = departmentIds.length
    ? await tx
        .select({ id: user.id })
        .from(user)
        .where(and(inArray(user.departmentId, departmentIds), sql`${user.banned} is not true`))
    : [];
  return [...targets.map((t) => t.userId), ...members.map((m) => m.id)];
}

function parseTarget(value: string) {
  const id = value.slice(2);
  return value.startsWith("u:") ? { userId: id, departmentId: null } : { userId: null, departmentId: id };
}

async function lockOutgoing(tx: Tx, id: string) {
  const [doc] = await tx.select().from(outgoingDocuments).where(eq(outgoingDocuments.id, id)).for("update");
  if (!doc) throw new ActionError("NOT_FOUND", "Không tìm thấy văn bản");
  return doc;
}

function expectStatus(doc: { status: string }, ...statuses: string[]) {
  if (!statuses.includes(doc.status)) {
    throw new ActionError("CONFLICT", "Trạng thái văn bản đã thay đổi, vui lòng tải lại trang");
  }
}

async function activeUser(tx: Tx, id: string, label: string) {
  const [row] = await tx
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(and(eq(user.id, id), sql`${user.banned} is not true`));
  if (!row) throw new ActionError("NOT_FOUND", `${label} không tồn tại hoặc đã bị khóa`);
  return row;
}

async function currentVersion(tx: Tx, documentId: string) {
  const [row] = await tx
    .select()
    .from(documentVersions)
    .innerJoin(outgoingDocuments, eq(outgoingDocuments.id, documentVersions.documentId))
    .where(and(eq(documentVersions.documentId, documentId), eq(documentVersions.version, outgoingDocuments.currentVersion)));
  if (!row) throw new ActionError("PRECONDITION_FAILED", "Văn bản chưa có tệp PDF");
  return row.document_versions;
}

function defaultSlot(name: string, page: number): SignatureSlot {
  return { name, page, rect: name === ORGANIZATION_SLOT ? [mm(95), mm(40), mm(34), mm(34)] : [mm(120), mm(40), mm(60), mm(25)] };
}

function pickSlot(slots: SignatureSlot[], name: string, provided?: SignatureSlot) {
  if (provided) return { ...provided, name };
  return slots.find((s) => s.name === name) ?? null;
}

export const saveOutgoingDraft = authedProcedure
  .createServerAction()
  .input(outgoingDraftInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    const meta = DOCUMENT_KIND_META[input.kind];
    if (!meta.manual) throw new ActionError("UNPROCESSABLE_CONTENT", "Loại văn bản này chỉ được sinh từ đơn đã duyệt");
    return db.transaction(async (tx) => {
      await activeUser(tx, input.signerId, "Người ký");
      await activeUser(tx, input.reviewerId, "Lãnh đạo đơn vị");
      if (input.correctsId) {
        const [target] = await tx.select({ status: outgoingDocuments.status }).from(outgoingDocuments).where(eq(outgoingDocuments.id, input.correctsId));
        if (target?.status !== "ISSUED" && target?.status !== "RECALLED") throw new ActionError("UNPROCESSABLE_CONTENT", "Chỉ đính chính, thay thế văn bản đã ban hành hoặc đã thu hồi");
      }
      const values = {
        kind: input.kind,
        subject: input.subject,
        urgency: input.urgency,
        recipients: meta.hasRecipients ? input.recipients : [],
        content:
          input.kind === "QUYET_DINH"
            ? { authority: input.authority ?? "", bases: input.bases, articles: input.articles }
            : { bases: input.bases, paragraphs: input.paragraphs },
        receivers: input.receivers.filter((r) => !/^lưu\b/i.test(r)),
        copies: input.copies,
        reviewerId: input.reviewerId,
        signerId: input.signerId,
        signMode: input.signMode,
        authorityTitle: input.signMode === "DIRECT" ? null : (input.authorityTitle ?? null),
        signerTitle: input.signerTitle,
        repliesToId: input.repliesToId || null,
        correctsId: input.correctsId || null,
      };
      let id = input.id;
      if (id) {
        const doc = await lockOutgoing(tx, id);
        expectStatus(doc, "DRAFT");
        if (doc.drafterId !== me.id) throw new ActionError("FORBIDDEN", "Chỉ người soạn được sửa dự thảo");
        if (doc.requestId) throw new ActionError("FORBIDDEN", GENERATED_LOCKED);
        await tx.update(outgoingDocuments).set(values).where(eq(outgoingDocuments.id, id));
        await tx.delete(documentDistributions).where(eq(documentDistributions.documentId, id));
      } else {
        const [created] = await tx
          .insert(outgoingDocuments)
          .values({ ...values, verifyCode: generateVerifyCode(vietnamYear()), drafterId: me.id, departmentId: me.departmentId })
          .returning({ id: outgoingDocuments.id });
        id = created.id;
      }
      if (input.distribution.length) {
        await tx.insert(documentDistributions).values(input.distribution.map((t) => ({ documentId: id, ...parseTarget(t) })));
      }
      const [doc] = await tx.select().from(outgoingDocuments).where(eq(outgoingDocuments.id, id));
      if (doc.uploaded) {
        await recordEvent(tx, { outgoingId: id, actorId: me.id, action: "EDITED", comment: "Sửa thông tin văn bản" });
      } else {
        const version = await renderVersion(tx, id, { label: input.id ? "Sửa dự thảo" : "Dự thảo đầu tiên", actorId: me.id, draft: true });
        await recordEvent(tx, { outgoingId: id, actorId: me.id, action: input.id ? "EDITED" : "CREATED", version: version.version });
      }
      return { id };
    });
  });

const GENERATED_LOCKED =
  "Văn bản sinh tự động từ đơn đã duyệt: nội dung và số tiền lấy đúng theo đơn, không sửa hay trả lại được. Nếu thông tin sai, đừng ký và báo quản trị viên xử lý.";

export const uploadOutgoingFile = authedProcedure
  .createServerAction()
  .input(uploadDraftInput, { type: "formData" })
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    const original = new Uint8Array(await input.file.arrayBuffer());
    let pdf: Uint8Array;
    try {
      pdf = await convertToPdf(original, input.file.name);
    } catch (error) {
      throw new ActionError("UNPROCESSABLE_CONTENT", error instanceof Error ? error.message : "Không chuyển được tệp sang PDF");
    }
    if (Buffer.from(pdf.subarray(0, 5)).toString("latin1") !== "%PDF-") {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Tệp sau khi chuyển đổi không phải PDF hợp lệ");
    }
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "DRAFT");
      if (doc.drafterId !== me.id) throw new ActionError("FORBIDDEN", "Chỉ người soạn được tải lên tệp dự thảo");
      if (doc.requestId) throw new ActionError("FORBIDDEN", GENERATED_LOCKED);
      const sourceKey = await saveFile(original);
      await tx.update(outgoingDocuments).set({ uploaded: true }).where(eq(outgoingDocuments.id, doc.id));
      const version = await storeVersion(tx, {
        documentId: doc.id,
        bytes: pdf,
        label: `Tệp tải lên: ${input.file.name}`.slice(0, 200),
        actorId: me.id,
        slots: [],
        source: {
          fileName: input.file.name.slice(0, 255),
          storageKey: sourceKey,
          mimeType: (input.file.type || "application/octet-stream").slice(0, 100),
          sha256: sha256Hex(original),
        },
      });
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "EDITED", comment: `Tải lên tệp ${input.file.name}`, version: version.version });
    });
  });

export const submitOutgoing = authedProcedure
  .createServerAction()
  .input(documentIdInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "DRAFT");
      if (doc.drafterId !== me.id) throw new ActionError("FORBIDDEN", "Chỉ người soạn được trình dự thảo");
      if (!doc.reviewerId) throw new ActionError("PRECONDITION_FAILED", "Chưa chọn lãnh đạo đơn vị ký nháy");
      if (doc.currentVersion === 0) throw new ActionError("PRECONDITION_FAILED", "Dự thảo chưa có tệp");
      await tx.update(outgoingDocuments).set({ status: "REVIEWING" }).where(eq(outgoingDocuments.id, doc.id));
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "SUBMITTED", version: doc.currentVersion });
      await notifyUsers(tx, [doc.reviewerId], "APPROVAL_NEEDED", `Dự thảo chờ ký nháy: ${doc.subject}`, outgoingHref(doc.id));
    });
  });

export const initialContent = authedProcedure
  .createServerAction()
  .input(documentIdInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "REVIEWING");
      if (doc.reviewerId !== me.id) throw new ActionError("FORBIDDEN", "Bạn không phải lãnh đạo đơn vị được trình");
      await tx
        .update(outgoingDocuments)
        .set({ status: "FORMAT_CHECK", contentInitialedById: me.id, contentInitialedAt: new Date() })
        .where(eq(outgoingDocuments.id, doc.id));
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "CONTENT_INITIALED", version: doc.currentVersion });
      await notifyUsers(tx, await clerkIds(tx), "APPROVAL_NEEDED", `Kiểm tra thể thức: ${doc.subject}`, outgoingHref(doc.id), me.id);
    });
  });

export const initialFormat = authedProcedure
  .createServerAction()
  .input(documentIdInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    if (!hasRole(me.role, CLERK_ROLE)) throw new ActionError("FORBIDDEN", "Chỉ văn thư kiểm tra thể thức");
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "FORMAT_CHECK");
      await tx
        .update(outgoingDocuments)
        .set({ status: "SIGNING", formatInitialedById: me.id, formatInitialedAt: new Date() })
        .where(eq(outgoingDocuments.id, doc.id));
      const version = doc.uploaded
        ? { version: doc.currentVersion }
        : await renderVersion(tx, doc.id, { label: "Bản trình ký", actorId: me.id, draft: false });
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "FORMAT_INITIALED", version: version.version });
      await notifyUsers(tx, [doc.signerId], "APPROVAL_NEEDED", `Văn bản chờ ký ban hành: ${doc.subject}`, outgoingHref(doc.id));
    });
  });

export const returnOutgoing = authedProcedure
  .createServerAction()
  .input(reasonInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "REVIEWING", "FORMAT_CHECK", "SIGNING");
      if (doc.requestId) throw new ActionError("UNPROCESSABLE_CONTENT", GENERATED_LOCKED);
      const allowed =
        (doc.status === "REVIEWING" && doc.reviewerId === me.id) ||
        (doc.status === "FORMAT_CHECK" && hasRole(me.role, CLERK_ROLE)) ||
        (doc.status === "SIGNING" && doc.signerId === me.id);
      if (!allowed) throw new ActionError("FORBIDDEN", "Bạn không được trả lại văn bản ở bước này");
      await tx
        .update(outgoingDocuments)
        .set({ status: "DRAFT", contentInitialedById: null, contentInitialedAt: null, formatInitialedById: null, formatInitialedAt: null })
        .where(eq(outgoingDocuments.id, doc.id));
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "RETURNED", comment: input.reason, version: doc.currentVersion });
      await notifyUsers(tx, [doc.drafterId], "REQUEST_RETURNED", `Dự thảo bị trả lại: ${doc.subject}`, outgoingHref(doc.id), me.id);
    });
  });

export const signOutgoing = authedProcedure
  .createServerAction()
  .input(signInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "SIGNING");
      if (doc.signerId !== me.id) throw new ActionError("FORBIDDEN", "Bạn không phải người ký văn bản này");
      const version = await currentVersion(tx, doc.id);
      if (version.sha256 !== input.sha256) {
        throw new ActionError("CONFLICT", "Tệp trình ký đã thay đổi, vui lòng xem lại bản mới trước khi ký");
      }
      const pdf = new Uint8Array(await readStoredFile(version.storageKey));
      const slot = pickSlot(version.slots, SIGNER_SLOT, input.slot) ?? defaultSlot(SIGNER_SLOT, 0);
      const signedAt = new Date();
      const result = await signPdfAsPerson({
        pdf,
        slot,
        signerUserId: me.id,
        pin: input.pin,
        onBehalfOfUserId: doc.principalId ?? undefined,
        tx,
        appearance: { signerName: me.name, title: signerLines(doc.signMode, doc.authorityTitle, doc.signerTitle).join(" "), mode: doc.signMode, signedAt },
        reason: `Ký ban hành ${DOCUMENT_KIND_META[doc.kind].label.toLowerCase()}: ${doc.subject}`.slice(0, 200),
      });
      const stored = await storeVersion(tx, {
        documentId: doc.id,
        bytes: result.pdf,
        label: `Ký số: ${me.name}`,
        actorId: me.id,
        slots: version.slots.length ? version.slots : [slot],
        signed: true,
        certificateId: result.certificateId,
      });
      await tx.update(outgoingDocuments).set({ status: "SIGNED", signedAt }).where(eq(outgoingDocuments.id, doc.id));
      await recordEvent(tx, {
        outgoingId: doc.id,
        actorId: me.id,
        action: "SIGNED",
        comment: `Đã xác nhận chịu trách nhiệm; ký bản SHA-256 ${input.sha256}`,
        version: stored.version,
      });
      await notifyUsers(tx, await clerkIds(tx), "APPROVAL_NEEDED", `Văn bản đã ký, chờ cấp số: ${doc.subject}`, outgoingHref(doc.id), me.id);
    });
  });

export const issueOutgoing = authedProcedure
  .createServerAction()
  .input(issueInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    if (!hasRole(me.role, CLERK_ROLE)) throw new ActionError("FORBIDDEN", "Chỉ văn thư được cấp số, phát hành");
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "SIGNED");
      const version = await currentVersion(tx, doc.id);
      if (version.sha256 !== input.sha256) throw new ActionError("CONFLICT", "Tệp đã thay đổi, vui lòng xem lại trước khi phát hành");
      const [register] = await tx.select().from(documentRegisters).where(eq(documentRegisters.id, input.registerId));
      if (!register || register.direction !== "OUT" || register.year !== vietnamYear()) {
        throw new ActionError("UNPROCESSABLE_CONTENT", "Phải chọn sổ văn bản đi của năm hiện tại");
      }
      const org = await getOrganization(tx);
      const [dept] = await tx.select({ code: departments.code }).from(departments).where(eq(departments.id, doc.departmentId));
      const { number } = await takeNextNumber(tx, register.id);
      const symbol = formatSymbol(number, doc.kind, org.abbreviation, unitAbbreviation(dept.code));
      const issuedAt = new Date();
      let pdf = new Uint8Array(await readStoredFile(version.storageKey));
      if (!doc.uploaded) {
        pdf = await fillTextFields(
          pdf,
          { [NUMBER_FIELD]: `Số: ${symbol}`, [DATE_FIELD]: formatPlaceDate(org.place, issuedAt) },
          { [DATE_FIELD]: "italic" },
        );
      }
      const slot = pickSlot(version.slots, ORGANIZATION_SLOT, input.slot) ?? defaultSlot(ORGANIZATION_SLOT, 0);
      const result = await signPdfAsOrganization({
        pdf,
        slot,
        reason: `Cấp số ${symbol}, phát hành ngày ${formatPlaceDate(org.place, issuedAt).split(", ")[1]}`,
        actorUserId: me.id,
        tx,
      });
      const stored = await storeVersion(tx, {
        documentId: doc.id,
        bytes: result.pdf,
        label: `Cấp số ${symbol} và ký số cơ quan`,
        actorId: me.id,
        slots: version.slots.length ? version.slots : [slot],
        signed: true,
        certificateId: result.certificateId,
      });
      await tx
        .update(outgoingDocuments)
        .set({ status: "ISSUED", registerId: register.id, number, symbol, issuedAt, issuedById: me.id })
        .where(eq(outgoingDocuments.id, doc.id))
        .catch((error) => {
          if (pgErrorCode(error) === PG_ERRORS.UNIQUE) throw new ActionError("CONFLICT", "Số văn bản bị trùng, vui lòng thử lại");
          throw error;
        });
      if (doc.requestId) {
        await tx
          .update(requests)
          .set({ status: "COMPLETED" })
          .where(and(eq(requests.id, doc.requestId), eq(requests.status, "APPROVED")));
      }

      const targets = await tx.select().from(documentDistributions).where(eq(documentDistributions.documentId, doc.id));
      if (targets.length > 0) {
        const inRegister = await ensureRegister(tx, register.year, "IN");
        const arrival = await takeNextNumber(tx, inRegister.id);
        const [incoming] = await tx
          .insert(incomingDocuments)
          .values({
            registerId: inRegister.id,
            arrivalNumber: arrival.number,
            status: "PROCESSING",
            senderName: org.name,
            originalSymbol: symbol,
            originalDate: issuedAt.toISOString().slice(0, 10),
            kindName: DOCUMENT_KIND_META[doc.kind].label,
            subject: doc.subject,
            urgency: doc.urgency,
            fileName: `${symbol.replace(/\//g, "-")}.pdf`,
            storageKey: stored.storageKey,
            mimeType: "application/pdf",
            sizeBytes: result.pdf.length,
            sha256: stored.sha256,
            sourceOutgoingId: doc.id,
            receivedById: me.id,
          })
          .returning({ id: incomingDocuments.id });
        await tx
          .insert(incomingAssignments)
          .values(targets.map((t) => ({ incomingId: incoming.id, role: "INFORM" as const, userId: t.userId, departmentId: t.departmentId, assignedById: me.id })));
        await recordEvent(tx, { incomingId: incoming.id, actorId: me.id, action: "RECEIVED", comment: `Phát hành nội bộ từ văn bản ${symbol}` });
        await notifyUsers(tx, await expandTargets(tx, targets), "REQUEST_APPROVED", `Văn bản mới ${symbol}: ${doc.subject}`, incomingHref(incoming.id), me.id);
      }
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "ISSUED", comment: `Số ${symbol} – ${register.name} ${register.year}`, version: stored.version });
      await notifyUsers(tx, [doc.drafterId, doc.signerId], "REQUEST_APPROVED", `Đã ban hành ${symbol}: ${doc.subject}`, outgoingHref(doc.id), me.id);
    });
  });

export const recallOutgoing = authedProcedure
  .createServerAction()
  .input(reasonInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    if (!isClerk(me.role)) throw new ActionError("FORBIDDEN", "Chỉ văn thư được thu hồi văn bản");
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "ISSUED");
      await tx
        .update(outgoingDocuments)
        .set({ status: "RECALLED", recalledAt: new Date(), recalledById: me.id, recallReason: input.reason })
        .where(eq(outgoingDocuments.id, doc.id));
      const cancelled = await tx
        .update(incomingDocuments)
        .set({ status: "RECALLED", completedAt: null })
        .where(and(eq(incomingDocuments.sourceOutgoingId, doc.id), sql`${incomingDocuments.status} <> 'RECALLED'`))
        .returning({ id: incomingDocuments.id });
      for (const row of cancelled) {
        await recordEvent(tx, { incomingId: row.id, actorId: me.id, action: "CANCELLED", comment: input.reason });
      }
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "RECALLED", comment: input.reason });
      const targets = await tx.select().from(documentDistributions).where(eq(documentDistributions.documentId, doc.id));
      await notifyUsers(
        tx,
        [doc.drafterId, doc.signerId, ...(await expandTargets(tx, targets))],
        "REQUEST_CANCELLED",
        `Thu hồi văn bản ${doc.symbol}: ${input.reason}`,
        outgoingHref(doc.id),
        me.id,
      );
    });
  });

export const consultOutgoing = authedProcedure
  .createServerAction()
  .input(consultInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockOutgoing(tx, input.id);
      expectStatus(doc, "DRAFT", "REVIEWING", "FORMAT_CHECK");
      if (![doc.drafterId, doc.reviewerId].includes(me.id) && !hasRole(me.role, CLERK_ROLE)) {
        throw new ActionError("FORBIDDEN", "Chỉ người soạn, lãnh đạo đơn vị hoặc văn thư được xin ý kiến");
      }
      const ids = [...new Set(input.consulteeIds)].filter((id) => id !== me.id);
      for (const id of ids) await activeUser(tx, id, "Người được xin ý kiến");
      if (ids.length === 0) throw new ActionError("UNPROCESSABLE_CONTENT", "Chọn ít nhất một người khác");
      await tx.insert(documentConsultations).values(ids.map((consulteeId) => ({ documentId: doc.id, askedById: me.id, consulteeId, question: input.question })));
      await recordEvent(tx, { outgoingId: doc.id, actorId: me.id, action: "CONSULT_REQUESTED", comment: input.question, version: doc.currentVersion });
      await notifyUsers(tx, ids, "APPROVAL_NEEDED", `Xin ý kiến dự thảo: ${doc.subject}`, outgoingHref(doc.id));
    });
  });

export const answerConsultation = authedProcedure
  .createServerAction()
  .input(answerInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(documentConsultations)
        .set({ answer: input.answer, answeredAt: new Date() })
        .where(and(eq(documentConsultations.id, input.consultationId), eq(documentConsultations.consulteeId, me.id), sql`${documentConsultations.answeredAt} is null`))
        .returning({ documentId: documentConsultations.documentId, askedById: documentConsultations.askedById });
      if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy yêu cầu xin ý kiến đang chờ bạn");
      await recordEvent(tx, { outgoingId: row.documentId, actorId: me.id, action: "CONSULT_ANSWERED", comment: input.answer });
      await notifyUsers(tx, [row.askedById], "APPROVAL_NEEDED", `${me.name} đã cho ý kiến dự thảo`, outgoingHref(row.documentId));
    });
  });

async function lockIncoming(tx: Tx, id: string) {
  const [doc] = await tx.select().from(incomingDocuments).where(eq(incomingDocuments.id, id)).for("update");
  if (!doc) throw new ActionError("NOT_FOUND", "Không tìm thấy văn bản đến");
  return doc;
}

async function isAssigned(tx: Tx, incomingId: string, me: Me, roles: ("LEAD" | "COORDINATE" | "INFORM")[]) {
  const [row] = await tx
    .select({ id: incomingAssignments.id })
    .from(incomingAssignments)
    .where(
      and(
        eq(incomingAssignments.incomingId, incomingId),
        eq(incomingAssignments.active, true),
        inArray(incomingAssignments.role, roles),
        or(eq(incomingAssignments.userId, me.id), eq(incomingAssignments.departmentId, me.departmentId)),
      ),
    );
  return Boolean(row);
}

const PDF_MAGIC = "%PDF-";

export const registerIncoming = authedProcedure
  .createServerAction()
  .input(incomingInput, { type: "formData" })
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    if (!hasRole(me.role, CLERK_ROLE)) throw new ActionError("FORBIDDEN", "Chỉ văn thư được vào sổ văn bản đến");
    const bytes = new Uint8Array(await input.file.arrayBuffer());
    const isPdf = Buffer.from(bytes.subarray(0, 5)).toString("latin1") === PDF_MAGIC;
    return db.transaction(async (tx) => {
      if (input.leaderId) await activeUser(tx, input.leaderId, "Lãnh đạo");
      const register = await ensureRegister(tx, vietnamYear(), "IN");
      const [duplicate] = await tx
        .select({ arrivalNumber: incomingDocuments.arrivalNumber })
        .from(incomingDocuments)
        .where(
          and(
            eq(incomingDocuments.registerId, register.id),
            sql`lower(${incomingDocuments.originalSymbol}) = lower(${input.originalSymbol})`,
            sql`lower(${incomingDocuments.senderName}) = lower(${input.senderName})`,
          ),
        );
      if (duplicate) {
        throw new ActionError("CONFLICT", `Văn bản ${input.originalSymbol} của ${input.senderName} đã vào sổ với số đến ${duplicate.arrivalNumber}`);
      }
      const { number } = await takeNextNumber(tx, register.id);
      const storageKey = await saveFile(bytes);
      const [created] = await tx
        .insert(incomingDocuments)
        .values({
          registerId: register.id,
          arrivalNumber: number,
          status: input.leaderId ? "DIRECTING" : "RECEIVED",
          senderName: input.senderName,
          originalSymbol: input.originalSymbol,
          originalDate: input.originalDate,
          kindName: input.kindName,
          subject: input.subject,
          urgency: input.urgency,
          fileName: input.file.name.slice(0, 255),
          storageKey,
          mimeType: isPdf ? "application/pdf" : (input.file.type || "application/octet-stream").slice(0, 100),
          sizeBytes: bytes.length,
          sha256: sha256Hex(bytes),
          receivedById: me.id,
          leaderId: input.leaderId ?? null,
        })
        .returning({ id: incomingDocuments.id });
      await recordEvent(tx, { incomingId: created.id, actorId: me.id, action: "RECEIVED", comment: `Số đến ${String(number).padStart(2, "0")}` });
      if (input.leaderId) {
        await recordEvent(tx, { incomingId: created.id, actorId: me.id, action: "SENT_TO_LEADER" });
        await notifyUsers(tx, [input.leaderId], "APPROVAL_NEEDED", `Văn bản đến chờ chỉ đạo: ${input.subject}`, incomingHref(created.id));
      }
      return { id: created.id, arrivalNumber: number };
    });
  });

export const sendIncomingToLeader = authedProcedure
  .createServerAction()
  .input(sendToLeaderInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    if (!hasRole(me.role, CLERK_ROLE)) throw new ActionError("FORBIDDEN", "Chỉ văn thư được trình văn bản đến");
    await db.transaction(async (tx) => {
      const doc = await lockIncoming(tx, input.id);
      expectStatus(doc, "RECEIVED", "DIRECTING");
      await activeUser(tx, input.leaderId, "Lãnh đạo");
      await tx.update(incomingDocuments).set({ status: "DIRECTING", leaderId: input.leaderId }).where(eq(incomingDocuments.id, doc.id));
      await recordEvent(tx, { incomingId: doc.id, actorId: me.id, action: "SENT_TO_LEADER" });
      await notifyUsers(tx, [input.leaderId], "APPROVAL_NEEDED", `Văn bản đến chờ chỉ đạo: ${doc.subject}`, incomingHref(doc.id));
    });
  });

export const directIncoming = authedProcedure
  .createServerAction()
  .input(directInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockIncoming(tx, input.id);
      expectStatus(doc, "DIRECTING");
      if (doc.leaderId !== me.id) throw new ActionError("FORBIDDEN", "Bạn không phải lãnh đạo được trình văn bản này");
      const lead = parseTarget(input.lead);
      const coordinators = input.coordinators.filter((t) => t !== input.lead).map(parseTarget);
      const informed = input.informed.filter((t) => t !== input.lead && !input.coordinators.includes(t)).map(parseTarget);
      await tx.update(incomingAssignments).set({ active: false }).where(eq(incomingAssignments.incomingId, doc.id));
      await tx.insert(incomingAssignments).values([
        { incomingId: doc.id, role: "LEAD" as const, ...lead, assignedById: me.id },
        ...coordinators.map((t) => ({ incomingId: doc.id, role: "COORDINATE" as const, ...t, assignedById: me.id })),
        ...informed.map((t) => ({ incomingId: doc.id, role: "INFORM" as const, ...t, assignedById: me.id })),
      ]);
      await tx
        .update(incomingDocuments)
        .set({ status: "PROCESSING", directive: input.directive, directedAt: new Date(), deadline: input.deadline })
        .where(eq(incomingDocuments.id, doc.id));
      await recordEvent(tx, { incomingId: doc.id, actorId: me.id, action: "DIRECTED", comment: `${input.directive} (hạn ${input.deadline.split("-").reverse().join("/")})` });
      await notifyUsers(tx, await expandTargets(tx, [lead, ...coordinators]), "APPROVAL_NEEDED", `Được giao xử lý văn bản đến: ${doc.subject}`, incomingHref(doc.id), me.id);
      await notifyUsers(tx, await expandTargets(tx, informed), "REQUEST_APPROVED", `Văn bản đến để biết: ${doc.subject}`, incomingHref(doc.id), me.id);
    });
  });

export const addIncomingOpinion = authedProcedure
  .createServerAction()
  .input(commentInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockIncoming(tx, input.id);
      expectStatus(doc, "PROCESSING");
      if (doc.leaderId !== me.id && !(await isAssigned(tx, doc.id, me, ["LEAD", "COORDINATE"]))) {
        throw new ActionError("FORBIDDEN", "Bạn không được giao xử lý văn bản này");
      }
      await recordEvent(tx, { incomingId: doc.id, actorId: me.id, action: "OPINION", comment: input.comment });
    });
  });

export const forwardIncoming = authedProcedure
  .createServerAction()
  .input(forwardInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockIncoming(tx, input.id);
      expectStatus(doc, "PROCESSING");
      if (!(await isAssigned(tx, doc.id, me, ["LEAD"]))) throw new ActionError("FORBIDDEN", "Chỉ người chủ trì được chuyển xử lý");
      const lead = parseTarget(input.lead);
      await tx
        .update(incomingAssignments)
        .set({ active: false })
        .where(and(eq(incomingAssignments.incomingId, doc.id), eq(incomingAssignments.role, "LEAD")));
      await tx.insert(incomingAssignments).values({ incomingId: doc.id, role: "LEAD", ...lead, assignedById: me.id });
      await recordEvent(tx, { incomingId: doc.id, actorId: me.id, action: "FORWARDED", comment: input.comment });
      await notifyUsers(tx, await expandTargets(tx, [lead]), "APPROVAL_NEEDED", `Được chuyển xử lý văn bản đến: ${doc.subject}`, incomingHref(doc.id), me.id);
    });
  });

export const returnIncomingToLeader = authedProcedure
  .createServerAction()
  .input(reasonInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockIncoming(tx, input.id);
      expectStatus(doc, "PROCESSING");
      if (!doc.leaderId) throw new ActionError("PRECONDITION_FAILED", "Văn bản chưa có lãnh đạo chỉ đạo");
      if (!(await isAssigned(tx, doc.id, me, ["LEAD"]))) throw new ActionError("FORBIDDEN", "Chỉ người chủ trì được trả lại");
      await tx.update(incomingDocuments).set({ status: "DIRECTING" }).where(eq(incomingDocuments.id, doc.id));
      await recordEvent(tx, { incomingId: doc.id, actorId: me.id, action: "RETURNED_TO_LEADER", comment: input.reason });
      await notifyUsers(tx, [doc.leaderId], "REQUEST_RETURNED", `Văn bản đến bị trả lại: ${doc.subject}`, incomingHref(doc.id), me.id);
    });
  });

export const completeIncoming = authedProcedure
  .createServerAction()
  .input(completeInput)
  .handler(async ({ input, ctx }) => {
    const me = meOf(ctx);
    await db.transaction(async (tx) => {
      const doc = await lockIncoming(tx, input.id);
      expectStatus(doc, "PROCESSING");
      if (!(await isAssigned(tx, doc.id, me, ["LEAD"]))) throw new ActionError("FORBIDDEN", "Chỉ người chủ trì được kết thúc xử lý");
      await tx
        .update(incomingDocuments)
        .set({ status: "DONE", completedAt: new Date(), completedById: me.id, result: input.result })
        .where(eq(incomingDocuments.id, doc.id));
      await recordEvent(tx, { incomingId: doc.id, actorId: me.id, action: "COMPLETED", comment: input.result });
      await notifyUsers(tx, [doc.leaderId], "REQUEST_APPROVED", `Đã giải quyết văn bản đến: ${doc.subject}`, incomingHref(doc.id), me.id);
    });
  });

export const saveOrganizationSettings = roleProcedure(ROLES.ADMIN)
  .createServerAction()
  .input(settingsInput)
  .handler(async ({ input }) => {
    const values = {
      parentName: input.parentName || null,
      name: input.name,
      abbreviation: input.abbreviation,
      place: input.place,
      address: input.address || null,
      phone: input.phone || null,
      email: input.email || null,
      website: input.website || null,
      legalRepresentativeId: input.legalRepresentativeId || null,
      legalRepresentativeTitle: input.legalRepresentativeTitle || null,
    };
    if (values.legalRepresentativeId && !values.legalRepresentativeTitle) {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Vui lòng nhập chức danh người đại diện theo pháp luật");
    }
    await db
      .insert(organizationSettings)
      .values({ id: "default", ...values })
      .onConflictDoUpdate({ target: organizationSettings.id, set: values });
  });

export const createRegister = authedProcedure
  .createServerAction()
  .input(registerInput)
  .handler(async ({ input, ctx }) => {
    if (!isClerk(ctx.user.role)) throw new ActionError("FORBIDDEN", "Chỉ văn thư hoặc quản trị viên được mở sổ");
    await db
      .insert(documentRegisters)
      .values(input)
      .catch((error) => {
        if (pgErrorCode(error) === PG_ERRORS.UNIQUE) {
          throw new ActionError(
            "CONFLICT",
            input.direction === "OUT"
              ? "Mỗi năm chỉ có một sổ văn bản đi để số văn bản liên tục theo năm (Nghị định 30/2020)"
              : "Mã sổ đã tồn tại trong năm này",
          );
        }
        throw error;
      });
  });
