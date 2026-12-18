"use server";

import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import {
  cancelDecisionDocument,
  createDecisionDocument,
  decisionDocumentLive,
  getOrganization,
  titleForRoles,
  vietnamToday,
  vietnamYear,
} from "@/modules/documents/documents.service";
import { cancelEnvelope, createEnvelope } from "@/modules/signing/signing.service";
import { user } from "@/modules/users/users.schema";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";

import { PERMANENT_RETENTION } from "./records.constant";
import { renderAppraisalPdf, renderArchiveTransferPdf } from "./records.pdf";
import { attachableDocuments, canManageFile, fileListRows, isRecordsDirector, recordsAccess, type RecordsActor } from "./records.query";
import { archiveTransfers, caseFileItems, caseFiles, recordDestructions } from "./records.schema";
import { formatRecordCode, retentionExpired } from "./records.service";
import {
  archiveTransferIdInput,
  archiveTransferInput,
  caseFileIdInput,
  caseFileInput,
  caseItemIdInput,
  caseItemInput,
  destroyInput,
  destructionIdInput,
  destructionInput,
} from "./records.validation";

type Ctx = { user: { id: string; name: string; email: string; role?: string | null; departmentId: string } };

const auditActor = (ctx: Ctx) => ({ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email });

async function nextCode(sequence: string, prefix: string) {
  const [{ n }] = await db.execute<{ n: number }>(sql`select nextval(${sequence}::regclass)::int as n`);
  return formatRecordCode(prefix, vietnamYear(), n);
}

async function requireClerk(ctx: Ctx) {
  const access = await recordsAccess(actorOf(ctx));
  if (!access.clerk) throw new ActionError("FORBIDDEN", "Chỉ văn thư, lưu trữ cơ quan được thực hiện");
  return access;
}

const actorOf = (ctx: Ctx): RecordsActor => ({ id: ctx.user.id, role: ctx.user.role, departmentId: ctx.user.departmentId });

async function loadManaged(ctx: Ctx, caseFileId: string) {
  const me = actorOf(ctx);
  const [file] = await db.select().from(caseFiles).where(eq(caseFiles.id, caseFileId));
  if (!file) throw new ActionError("NOT_FOUND", "Không tìm thấy hồ sơ");
  const access = await recordsAccess(me);
  if (!canManageFile(me, access, file)) throw new ActionError("FORBIDDEN", "Bạn không quản lý hồ sơ này");
  return { file, access };
}

export const createCaseFile = authedProcedure
  .createServerAction()
  .input(caseFileInput)
  .handler(async ({ input, ctx }) => {
    const access = await recordsAccess(actorOf(ctx));
    if (!access.clerk && !access.headed.includes(input.ownerDepartmentId)) {
      throw new ActionError("FORBIDDEN", "Chỉ văn thư hoặc trưởng đơn vị được lập hồ sơ cho đơn vị");
    }
    const [keeper] = await db
      .select({ id: user.id, departmentId: user.departmentId })
      .from(user)
      .where(and(eq(user.id, input.keeperId), sql`${user.banned} is not true`));
    if (!keeper) throw new ActionError("NOT_FOUND", "Người lập hồ sơ không tồn tại hoặc đã bị khóa");
    if (keeper.departmentId !== input.ownerDepartmentId) {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Người lập hồ sơ phải thuộc đơn vị sở hữu hồ sơ");
    }
    try {
      const [created] = await db
        .insert(caseFiles)
        .values({ ...input, createdById: ctx.user.id })
        .returning({ id: caseFiles.id });
      return created;
    } catch (error) {
      if (pgErrorCode(error) === PG_ERRORS.UNIQUE) throw new ActionError("CONFLICT", `Năm ${input.year} đã có hồ sơ số ${input.code}`);
      throw error;
    }
  });

export const addCaseItem = authedProcedure
  .createServerAction()
  .input(caseItemInput)
  .handler(async ({ input, ctx }) => {
    const { file, access } = await loadManaged(ctx, input.caseFileId);
    if (file.status !== "OPEN") throw new ActionError("CONFLICT", "Hồ sơ đã kết thúc, không thêm văn bản được");
    const allowed = (await attachableDocuments(access, file.ownerDepartmentId, input.targetId))[input.kind];
    if (!allowed.some((d) => d.value === input.targetId)) {
      throw new ActionError("FORBIDDEN", "Văn bản không thuộc phạm vi đơn vị hoặc đã nằm trong hồ sơ khác");
    }
    const target =
      input.kind === "OUTGOING"
        ? { outgoingId: input.targetId }
        : input.kind === "INCOMING"
          ? { incomingId: input.targetId }
          : { requestId: input.targetId };
    try {
      await db.insert(caseFileItems).values({ caseFileId: file.id, ...target, pages: input.pages ?? null, addedById: ctx.user.id });
    } catch (error) {
      if (pgErrorCode(error) === PG_ERRORS.UNIQUE) throw new ActionError("CONFLICT", "Văn bản đã nằm trong một hồ sơ khác");
      throw error;
    }
  });

export const removeCaseItem = authedProcedure
  .createServerAction()
  .input(caseItemIdInput)
  .handler(async ({ input, ctx }) => {
    const [item] = await db.select().from(caseFileItems).where(eq(caseFileItems.id, input.itemId));
    if (!item) throw new ActionError("NOT_FOUND", "Không tìm thấy văn bản trong hồ sơ");
    const { file } = await loadManaged(ctx, item.caseFileId);
    if (file.status !== "OPEN") throw new ActionError("CONFLICT", "Hồ sơ đã kết thúc, không rút văn bản ra được");
    await db.delete(caseFileItems).where(eq(caseFileItems.id, item.id));
  });

export const closeCaseFile = authedProcedure
  .createServerAction()
  .input(caseFileIdInput)
  .handler(async ({ input, ctx }) => {
    const { file } = await loadManaged(ctx, input.caseFileId);
    const updated = await db
      .update(caseFiles)
      .set({ status: "CLOSED", closedAt: new Date(), closedById: ctx.user.id })
      .where(and(eq(caseFiles.id, file.id), eq(caseFiles.status, "OPEN")))
      .returning({ id: caseFiles.id });
    if (updated.length === 0) throw new ActionError("CONFLICT", "Hồ sơ không còn ở trạng thái đang lập");
  });

export const reopenCaseFile = authedProcedure
  .createServerAction()
  .input(caseFileIdInput)
  .handler(async ({ input, ctx }) => {
    const { file, access } = await loadManaged(ctx, input.caseFileId);
    if (!access.clerk && !access.headed.includes(file.ownerDepartmentId)) {
      throw new ActionError("FORBIDDEN", "Chỉ văn thư hoặc trưởng đơn vị được mở lại hồ sơ");
    }
    const updated = await db
      .update(caseFiles)
      .set({ status: "OPEN", closedAt: null, closedById: null })
      .where(and(eq(caseFiles.id, file.id), eq(caseFiles.status, "CLOSED"), isNull(caseFiles.archiveTransferId)))
      .returning({ id: caseFiles.id });
    if (updated.length === 0) throw new ActionError("CONFLICT", "Chỉ mở lại được hồ sơ đã kết thúc, chưa nộp lưu và chưa lập biên bản giao nhận");
  });

async function transferFiles(ctx: Ctx, caseFileIds: string[]) {
  const files = await db.select().from(caseFiles).where(inArray(caseFiles.id, caseFileIds));
  if (files.length !== caseFileIds.length) throw new ActionError("NOT_FOUND", "Không tìm thấy hồ sơ");
  if (files.some((f) => f.status !== "CLOSED")) throw new ActionError("CONFLICT", "Hồ sơ phải được kết thúc trước khi nộp lưu");
  if (files.some((f) => f.archiveTransferId)) throw new ActionError("CONFLICT", "Có hồ sơ đang trong biên bản giao nhận chưa ký xong");
  const departmentIds = [...new Set(files.map((f) => f.ownerDepartmentId))];
  if (departmentIds.length > 1) throw new ActionError("UNPROCESSABLE_CONTENT", "Mỗi biên bản giao nhận chỉ gồm hồ sơ của một đơn vị");
  const counts = await db
    .select({ id: caseFileItems.caseFileId, n: sql<number>`count(*)::int` })
    .from(caseFileItems)
    .where(inArray(caseFileItems.caseFileId, caseFileIds))
    .groupBy(caseFileItems.caseFileId);
  if (counts.length !== files.length) throw new ActionError("PRECONDITION_FAILED", "Có hồ sơ chưa có văn bản nào");
  const [department] = await db.select().from(departments).where(eq(departments.id, departmentIds[0]));
  const candidates = [department.headId, ...files.map((f) => f.keeperId)].filter((id): id is string => Boolean(id) && id !== ctx.user.id);
  const people = await db
    .select({ id: user.id, name: user.name, role: user.role, banned: user.banned, department: departments.name })
    .from(user)
    .innerJoin(departments, eq(departments.id, user.departmentId))
    .where(inArray(user.id, [ctx.user.id, ...candidates]));
  const giver = candidates.map((id) => people.find((p) => p.id === id && !p.banned)).find(Boolean);
  const receiver = people.find((p) => p.id === ctx.user.id)!;
  if (!giver) throw new ActionError("PRECONDITION_FAILED", "Đơn vị chưa có trưởng đơn vị hoặc người lập hồ sơ khác văn thư để ký bên giao");
  return { files, department, giver, receiver };
}

export const createArchiveTransfer = authedProcedure
  .createServerAction()
  .input(archiveTransferInput)
  .handler(async ({ input, ctx }) => {
    await requireClerk(ctx);
    return transferToArchive(ctx, input.caseFileIds);
  });

async function transferToArchive(ctx: Ctx, caseFileIds: string[]) {
  const { files, department, giver, receiver } = await transferFiles(ctx, caseFileIds);
  const code = await nextCode("archive_transfer_seq", "GN");
  const rows = await fileListRows(caseFileIds);
  const years = files.map((f) => f.year);
  const [from, to] = [Math.min(...years), Math.max(...years)];
  const pages = rows.every((r) => r.pages) ? String(rows.reduce((sum, r) => sum + Number(r.pages), 0)) : "chưa đếm đủ";
  const party = (p: typeof giver) => ({ name: p!.name, title: titleForRoles(p!.role), department: p!.department });
  const pdf = await renderArchiveTransferPdf({
    org: await getOrganization(db),
    code,
    createdAt: new Date(),
    department: department.name,
    giver: party(giver),
    receiver: { ...party(receiver), title: "Văn thư, lưu trữ cơ quan" },
    files: rows,
    period: from === to ? `năm ${from}` : `từ năm ${from} đến năm ${to}`,
    totalPages: pages,
  });
  const envelope = await createEnvelope(auditActor(ctx), {
    title: `Biên bản giao nhận hồ sơ, tài liệu ${code}`,
    note: `${files.length} hồ sơ của ${department.name}`,
    file: new File([new Uint8Array(pdf)], `bien-ban-giao-nhan-${code}.pdf`, { type: "application/pdf" }),
    signers: [
      { userId: giver!.id, stepOrder: 1, mode: "DIRECT", title: "Bên giao" },
      { userId: receiver.id, stepOrder: 2, mode: "DIRECT", title: "Bên nhận" },
    ],
  });
  try {
    return await db.transaction(async (tx) => {
      const [transfer] = await tx
        .insert(archiveTransfers)
        .values({ code, departmentId: department.id, giverId: giver!.id, receiverId: receiver.id, envelopeId: envelope.id, createdById: ctx.user.id })
        .returning({ id: archiveTransfers.id });
      const locked = await tx
        .update(caseFiles)
        .set({ archiveTransferId: transfer.id })
        .where(and(inArray(caseFiles.id, caseFileIds), eq(caseFiles.status, "CLOSED"), isNull(caseFiles.archiveTransferId)))
        .returning({ id: caseFiles.id });
      if (locked.length !== caseFileIds.length) throw new ActionError("CONFLICT", "Có hồ sơ vừa được mở lại hoặc đưa vào biên bản khác");
      return { id: transfer.id, code, envelopeId: envelope.id };
    });
  } catch (error) {
    await cancelEnvelope(auditActor(ctx), envelope.id).catch(() => null);
    throw error;
  }
}

export const cancelArchiveTransfer = authedProcedure
  .createServerAction()
  .input(archiveTransferIdInput)
  .handler(async ({ input, ctx }) => {
    const [transfer] = await db
      .select()
      .from(archiveTransfers)
      .where(and(eq(archiveTransfers.id, input.transferId), eq(archiveTransfers.status, "SIGNING")));
    if (!transfer?.envelopeId) throw new ActionError("NOT_FOUND", "Không tìm thấy biên bản giao nhận đang chờ ký");
    if (transfer.createdById !== ctx.user.id) throw new ActionError("FORBIDDEN", "Chỉ người lập biên bản được hủy");
    await cancelEnvelope(auditActor(ctx), transfer.envelopeId);
  });

export const archiveCaseFile = authedProcedure
  .createServerAction()
  .input(caseFileIdInput)
  .handler(async ({ input, ctx }) => {
    const { access } = await loadManaged(ctx, input.caseFileId);
    if (!access.clerk) throw new ActionError("FORBIDDEN", "Chỉ văn thư, lưu trữ cơ quan được tiếp nhận nộp lưu");
    return transferToArchive(ctx, [input.caseFileId]);
  });

export const createDestruction = authedProcedure
  .createServerAction()
  .input(destructionInput)
  .handler(async ({ input, ctx }) => {
    await requireClerk(ctx);
    const files = await db.select().from(caseFiles).where(inArray(caseFiles.id, input.caseFileIds));
    if (files.length !== input.caseFileIds.length) throw new ActionError("NOT_FOUND", "Không tìm thấy hồ sơ");
    if (files.some((f) => f.retention === PERMANENT_RETENTION)) throw new ActionError("FORBIDDEN", "Hồ sơ bảo quản vĩnh viễn không bao giờ được hủy");
    if (files.some((f) => f.status !== "ARCHIVED")) throw new ActionError("CONFLICT", "Chỉ xét hủy hồ sơ đã nộp lưu");
    if (files.some((f) => f.destructionId)) throw new ActionError("CONFLICT", "Có hồ sơ đang trong một đợt xét hủy khác");
    const today = vietnamToday();
    if (files.some((f) => !retentionExpired(f.retention, f.closedAt, today))) {
      throw new ActionError("PRECONDITION_FAILED", "Có hồ sơ chưa hết thời hạn bảo quản");
    }
    const members = await db
      .select({ id: user.id, name: user.name, role: user.role, banned: user.banned })
      .from(user)
      .where(inArray(user.id, input.councilIds));
    if (members.length !== input.councilIds.length || members.some((m) => m.banned)) {
      throw new ActionError("UNPROCESSABLE_CONTENT", "Có thành viên hội đồng không tồn tại hoặc đã bị khóa");
    }
    const council = input.councilIds.map((id) => {
      const m = members.find((x) => x.id === id)!;
      return { id, name: m.name, title: titleForRoles(m.role) };
    });
    const code = await nextCode("record_destruction_seq", "HTL");
    const pdf = await renderAppraisalPdf({
      org: await getOrganization(db),
      code,
      createdAt: new Date(),
      council,
      reason: input.reason,
      files: await fileListRows(input.caseFileIds),
    });
    const envelope = await createEnvelope(auditActor(ctx), {
      title: `Biên bản họp Hội đồng xác định giá trị tài liệu ${code}`,
      note: `Xét hủy ${files.length} hồ sơ hết thời hạn bảo quản`,
      file: new File([new Uint8Array(pdf)], `bien-ban-hoi-dong-${code}.pdf`, { type: "application/pdf" }),
      signers: council.map((m, i) => ({
        userId: m.id,
        stepOrder: i + 1,
        mode: "DIRECT" as const,
        title: i === 0 ? "Chủ tịch Hội đồng" : i === council.length - 1 ? "Thư ký Hội đồng" : "Ủy viên Hội đồng",
      })),
    });
    try {
      return await db.transaction(async (tx) => {
        const [destruction] = await tx
          .insert(recordDestructions)
          .values({ code, reason: input.reason, councilIds: input.councilIds, envelopeId: envelope.id, createdById: ctx.user.id })
          .returning({ id: recordDestructions.id });
        const locked = await tx
          .update(caseFiles)
          .set({ destructionId: destruction.id })
          .where(
            and(
              inArray(caseFiles.id, input.caseFileIds),
              eq(caseFiles.status, "ARCHIVED"),
              ne(caseFiles.retention, PERMANENT_RETENTION),
              isNull(caseFiles.destructionId),
            ),
          )
          .returning({ id: caseFiles.id });
        if (locked.length !== input.caseFileIds.length) throw new ActionError("CONFLICT", "Có hồ sơ vừa được đưa vào đợt xét hủy khác");
        return { id: destruction.id, code, envelopeId: envelope.id };
      });
    } catch (error) {
      await cancelEnvelope(auditActor(ctx), envelope.id).catch(() => null);
      throw error;
    }
  });

async function lockDestruction(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], destructionId: string) {
  const [destruction] = await tx.select().from(recordDestructions).where(eq(recordDestructions.id, destructionId)).for("update");
  if (!destruction) throw new ActionError("NOT_FOUND", "Không tìm thấy đợt xét hủy");
  return destruction;
}

export const decideDestruction = authedProcedure
  .createServerAction()
  .input(destructionIdInput)
  .handler(async ({ input, ctx }) => {
    if (!isRecordsDirector(ctx.user.role)) throw new ActionError("FORBIDDEN", "Chỉ người đứng đầu công ty quyết định hủy tài liệu");
    return db.transaction(async (tx) => {
      const destruction = await lockDestruction(tx, input.destructionId);
      if (destruction.status !== "APPRAISED") throw new ActionError("CONFLICT", "Biên bản Hội đồng chưa được ký đủ hoặc đợt xét hủy đã xử lý");
      if (destruction.decisionDocumentId && (await decisionDocumentLive(tx, destruction.decisionDocumentId))) {
        throw new ActionError("CONFLICT", "Đã lập dự thảo quyết định hủy, chờ ký và ban hành");
      }
      const org = await getOrganization(tx);
      const files = await tx.select({ id: caseFiles.id }).from(caseFiles).where(eq(caseFiles.destructionId, destruction.id));
      const document = await createDecisionDocument(tx, {
        subject: `Về việc hủy tài liệu hết giá trị (đợt ${destruction.code})`,
        bases: [
          "Căn cứ Luật Lưu trữ và các văn bản hướng dẫn thi hành",
          `Căn cứ Quy chế công tác văn thư, lưu trữ của ${org.name}`,
          `Xét Biên bản họp Hội đồng xác định giá trị tài liệu đợt ${destruction.code} đã được Hội đồng ký`,
        ],
        articles: [
          `Hủy ${files.length} hồ sơ, tài liệu hết thời hạn bảo quản theo Danh mục kèm Biên bản Hội đồng đợt ${destruction.code}. Lý do: ${destruction.reason}.`,
          "Văn thư, Lưu trữ cơ quan tổ chức hủy tài liệu bảo đảm hủy hết thông tin, lập biên bản hủy và lưu hồ sơ hủy tài liệu theo quy định.",
          "Quyết định này có hiệu lực kể từ ngày ký. Văn thư, Lưu trữ cơ quan và các cá nhân có liên quan chịu trách nhiệm thi hành Quyết định này.",
        ],
        receivers: ["Như Điều 3", "Lưu: VT, Lưu trữ"],
        signerId: ctx.user.id,
        comment: `Sinh từ đợt xét hủy ${destruction.code}`,
      });
      await tx
        .update(recordDestructions)
        .set({ decisionDocumentId: document.id, decidedById: ctx.user.id })
        .where(eq(recordDestructions.id, destruction.id));
      return { documentId: document.id };
    });
  });

export const destroyRecords = authedProcedure
  .createServerAction()
  .input(destroyInput)
  .handler(async ({ input, ctx }) => {
    await requireClerk(ctx);
    if (input.destroyedOn > vietnamToday()) throw new ActionError("UNPROCESSABLE_CONTENT", "Ngày hủy không được ở tương lai");
    await db.transaction(async (tx) => {
      const destruction = await lockDestruction(tx, input.destructionId);
      if (destruction.status !== "DECIDED") throw new ActionError("CONFLICT", "Chưa có quyết định hủy");
      if (input.destroyedOn < destruction.decisionDate!) throw new ActionError("UNPROCESSABLE_CONTENT", "Ngày hủy phải sau ngày quyết định");
      await tx
        .update(caseFiles)
        .set({ status: "DESTROYED" })
        .where(and(eq(caseFiles.destructionId, destruction.id), eq(caseFiles.status, "ARCHIVED")));
      await tx
        .update(recordDestructions)
        .set({ status: "DESTROYED", destroyedOn: input.destroyedOn, method: input.method, destroyedById: ctx.user.id })
        .where(eq(recordDestructions.id, destruction.id));
    });
  });

export const cancelDestruction = authedProcedure
  .createServerAction()
  .input(destructionIdInput)
  .handler(async ({ input, ctx }) => {
    const [destruction] = await db.select().from(recordDestructions).where(eq(recordDestructions.id, input.destructionId));
    if (!destruction) throw new ActionError("NOT_FOUND", "Không tìm thấy đợt xét hủy");
    if (destruction.createdById !== ctx.user.id) throw new ActionError("FORBIDDEN", "Chỉ người lập đợt xét hủy được hủy bỏ");
    if (destruction.status === "APPRAISING" && destruction.envelopeId) {
      await cancelEnvelope(auditActor(ctx), destruction.envelopeId);
      return;
    }
    await db.transaction(async (tx) => {
      const locked = await lockDestruction(tx, destruction.id);
      if (locked.status !== "APPRAISED") throw new ActionError("CONFLICT", "Chỉ hủy bỏ được đợt xét hủy chưa có quyết định");
      await tx.update(recordDestructions).set({ status: "CANCELLED" }).where(eq(recordDestructions.id, locked.id));
      if (locked.decisionDocumentId) await cancelDecisionDocument(tx, locked.decisionDocumentId, ctx.user.id, `Hủy bỏ đợt xét hủy ${locked.code}`);
      await tx.update(caseFiles).set({ destructionId: null }).where(eq(caseFiles.destructionId, locked.id));
    });
  });
