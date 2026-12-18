"use server";

import { and, eq, gt, gte, inArray, isNull, like, lt, ne, sql } from "drizzle-orm";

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
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { cancelEnvelope, createEnvelope } from "@/modules/signing/signing.service";
import { user } from "@/modules/users/users.schema";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { formatVnd } from "@/shared/libs/money.lib";
import { db } from "@/shared/libs/db.lib";
import { parseRoles } from "@/shared/libs/role.lib";

import { ASSET_BUY_TYPE, ASSET_STATUS_META, COUNT_RESULT_META, DIRECTOR_ROLES } from "./assets.constant";
import { renderDisposalPdf, renderHandoverPdf, renderInventoryPdf } from "./assets.pdf";
import { canPostDepreciation, depreciableOf, isAssetManager } from "./assets.query";
import {
  assetDepreciationLines,
  assetDepreciationRuns,
  assetDisposals,
  assetEvents,
  assetHandoverItems,
  assetHandovers,
  assetInventories,
  assetInventoryLines,
  assets,
} from "./assets.schema";
import {
  classifyAsset,
  countDiscrepancy,
  depreciationFor,
  formatAssetCode,
  formatHandoverCode,
  formatSequenceCode,
  nextSequence,
  periodCharge,
  residualAt,
  unitsAvailable,
} from "./assets.service";
import {
  assetStatusInput,
  disposalDecisionInput,
  disposalIdInput,
  disposalInput,
  handoverIdInput,
  handoverInput,
  inventoryIdInput,
  inventoryInput,
  inventoryLineInput,
  periodInput,
  recordAssetsInput,
} from "./assets.validation";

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
    await assertNoOpenDisposal(assetIds);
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
      if (input.status === "DISPOSED" && asset.assetClass === "FIXED_ASSET") {
        throw new ActionError("PRECONDITION_FAILED", "TSCĐ phải thanh lý qua Ban thanh lý và quyết định của Tổng giám đốc");
      }
      await assertNoOpenDisposal([asset.id], tx);
      const releaseHolder = input.status !== "BROKEN";
      await tx
        .update(assets)
        .set({
          status: input.status,
          ...(releaseHolder ? { holderUserId: null } : {}),
          ...(input.status === "DISPOSED" ? { disposedAt: vietnamToday() } : {}),
        })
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

async function assertNoOpenDisposal(assetIds: string[], executor: Tx | typeof db = db) {
  const [open] = await executor
    .select({ code: assetDisposals.code })
    .from(assetDisposals)
    .where(and(inArray(assetDisposals.assetId, assetIds), inArray(assetDisposals.status, ["SIGNING", "SIGNED"])))
    .limit(1);
  if (open) throw new ActionError("CONFLICT", `Tài sản đang trong hồ sơ thanh lý ${open.code}`);
}

async function lockedRun(tx: Tx, period: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`depreciation:${period}`}))`);
  const [run] = await tx.select().from(assetDepreciationRuns).where(eq(assetDepreciationRuns.period, period)).for("update");
  return run;
}

async function refreshRun(tx: Tx, period: string, actorId: string, existing: typeof assetDepreciationRuns.$inferSelect | undefined) {
  const [pending] = await tx
    .select({ period: assetDepreciationRuns.period })
    .from(assetDepreciationRuns)
    .where(and(lt(assetDepreciationRuns.period, period), ne(assetDepreciationRuns.status, "POSTED")))
    .limit(1);
  if (pending) throw new ActionError("PRECONDITION_FAILED", `Kỳ ${pending.period} chưa khóa sổ; khóa sổ theo thứ tự từng kỳ`);
  const [later] = await tx
    .select({ period: assetDepreciationRuns.period })
    .from(assetDepreciationRuns)
    .where(and(gt(assetDepreciationRuns.period, period), eq(assetDepreciationRuns.status, "POSTED")))
    .limit(1);
  if (later) throw new ActionError("PRECONDITION_FAILED", `Đã khóa sổ kỳ ${later.period}; không tính lại kỳ trước đó`);
  const posted = await tx
    .select({ assetId: assetDepreciationLines.assetId, amount: sql<string>`sum(${assetDepreciationLines.amount})::text` })
    .from(assetDepreciationLines)
    .innerJoin(assetDepreciationRuns, eq(assetDepreciationRuns.id, assetDepreciationLines.runId))
    .where(and(eq(assetDepreciationRuns.status, "POSTED"), lt(assetDepreciationRuns.period, period)))
    .groupBy(assetDepreciationLines.assetId);
  const postedBefore = new Map(posted.map((row) => [row.assetId, BigInt(row.amount)]));
  const [first] = await tx
    .select({ period: sql<string | null>`min(${assetDepreciationRuns.period})` })
    .from(assetDepreciationRuns)
    .where(and(eq(assetDepreciationRuns.status, "POSTED"), lt(assetDepreciationRuns.period, period)));
  const rows = await tx.select().from(assets);
  const lines = rows
    .map((asset) => ({
      assetId: asset.id,
      ...periodCharge(depreciableOf(asset), period, { sum: postedBefore.get(asset.id) ?? 0n, firstPeriod: first?.period ?? null }),
    }))
    .filter((line) => line.amount > 0n);
  const total = lines.reduce((sum, line) => sum + line.amount, 0n);
  const [run] = existing
    ? await tx
        .update(assetDepreciationRuns)
        .set({ totalAmount: total.toString(), assetCount: lines.length, createdById: actorId })
        .where(eq(assetDepreciationRuns.id, existing.id))
        .returning({ id: assetDepreciationRuns.id })
    : await tx
        .insert(assetDepreciationRuns)
        .values({ period, totalAmount: total.toString(), assetCount: lines.length, createdById: actorId })
        .returning({ id: assetDepreciationRuns.id });
  await tx.delete(assetDepreciationLines).where(eq(assetDepreciationLines.runId, run.id));
  if (lines.length) {
    await tx.insert(assetDepreciationLines).values(
      lines.map((line) => ({
        runId: run.id,
        assetId: line.assetId,
        amount: line.amount.toString(),
        accumulated: line.accumulated.toString(),
        remaining: line.remaining.toString(),
      })),
    );
  }
  return { id: run.id, total, count: lines.length };
}

export const runDepreciation = authedProcedure
  .createServerAction()
  .input(periodInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    if (input.period > vietnamToday().slice(0, 7)) throw new ActionError("UNPROCESSABLE_CONTENT", "Chưa đến kỳ khấu hao này");
    return db.transaction(async (tx) => {
      const existing = await lockedRun(tx, input.period);
      if (existing?.status === "POSTED") throw new ActionError("CONFLICT", `Kỳ ${input.period} đã khóa sổ, không tính lại được`);
      const run = await refreshRun(tx, input.period, ctx.user.id, existing);
      return { period: input.period, total: run.total.toString(), count: run.count };
    });
  });

export const postDepreciation = authedProcedure
  .createServerAction()
  .input(periodInput)
  .handler(async ({ input, ctx }) => {
    if (!canPostDepreciation(ctx.user.role)) throw new ActionError("FORBIDDEN", "Chỉ kế toán được khóa sổ khấu hao");
    await db.transaction(async (tx) => {
      const run = await lockedRun(tx, input.period);
      if (!run) throw new ActionError("NOT_FOUND", "Chưa tính khấu hao kỳ này");
      if (run.status === "POSTED") throw new ActionError("CONFLICT", "Kỳ này đã khóa sổ");
      await refreshRun(tx, input.period, run.createdById, run);
      await tx
        .update(assetDepreciationRuns)
        .set({ status: "POSTED", postedAt: new Date(), postedById: ctx.user.id })
        .where(eq(assetDepreciationRuns.id, run.id));
    });
  });

async function councilMembers(ids: string[]) {
  const rows = await db
    .select({ id: user.id, name: user.name, role: user.role, banned: user.banned })
    .from(user)
    .where(inArray(user.id, ids));
  if (rows.length !== ids.length || rows.some((r) => r.banned)) {
    throw new ActionError("UNPROCESSABLE_CONTENT", "Có thành viên hội đồng không tồn tại hoặc đã bị khóa");
  }
  return ids.map((id) => {
    const row = rows.find((r) => r.id === id)!;
    return { id, name: row.name, title: titleForRoles(row.role) };
  });
}

const councilSigners = (members: { id: string }[], prefix: string) =>
  members.map((m, i) => ({ userId: m.id, stepOrder: i + 1, mode: "DIRECT" as const, title: `${prefix} - ${i === 0 ? "Trưởng ban" : "Thành viên"}` }));

async function nextCode(sequence: string, prefix: string) {
  const [{ n }] = await db.execute<{ n: number }>(sql`select nextval(${sequence}::regclass)::int as n`);
  return formatSequenceCode(prefix, vietnamYear(), n);
}

export const createInventory = authedProcedure
  .createServerAction()
  .input(inventoryInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    if (input.countDate > vietnamToday()) throw new ActionError("UNPROCESSABLE_CONTENT", "Ngày kiểm kê không được ở tương lai");
    await councilMembers(input.councilIds);
    const rows = await db
      .select()
      .from(assets)
      .where(and(ne(assets.status, "DISPOSED"), input.departmentId ? eq(assets.departmentId, input.departmentId) : undefined));
    if (rows.length === 0) throw new ActionError("PRECONDITION_FAILED", "Không có tài sản nào trong phạm vi kiểm kê");
    const code = await nextCode("asset_inventory_seq", "KK");
    return db.transaction(async (tx) => {
      const [inventory] = await tx
        .insert(assetInventories)
        .values({ code, title: input.title, countDate: input.countDate, departmentId: input.departmentId, councilIds: input.councilIds, createdById: ctx.user.id })
        .returning({ id: assetInventories.id });
      await tx.insert(assetInventoryLines).values(
        rows.map((asset) => ({
          inventoryId: inventory.id,
          assetId: asset.id,
          bookStatus: asset.status,
          bookHolderId: asset.holderUserId,
          bookValue: depreciationFor(depreciableOf(asset), input.countDate.slice(0, 7)).remaining.toString(),
        })),
      );
      return { id: inventory.id, code };
    });
  });

async function loadInventory(ctx: Ctx, inventoryId: string) {
  const [inventory] = await db.select().from(assetInventories).where(eq(assetInventories.id, inventoryId));
  if (!inventory) throw new ActionError("NOT_FOUND", "Không tìm thấy phiên kiểm kê");
  if (!isAssetManager(ctx.user.role) && !inventory.councilIds.includes(ctx.user.id)) {
    throw new ActionError("FORBIDDEN", "Chỉ Ban kiểm kê hoặc bộ phận quản lý tài sản được ghi kết quả");
  }
  return inventory;
}

export const recordCountLine = authedProcedure
  .createServerAction()
  .input(inventoryLineInput)
  .handler(async ({ input, ctx }) => {
    const inventory = await loadInventory(ctx, input.inventoryId);
    if (inventory.status !== "COUNTING") throw new ActionError("CONFLICT", "Phiên kiểm kê đã chốt, không sửa kết quả được");
    const updated = await db
      .update(assetInventoryLines)
      .set({ result: input.result, condition: input.condition, note: input.note })
      .where(
        and(
          eq(assetInventoryLines.inventoryId, inventory.id),
          eq(assetInventoryLines.assetId, input.assetId),
          sql`exists (select 1 from ${assetInventories} where ${assetInventories.id} = ${inventory.id} and ${assetInventories.status} = 'COUNTING')`,
        ),
      )
      .returning({ assetId: assetInventoryLines.assetId });
    if (updated.length === 0) throw new ActionError("NOT_FOUND", "Tài sản không thuộc phiên kiểm kê đang mở");
  });

export const submitInventory = authedProcedure
  .createServerAction()
  .input(inventoryIdInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    const inventory = await loadInventory(ctx, input.inventoryId);
    if (inventory.status !== "COUNTING") throw new ActionError("CONFLICT", "Phiên kiểm kê không còn ở bước ghi kết quả");
    const lines = await db
      .select({ line: assetInventoryLines, code: assets.code, name: assets.name, cost: assets.cost, holder: user.name, department: departments.name })
      .from(assetInventoryLines)
      .innerJoin(assets, eq(assets.id, assetInventoryLines.assetId))
      .leftJoin(user, eq(user.id, assetInventoryLines.bookHolderId))
      .leftJoin(departments, eq(departments.id, assets.departmentId))
      .where(eq(assetInventoryLines.inventoryId, inventory.id))
      .orderBy(assets.code);
    const pending = lines.filter((l) => !l.line.result).length;
    if (pending > 0) throw new ActionError("PRECONDITION_FAILED", `Còn ${pending} tài sản chưa ghi kết quả kiểm kê`);
    const council = await councilMembers(inventory.councilIds);
    const [scope] = inventory.departmentId
      ? await db.select({ name: departments.name }).from(departments).where(eq(departments.id, inventory.departmentId))
      : [{ name: "toàn công ty" }];
    const count = (r: string) => lines.filter((l) => l.line.result === r).length;
    const pdf = await renderInventoryPdf({
      org: await getOrganization(db),
      code: inventory.code,
      title: inventory.title,
      countDate: new Date(`${inventory.countDate}T12:00:00+07:00`),
      scope: scope.name,
      council,
      lines: lines.map((l) => ({
        code: l.code,
        name: l.name,
        holder: [l.holder ?? "Kho", l.department].filter(Boolean).join(" · "),
        cost: l.cost,
        bookValue: l.line.bookValue,
        bookStatus: ASSET_STATUS_META[l.line.bookStatus].label,
        result: COUNT_RESULT_META[l.line.result!].label,
        condition: l.line.condition ?? "",
        discrepancy: countDiscrepancy({ result: l.line.result, bookStatus: l.line.bookStatus }) ?? "",
      })),
      summary: { total: lines.length, found: count("FOUND"), damaged: count("DAMAGED"), missing: count("MISSING") },
    });
    const envelope = await createEnvelope(actorOf(ctx), {
      title: `Biên bản kiểm kê tài sản ${inventory.code}`,
      note: inventory.title,
      file: new File([new Uint8Array(pdf)], `bien-ban-kiem-ke-${inventory.code}.pdf`, { type: "application/pdf" }),
      signers: councilSigners(council, "Ban kiểm kê"),
    });
    const updated = await db
      .update(assetInventories)
      .set({ status: "SIGNING", envelopeId: envelope.id })
      .where(and(eq(assetInventories.id, inventory.id), eq(assetInventories.status, "COUNTING")))
      .returning({ id: assetInventories.id });
    if (updated.length === 0) {
      await cancelEnvelope(actorOf(ctx), envelope.id).catch(() => null);
      throw new ActionError("CONFLICT", "Phiên kiểm kê vừa được người khác chốt");
    }
    return { envelopeId: envelope.id };
  });

export const cancelInventory = authedProcedure
  .createServerAction()
  .input(inventoryIdInput)
  .handler(async ({ input, ctx }) => {
    const inventory = await loadInventory(ctx, input.inventoryId);
    if (inventory.createdById !== ctx.user.id) throw new ActionError("FORBIDDEN", "Chỉ người lập phiên kiểm kê được hủy");
    if (inventory.status === "SIGNING" && inventory.envelopeId) await cancelEnvelope(actorOf(ctx), inventory.envelopeId);
    const updated = await db
      .update(assetInventories)
      .set({ status: "CANCELLED" })
      .where(and(eq(assetInventories.id, inventory.id), eq(assetInventories.status, "COUNTING")))
      .returning({ id: assetInventories.id });
    if (updated.length === 0) throw new ActionError("CONFLICT", "Phiên kiểm kê đã hoàn tất hoặc đã hủy");
  });

async function openDisposal(ctx: Ctx, input: { assetId: string; reason: string; method: string; councilIds: string[] }) {
  const [asset] = await db.select().from(assets).where(eq(assets.id, input.assetId));
  if (!asset) throw new ActionError("NOT_FOUND", "Không tìm thấy tài sản");
  if (asset.status === "DISPOSED") throw new ActionError("CONFLICT", "Tài sản đã thanh lý");
  if (asset.pendingHandoverId) throw new ActionError("CONFLICT", "Tài sản đang trong biên bản bàn giao chưa ký xong");
  await assertNoOpenDisposal([asset.id]);
  const council = await councilMembers(input.councilIds);
  const today = vietnamToday();
  const residual = residualAt(depreciableOf(asset), today);
  const code = await nextCode("asset_disposal_seq", "TL");
  const pdf = await renderDisposalPdf({
    org: await getOrganization(db),
    code,
    createdAt: new Date(),
    council,
    asset: {
      code: asset.code,
      name: asset.name,
      serial: asset.serial,
      category: asset.category,
      startDate: asset.purchaseDate,
      cost: asset.cost,
      usefulLifeMonths: asset.usefulLifeMonths,
    },
    accumulated: (BigInt(asset.cost) - residual).toString(),
    residual: residual.toString(),
    reason: input.reason,
    method: input.method,
  });
  const envelope = await createEnvelope(actorOf(ctx), {
    title: `Biên bản thanh lý tài sản ${code}`,
    note: `${asset.code} - ${asset.name}`,
    file: new File([new Uint8Array(pdf)], `bien-ban-thanh-ly-${code}.pdf`, { type: "application/pdf" }),
    signers: councilSigners(council, "Ban thanh lý"),
  });
  try {
    const [disposal] = await db
      .insert(assetDisposals)
      .values({
        code,
        assetId: asset.id,
        reason: input.reason,
        method: input.method,
        councilIds: input.councilIds,
        envelopeId: envelope.id,
        proposedResidual: residual.toString(),
        createdById: ctx.user.id,
      })
      .returning({ id: assetDisposals.id });
    return { id: disposal.id, code, envelopeId: envelope.id };
  } catch (error) {
    await cancelEnvelope(actorOf(ctx), envelope.id).catch(() => null);
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) throw new ActionError("CONFLICT", "Tài sản vừa được đưa vào hồ sơ thanh lý khác");
    throw error;
  }
}

export const proposeDisposal = authedProcedure
  .createServerAction()
  .input(disposalInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    return openDisposal(ctx, input);
  });

export const proposeMissingDisposals = authedProcedure
  .createServerAction()
  .input(inventoryIdInput)
  .handler(async ({ input, ctx }) => {
    requireManager(ctx);
    const [inventory] = await db.select().from(assetInventories).where(eq(assetInventories.id, input.inventoryId));
    if (!inventory) throw new ActionError("NOT_FOUND", "Không tìm thấy phiên kiểm kê");
    if (inventory.status !== "COMPLETED") throw new ActionError("CONFLICT", "Biên bản kiểm kê chưa được Ban kiểm kê ký đủ");
    const missing = await db
      .select({ assetId: assets.id, code: assets.code })
      .from(assetInventoryLines)
      .innerJoin(assets, eq(assets.id, assetInventoryLines.assetId))
      .where(
        and(
          eq(assetInventoryLines.inventoryId, inventory.id),
          eq(assetInventoryLines.result, "MISSING"),
          ne(assets.status, "DISPOSED"),
          isNull(assets.pendingHandoverId),
          sql`not exists (select 1 from ${assetDisposals} where ${assetDisposals.assetId} = ${assets.id} and ${assetDisposals.status} in ('SIGNING', 'SIGNED'))`,
        ),
      )
      .orderBy(assets.code);
    if (missing.length === 0) throw new ActionError("PRECONDITION_FAILED", "Không còn tài sản thiếu nào cần lập đề nghị xử lý");
    const created: string[] = [];
    for (const line of missing) {
      const disposal = await openDisposal(ctx, {
        assetId: line.assetId,
        reason: `Thiếu khi kiểm kê theo biên bản ${inventory.code} ngày ${inventory.countDate.split("-").reverse().join("/")}`,
        method: "Khác",
        councilIds: inventory.councilIds,
      });
      created.push(disposal.code);
    }
    return { codes: created };
  });

export const cancelDisposal = authedProcedure
  .createServerAction()
  .input(disposalIdInput)
  .handler(async ({ input, ctx }) => {
    const [disposal] = await db.select().from(assetDisposals).where(eq(assetDisposals.id, input.disposalId));
    if (!disposal) throw new ActionError("NOT_FOUND", "Không tìm thấy hồ sơ thanh lý");
    if (disposal.createdById !== ctx.user.id) throw new ActionError("FORBIDDEN", "Chỉ người lập hồ sơ thanh lý được hủy");
    if (disposal.status === "SIGNING" && disposal.envelopeId) {
      await cancelEnvelope(actorOf(ctx), disposal.envelopeId);
      return;
    }
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(assetDisposals)
        .set({ status: "CANCELLED" })
        .where(and(eq(assetDisposals.id, disposal.id), eq(assetDisposals.status, "SIGNED")))
        .returning({ id: assetDisposals.id });
      if (updated.length === 0) throw new ActionError("CONFLICT", "Hồ sơ thanh lý đã có quyết định hoặc đã hủy");
      if (disposal.decisionDocumentId) await cancelDecisionDocument(tx, disposal.decisionDocumentId, ctx.user.id, `Hủy hồ sơ thanh lý ${disposal.code}`);
    });
  });

export const decideDisposal = authedProcedure
  .createServerAction()
  .input(disposalDecisionInput)
  .handler(async ({ input, ctx }) => {
    if (!parseRoles(ctx.user.role).some((r) => (DIRECTOR_ROLES as readonly string[]).includes(r))) {
      throw new ActionError("FORBIDDEN", "Chỉ Tổng giám đốc quyết định thanh lý tài sản");
    }
    const today = vietnamToday();
    return db.transaction(async (tx) => {
      const [disposal] = await tx.select().from(assetDisposals).where(eq(assetDisposals.id, input.disposalId)).for("update");
      if (!disposal) throw new ActionError("NOT_FOUND", "Không tìm thấy hồ sơ thanh lý");
      if (disposal.status !== "SIGNED") throw new ActionError("CONFLICT", "Biên bản thanh lý chưa được Ban thanh lý ký đủ");
      if (disposal.decisionDocumentId && (await decisionDocumentLive(tx, disposal.decisionDocumentId))) {
        throw new ActionError("CONFLICT", "Đã lập dự thảo quyết định thanh lý, chờ ký và ban hành");
      }
      const [asset] = await tx.select().from(assets).where(eq(assets.id, disposal.assetId)).for("update");
      if (asset.status === "DISPOSED") throw new ActionError("CONFLICT", "Tài sản đã thanh lý");
      if (asset.pendingHandoverId) throw new ActionError("CONFLICT", "Tài sản đang trong biên bản bàn giao chưa ký xong");
      const [posted] = await tx
        .select({ period: assetDepreciationRuns.period })
        .from(assetDepreciationLines)
        .innerJoin(assetDepreciationRuns, eq(assetDepreciationRuns.id, assetDepreciationLines.runId))
        .where(
          and(
            eq(assetDepreciationLines.assetId, asset.id),
            eq(assetDepreciationRuns.status, "POSTED"),
            gte(assetDepreciationRuns.period, today.slice(0, 7)),
            gt(assetDepreciationLines.amount, "0"),
          ),
        )
        .limit(1);
      if (posted) throw new ActionError("CONFLICT", `Kỳ khấu hao ${posted.period} đã khóa sổ có trích cho tài sản này; chưa thể quyết định thanh lý`);
      const residual = residualAt(depreciableOf(asset), today);
      const org = await getOrganization(tx);
      const document = await createDecisionDocument(tx, {
        subject: `Về việc thanh lý tài sản ${asset.code} - ${asset.name}`,
        bases: [
          `Căn cứ Điều lệ tổ chức và hoạt động của ${org.name}`,
          `Căn cứ Quy chế quản lý tài sản của ${org.name}`,
          `Xét Biên bản thanh lý tài sản số ${disposal.code} đã được Ban thanh lý ký`,
        ],
        articles: [
          `Thanh lý tài sản ${asset.code} - ${asset.name}${asset.serial ? `, số hiệu ${asset.serial}` : ""}; nguyên giá ${formatVnd(asset.cost)}, giá trị còn lại tạm tính ${formatVnd(residual)}. Lý do: ${disposal.reason}. Hình thức thanh lý: ${disposal.method}.`,
          `Số tiền thu từ thanh lý dự kiến ${formatVnd(input.proceeds)}; chi phí thanh lý ${formatVnd(input.disposalCost)}. Bộ phận quản lý tài sản và Phòng Kế toán ghi giảm tài sản, thôi trích khấu hao từ ngày Quyết định có hiệu lực.`,
          "Quyết định này có hiệu lực kể từ ngày ký. Bộ phận Hành chính, Phòng Kế toán và các cá nhân có liên quan chịu trách nhiệm thi hành Quyết định này.",
        ],
        receivers: ["Như Điều 3", "Phòng Kế toán", "Lưu: VT"],
        signerId: ctx.user.id,
        comment: `Sinh từ hồ sơ thanh lý ${disposal.code}`,
      });
      await tx
        .update(assetDisposals)
        .set({ decisionDocumentId: document.id, decidedById: ctx.user.id, proceeds: input.proceeds, disposalCost: input.disposalCost })
        .where(eq(assetDisposals.id, disposal.id));
      return { documentId: document.id };
    });
  });
