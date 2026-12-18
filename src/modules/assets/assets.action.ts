"use server";

import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { getOrganization, titleForRoles, vietnamYear } from "@/modules/documents/documents.service";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { cancelEnvelope, createEnvelope } from "@/modules/signing/signing.service";
import { user } from "@/modules/users/users.schema";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";

import { ASSET_BUY_TYPE } from "./assets.constant";
import { renderHandoverPdf } from "./assets.pdf";
import { isAssetManager } from "./assets.query";
import { assetEvents, assetHandoverItems, assetHandovers, assets } from "./assets.schema";
import { classifyAsset, formatAssetCode, formatHandoverCode, nextSequence, unitsAvailable } from "./assets.service";
import { assetStatusInput, handoverIdInput, handoverInput, recordAssetsInput } from "./assets.validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Ctx = { user: { id: string; name: string; email: string; role?: string | null } };

const actorOf = (ctx: Ctx) => ({ id: ctx.user.id, name: ctx.user.name, email: ctx.user.email });

function requireManager(ctx: Ctx) {
  if (!isAssetManager(ctx.user.role)) {
    throw new ActionError("FORBIDDEN", "Chỉ bộ phận hành chính hoặc kế toán được quản lý tài sản");
  }
}

async function nextAssetSequence(tx: Tx, prefix: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`asset-code:${prefix}`}))`);
  const rows = await tx.select({ code: assets.code }).from(assets).where(like(assets.code, `${prefix}%`));
  return nextSequence(rows.map((r) => r.code));
}

export const recordAssets = authedProcedure
  .createServerAction()
  .input(recordAssetsInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    const assetClass = classifyAsset(BigInt(input.cost), input.usefulLifeMonths);
    const holderIds = [...new Set(input.units.flatMap((u) => (u.holderUserId ? [u.holderUserId] : [])))];
    return db.transaction(async (tx) => {
      let sourceRequestId: string | null = null;
      if (input.sourceItemId) {
        const [item] = await tx
          .select({
            requestId: requestItems.requestId,
            quantity: requestItems.quantity,
            approvedQuantity: requestItems.approvedQuantity,
            status: requests.status,
            typeCode: requestTypes.code,
          })
          .from(requestItems)
          .innerJoin(requests, eq(requests.id, requestItems.requestId))
          .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
          .where(eq(requestItems.id, input.sourceItemId))
          .for("update", { of: requestItems });
        if (!item || item.typeCode !== ASSET_BUY_TYPE) throw new ActionError("NOT_FOUND", "Không tìm thấy hạng mục mua sắm");
        if (item.status !== "APPROVED" && item.status !== "COMPLETED") {
          throw new ActionError("PRECONDITION_FAILED", "Chỉ ghi tăng tài sản từ đơn mua sắm đã được duyệt");
        }
        const [{ recorded }] = await tx
          .select({ recorded: sql<number>`count(*)::int` })
          .from(assets)
          .where(eq(assets.sourceItemId, input.sourceItemId));
        const available = unitsAvailable(item, recorded);
        if (input.units.length > available) {
          throw new ActionError("CONFLICT", `Hạng mục này chỉ còn ${available} đơn vị chưa ghi tăng`);
        }
        sourceRequestId = item.requestId;
      }
      const holders = holderIds.length
        ? await tx
            .select({ id: user.id, departmentId: user.departmentId })
            .from(user)
            .where(and(inArray(user.id, holderIds), sql`${user.banned} is not true`))
        : [];
      if (holders.length !== holderIds.length) throw new ActionError("UNPROCESSABLE_CONTENT", "Có người nhận không tồn tại hoặc đã bị khóa");
      const year = Number(input.purchaseDate.slice(0, 4));
      const prefix = formatAssetCode(assetClass, year, 0).slice(0, -4);
      const first = await nextAssetSequence(tx, prefix);
      const created = [];
      for (const [i, unit] of input.units.entries()) {
        const holderDept = holders.find((h) => h.id === unit.holderUserId)?.departmentId;
        const [asset] = await tx
          .insert(assets)
          .values({
            code: formatAssetCode(assetClass, year, first + i),
            name: input.name,
            category: input.category,
            serial: unit.serial,
            purchaseDate: input.purchaseDate,
            cost: input.cost,
            usefulLifeMonths: input.usefulLifeMonths,
            assetClass,
            holderUserId: unit.holderUserId,
            departmentId: holderDept ?? input.departmentId,
            status: unit.holderUserId ? "IN_USE" : "IN_STOCK",
            sourceRequestId,
            sourceItemId: input.sourceItemId,
            note: input.note,
          })
          .returning({ id: assets.id, code: assets.code });
        await tx.insert(assetEvents).values({
          assetId: asset.id,
          action: "RECORDED",
          toUserId: unit.holderUserId,
          actorId: ctx.user.id,
          note: unit.holderUserId ? "Ghi tăng và cấp phát" : "Ghi tăng, nhập kho",
        });
        created.push(asset);
      }
      return { assetClass, codes: created.map((a) => a.code) };
    });
  });

export const createHandover = authedProcedure
  .createServerAction()
  .input(handoverInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    const assetIds = input.items.map((i) => i.assetId);
    if (new Set(assetIds).size !== assetIds.length) throw new ActionError("UNPROCESSABLE_CONTENT", "Tài sản bị chọn trùng");
    const rows = await db.select().from(assets).where(inArray(assets.id, assetIds));
    if (rows.length !== assetIds.length) throw new ActionError("NOT_FOUND", "Không tìm thấy tài sản");
    if (rows.some((a) => a.status === "DISPOSED")) throw new ActionError("CONFLICT", "Không bàn giao tài sản đã thanh lý");
    if (rows.some((a) => a.pendingHandoverId)) throw new ActionError("CONFLICT", "Có tài sản đang trong một biên bản bàn giao chưa ký xong");
    const giverIds = [...new Set(rows.map((a) => a.holderUserId ?? ctx.user.id))];
    if (giverIds.length > 1) throw new ActionError("UNPROCESSABLE_CONTENT", "Các tài sản trong một biên bản phải cùng một người giao");
    const fromUserId = giverIds[0];
    if (fromUserId === input.toUserId) throw new ActionError("UNPROCESSABLE_CONTENT", "Người nhận đang giữ tài sản này");

    const people = await db
      .select({ id: user.id, name: user.name, role: user.role, departmentId: user.departmentId, department: departments.name, banned: user.banned })
      .from(user)
      .innerJoin(departments, eq(departments.id, user.departmentId))
      .where(inArray(user.id, [fromUserId, input.toUserId]));
    const giver = people.find((p) => p.id === fromUserId);
    const receiver = people.find((p) => p.id === input.toUserId);
    if (!giver || !receiver || receiver.banned) throw new ActionError("NOT_FOUND", "Người nhận không tồn tại hoặc đã bị khóa");

    const year = vietnamYear();
    const [{ n }] = await db.execute<{ n: number }>(sql`select nextval('asset_handover_seq')::int as n`);
    const code = formatHandoverCode(year, n);
    const party = (p: typeof giver) => ({ name: p.name, title: titleForRoles(p.role), department: p.department });
    const pdf = await renderHandoverPdf({
      org: await getOrganization(db),
      code,
      createdAt: new Date(),
      giver: party(giver),
      receiver: party(receiver),
      reason: input.reason,
      items: input.items.map((item) => {
        const asset = rows.find((a) => a.id === item.assetId)!;
        return { code: asset.code, name: asset.name, serial: asset.serial, condition: item.condition, cost: asset.cost };
      }),
    });
    const envelope = await createEnvelope(actorOf(ctx), {
      title: `Biên bản bàn giao tài sản ${code}`,
      note: input.reason,
      file: new File([new Uint8Array(pdf)], `bien-ban-ban-giao-${code}.pdf`, { type: "application/pdf" }),
      signers: [
        { userId: giver.id, stepOrder: 1, mode: "DIRECT", title: "Bên giao" },
        { userId: receiver.id, stepOrder: 2, mode: "DIRECT", title: "Bên nhận" },
      ],
    });
    try {
      return await db.transaction(async (tx) => {
        const [handover] = await tx
          .insert(assetHandovers)
          .values({
            code,
            fromUserId: giver.id,
            toUserId: receiver.id,
            toDepartmentId: receiver.departmentId,
            reason: input.reason,
            envelopeId: envelope.id,
            createdById: ctx.user.id,
          })
          .returning({ id: assetHandovers.id });
        await tx.insert(assetHandoverItems).values(input.items.map((item) => ({ handoverId: handover.id, ...item })));
        const locked = await tx
          .update(assets)
          .set({ pendingHandoverId: handover.id })
          .where(and(inArray(assets.id, assetIds), isNull(assets.pendingHandoverId)))
          .returning({ id: assets.id });
        if (locked.length !== assetIds.length) {
          throw new ActionError("CONFLICT", "Có tài sản vừa được đưa vào biên bản bàn giao khác");
        }
        return { id: handover.id, code, envelopeId: envelope.id };
      });
    } catch (error) {
      await cancelEnvelope(actorOf(ctx), envelope.id).catch(() => null);
      throw error;
    }
  });

export const cancelHandover = authedProcedure
  .createServerAction()
  .input(handoverIdInput)
  .handler(async ({ input, ctx }) => {
    const [handover] = await db
      .select()
      .from(assetHandovers)
      .where(and(eq(assetHandovers.id, input.handoverId), eq(assetHandovers.status, "PENDING")));
    if (!handover?.envelopeId) throw new ActionError("NOT_FOUND", "Không tìm thấy biên bản đang chờ ký");
    if (handover.createdById !== ctx.user.id) throw new ActionError("FORBIDDEN", "Chỉ người lập biên bản được hủy");
    await cancelEnvelope(actorOf(ctx), handover.envelopeId);
  });

export const changeAssetStatus = authedProcedure
  .createServerAction()
  .input(assetStatusInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    await db.transaction(async (tx) => {
      const [asset] = await tx.select().from(assets).where(eq(assets.id, input.assetId)).for("update");
      if (!asset) throw new ActionError("NOT_FOUND", "Không tìm thấy tài sản");
      if (asset.pendingHandoverId) throw new ActionError("CONFLICT", "Tài sản đang trong biên bản bàn giao chưa ký xong");
      if (asset.status === "DISPOSED") throw new ActionError("CONFLICT", "Tài sản đã thanh lý");
      if (asset.status === input.status) throw new ActionError("CONFLICT", "Tài sản đã ở trạng thái này");
      const releaseHolder = input.status !== "BROKEN";
      await tx
        .update(assets)
        .set({ status: input.status, ...(releaseHolder ? { holderUserId: null } : {}) })
        .where(eq(assets.id, asset.id));
      await tx.insert(assetEvents).values({
        assetId: asset.id,
        action: "STATUS_CHANGED",
        fromUserId: releaseHolder ? asset.holderUserId : null,
        actorId: ctx.user.id,
        note: `${asset.status} → ${input.status}: ${input.note}`,
      });
    });
  });
