"use server";

import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";

import { recordAudit } from "@/modules/audit/audit.service";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { user } from "@/modules/users/users.schema";
import { buildFormValidator, type FormField } from "@/modules/request-types/request-types.validation";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { computeLine, computeTotals, isVatRate, normalizeQuantity, parseVnd } from "@/shared/libs/money.lib";
import { deleteStoredFile, readStoredFile, saveFile } from "@/shared/libs/storage.lib";

import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_COUNT,
  type RequestStatus,
} from "./requests.constant";
import { attachments, requestFollowers, requestItems, requestRevisions, requests } from "./requests.schema";
import { isAllowedAttachmentName, resolveAttachmentType } from "./requests.service";
import {
  attachmentIdInput,
  attachmentUploadInput,
  cloneInput,
  type LineItemInput,
  requestDraftInput,
  requestDraftUpdateInput,
  requestIdInput,
} from "./requests.validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function loadActiveType(requestTypeId: string) {
  const [type] = await db
    .select({
      id: requestTypes.id,
      formSchema: requestTypes.formSchema,
      hasLineItems: requestTypes.hasLineItems,
      defaultUrgency: requestTypes.defaultUrgency,
    })
    .from(requestTypes)
    .where(and(eq(requestTypes.id, requestTypeId), eq(requestTypes.isActive, true)));
  if (!type) throw new ActionError("NOT_FOUND", "Loại đơn không tồn tại hoặc đã ngừng sử dụng");
  return type;
}

function parseDraftFormData(type: { formSchema: FormField[] }, formData: Record<string, unknown>) {
  const parsed = buildFormValidator(type.formSchema, { partial: true }).safeParse(formData);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = type.formSchema.find((f) => f.key === issue?.path[0]);
    throw new ActionError(
      "UNPROCESSABLE_CONTENT",
      field ? `Trường "${field.label}" không hợp lệ: ${issue.message}` : "Dữ liệu biểu mẫu không hợp lệ",
    );
  }
  return parsed.data as Record<string, unknown>;
}

async function replaceFollowers(tx: Tx, requestId: string, requesterId: string, followerIds: string[]) {
  await tx.delete(requestFollowers).where(eq(requestFollowers.requestId, requestId));
  const ids = [...new Set(followerIds)].filter((id) => id !== requesterId);
  if (ids.length === 0) return;
  const valid = await tx.select({ id: user.id }).from(user).where(inArray(user.id, ids));
  if (valid.length) await tx.insert(requestFollowers).values(valid.map((u) => ({ requestId, userId: u.id })));
}

async function replaceItems(tx: Tx, requestId: string, items: LineItemInput[], hasLineItems: boolean) {
  await tx.delete(requestItems).where(eq(requestItems.requestId, requestId));
  const kept = hasLineItems ? items : [];
  const lines = kept.map((item) => computeLine(item));
  const rows = kept.map((item, index) => {
    const line = lines[index];
    return {
      requestId,
      sortOrder: index + 1,
      name: item.name,
      unit: item.unit,
      quantity: normalizeQuantity(item.quantity),
      unitPrice: parseVnd(item.unitPrice).toString(),
      vatRate: item.vatRate,
      amount: line.amount.toString(),
      taxAmount: line.taxAmount.toString(),
      totalAmount: line.totalAmount.toString(),
    };
  });
  if (rows.length > 0) await tx.insert(requestItems).values(rows);
  const totals = hasLineItems ? computeTotals(lines) : null;
  await tx
    .update(requests)
    .set({
      subtotalAmount: totals?.amount.toString() ?? null,
      taxAmount: totals?.taxAmount.toString() ?? null,
      totalAmount: totals?.totalAmount.toString() ?? null,
    })
    .where(eq(requests.id, requestId));
}

const EDITABLE: RequestStatus[] = ["DRAFT", "RETURNED"];

async function findOwnDraft(
  executor: Tx | typeof db,
  requestId: string,
  userId: string,
  lock = false,
  statuses: RequestStatus[] = ["DRAFT"],
) {
  const query = executor
    .select({ id: requests.id, requestTypeId: requests.requestTypeId, snapshot: requests.snapshot })
    .from(requests)
    .where(and(eq(requests.id, requestId), eq(requests.requesterId, userId), inArray(requests.status, statuses)));
  const [request] = lock ? await query.for("update") : await query;
  if (!request) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn nháp của bạn");
  return request;
}

export const createDraft = authedProcedure
  .createServerAction()
  .input(requestDraftInput)
  .handler(async ({ input, ctx }) => {
    const type = await loadActiveType(input.requestTypeId);
    const formData = parseDraftFormData(type, input.formData);

    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(requests)
        .values({
          requesterId: ctx.user.id,
          requestTypeId: type.id,
          departmentId: ctx.user.departmentId,
          title: input.title,
          reason: input.reason,
          formData,
          urgency: input.urgency ?? type.defaultUrgency,
        })
        .returning({ id: requests.id });
      await replaceItems(tx, created.id, input.items, type.hasLineItems);
      await replaceFollowers(tx, created.id, ctx.user.id, input.followerIds);
      return created;
    });
  });

export const updateDraft = authedProcedure
  .createServerAction()
  .input(requestDraftUpdateInput)
  .handler(async ({ input, ctx }) => {
    const current = await findOwnDraft(db, input.id, ctx.user.id, false, EDITABLE);
    const type = current.snapshot ?? (await loadActiveType(current.requestTypeId));
    const formData = parseDraftFormData(type, input.formData);

    await db.transaction(async (tx) => {
      const draft = await findOwnDraft(tx, input.id, ctx.user.id, true, EDITABLE);
      await tx
        .update(requests)
        .set({ title: input.title, reason: input.reason, formData, ...(input.urgency ? { urgency: input.urgency } : {}) })
        .where(eq(requests.id, draft.id));
      await replaceItems(tx, draft.id, input.items, type.hasLineItems);
      await replaceFollowers(tx, draft.id, ctx.user.id, input.followerIds);
    });
    return { id: input.id };
  });

export const deleteDraft = authedProcedure
  .createServerAction()
  .input(requestIdInput)
  .handler(async ({ input, ctx }) => {
    const files = await db.transaction(async (tx) => {
      const draft = await findOwnDraft(tx, input.requestId, ctx.user.id, true);
      const stored = await tx
        .select({ storageKey: attachments.storageKey })
        .from(attachments)
        .where(eq(attachments.requestId, draft.id));
      await tx.delete(requests).where(eq(requests.id, draft.id));
      return stored;
    });
    await Promise.all(files.map((f) => deleteStoredFile(f.storageKey)));
  });

export const uploadAttachment = authedProcedure
  .createServerAction()
  .input(attachmentUploadInput, { type: "formData" })
  .handler(async ({ input, ctx }) => saveAttachment(input.requestId, input.file, ctx.user.id));

async function saveAttachment(requestId: string, file: File, userId: string) {
  if (file.size === 0) throw new ActionError("UNPROCESSABLE_CONTENT", "Tệp rỗng");
  if (file.size > ATTACHMENT_MAX_BYTES) {
    throw new ActionError("PAYLOAD_TOO_LARGE", "Tệp vượt quá 10 MB");
  }
  if (!isAllowedAttachmentName(file.name)) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Chỉ nhận PDF, ảnh, Word hoặc Excel");
  }
  await findOwnDraft(db, requestId, userId, false, EDITABLE);

  const data = new Uint8Array(await file.arrayBuffer());
  const mimeType = resolveAttachmentType(data, file.name);
  if (!mimeType) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Nội dung hoặc đuôi tệp không khớp với định dạng PDF, ảnh, Word hoặc Excel");
  }
  const storageKey = await saveFile(data);
  try {
    return await db.transaction(async (tx) => {
      const draft = await findOwnDraft(tx, requestId, userId, true, EDITABLE);
      const [{ total }] = await tx
        .select({ total: count() })
        .from(attachments)
        .where(and(eq(attachments.requestId, draft.id), isNull(attachments.removedAt)));
      if (total >= ATTACHMENT_MAX_COUNT) {
        throw new ActionError("PRECONDITION_FAILED", `Tối đa ${ATTACHMENT_MAX_COUNT} tệp mỗi đơn`);
      }
      const [created] = await tx
        .insert(attachments)
        .values({
          requestId: draft.id,
          fileName: file.name.slice(0, 255),
          storageKey,
          mimeType,
          sizeBytes: file.size,
          uploadedById: userId,
        })
        .returning({
          id: attachments.id,
          fileName: attachments.fileName,
          mimeType: attachments.mimeType,
          sizeBytes: attachments.sizeBytes,
          uploadedAt: attachments.uploadedAt,
        });
      return created;
    });
  } catch (error) {
    await deleteStoredFile(storageKey);
    throw error;
  }
}

export const deleteAttachment = authedProcedure
  .createServerAction()
  .input(attachmentIdInput)
  .handler(async ({ input, ctx }) => {
    const storageKey = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          id: attachments.id,
          requestId: attachments.requestId,
          storageKey: attachments.storageKey,
        })
        .from(attachments)
        .innerJoin(requests, eq(requests.id, attachments.requestId))
        .where(
          and(
            eq(attachments.id, input.attachmentId),
            isNull(attachments.removedAt),
            eq(requests.requesterId, ctx.user.id),
            inArray(requests.status, EDITABLE),
          ),
        )
        .for("update", { of: requests });
      if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy tệp");
      const [submitted] = await tx
        .select({ id: requestRevisions.id })
        .from(requestRevisions)
        .where(
          and(
            eq(requestRevisions.requestId, row.requestId),
            sql`${requestRevisions.attachments} @> ${JSON.stringify([{ id: row.id }])}::jsonb`,
          ),
        )
        .limit(1);
      if (submitted) {
        await tx
          .update(attachments)
          .set({ removedAt: new Date(), removedById: ctx.user.id })
          .where(eq(attachments.id, row.id));
        return null;
      }
      await tx.delete(attachments).where(eq(attachments.id, row.id));
      return row.storageKey;
    });
    if (storageKey) await deleteStoredFile(storageKey);
  });

export const cloneRequest = authedProcedure
  .createServerAction()
  .input(cloneInput)
  .handler(async ({ input, ctx }) => {
    const [source] = await db
      .select()
      .from(requests)
      .where(and(eq(requests.id, input.requestId), eq(requests.requesterId, ctx.user.id)));
    if (!source) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
    if (source.status !== "REJECTED" && source.status !== "CANCELLED") {
      throw new ActionError("CONFLICT", "Chỉ nhân bản được đơn bị từ chối hoặc đã hủy");
    }
    const type = await loadActiveType(source.requestTypeId);
    const files = await db
      .select()
      .from(attachments)
      .where(and(eq(attachments.requestId, source.id), isNull(attachments.removedAt), isNull(attachments.commentId)));
    const copies: { file: (typeof files)[number]; key: string }[] = [];
    for (const file of files) {
      const data = await readStoredFile(file.storageKey).catch(() => null);
      if (data) copies.push({ file, key: await saveFile(new Uint8Array(data)) });
    }
    try {
      return await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(requests)
          .values({
            requesterId: ctx.user.id,
            requestTypeId: type.id,
            departmentId: ctx.user.departmentId,
            title: source.title,
            reason: source.reason,
            formData: source.formData,
            urgency: source.urgency,
            clonedFromId: source.id,
          })
          .returning({ id: requests.id });
        const items = await tx
          .select({
            name: requestItems.name,
            unit: requestItems.unit,
            quantity: requestItems.quantity,
            unitPrice: requestItems.unitPrice,
            vatRate: requestItems.vatRate,
          })
          .from(requestItems)
          .where(eq(requestItems.requestId, source.id))
          .orderBy(requestItems.sortOrder);
        await replaceItems(
          tx,
          created.id,
          items.map((item) => ({ ...item, vatRate: isVatRate(item.vatRate) ? item.vatRate : "KCT" })),
          type.hasLineItems,
        );
        if (copies.length) {
          await tx.insert(attachments).values(
            copies.map(({ file, key }) => ({
              requestId: created.id,
              fileName: file.fileName,
              storageKey: key,
              mimeType: file.mimeType,
              sizeBytes: file.sizeBytes,
              uploadedById: ctx.user.id,
            })),
          );
        }
        const followers = await tx
          .select({ userId: requestFollowers.userId })
          .from(requestFollowers)
          .where(eq(requestFollowers.requestId, source.id));
        if (followers.length) {
          await tx.insert(requestFollowers).values(followers.map((f) => ({ requestId: created.id, userId: f.userId })));
        }
        await recordAudit(tx, ctx.user, {
          action: "REQUEST_CLONED",
          targetType: "request",
          targetId: created.id,
          summary: `Nhân bản từ ${source.code} · ${source.title}`,
          changes: { clonedFromId: source.id },
        });
        return created;
      });
    } catch (error) {
      await Promise.all(copies.map((c) => deleteStoredFile(c.key)));
      throw error;
    }
  });
