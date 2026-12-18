"use server";

import { and, eq, sql } from "drizzle-orm";

import { user } from "@/modules/users/users.schema";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";

import { attachableDocuments, canManageFile, recordsAccess, type RecordsActor } from "./records.query";
import { caseFileItems, caseFiles } from "./records.schema";
import { caseFileIdInput, caseFileInput, caseItemIdInput, caseItemInput } from "./records.validation";

type Ctx = { user: { id: string; role?: string | null; departmentId: string } };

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
      .where(and(eq(caseFiles.id, file.id), eq(caseFiles.status, "CLOSED")))
      .returning({ id: caseFiles.id });
    if (updated.length === 0) throw new ActionError("CONFLICT", "Chỉ mở lại được hồ sơ đã kết thúc và chưa nộp lưu");
  });

export const archiveCaseFile = authedProcedure
  .createServerAction()
  .input(caseFileIdInput)
  .handler(async ({ input, ctx }) => {
    const { file, access } = await loadManaged(ctx, input.caseFileId);
    if (!access.clerk) throw new ActionError("FORBIDDEN", "Chỉ văn thư, lưu trữ cơ quan được tiếp nhận nộp lưu");
    const total = await db.$count(caseFileItems, eq(caseFileItems.caseFileId, file.id));
    if (total === 0) throw new ActionError("PRECONDITION_FAILED", "Hồ sơ chưa có văn bản nào");
    const updated = await db
      .update(caseFiles)
      .set({ status: "ARCHIVED", archivedAt: new Date(), archivedById: ctx.user.id })
      .where(and(eq(caseFiles.id, file.id), eq(caseFiles.status, "CLOSED")))
      .returning({ id: caseFiles.id });
    if (updated.length === 0) throw new ActionError("CONFLICT", "Hồ sơ phải được kết thúc trước khi nộp lưu");
  });
