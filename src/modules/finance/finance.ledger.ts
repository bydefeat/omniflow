import { and, eq, inArray, ne, sql } from "drizzle-orm";

import { recordAudit } from "@/modules/audit/audit.service";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import type { db } from "@/shared/libs/db.lib";
import { formatVnd, type Vnd } from "@/shared/libs/money.lib";

import { DEFAULT_FINANCE_SETTINGS, type FinanceKind, type FinanceSettings, LINK_ACTIVE_STATUSES } from "./finance.constant";
import { budgetLedger, budgets, financeSettings, financeTypeSettings, paymentVouchers, requestFinance } from "./finance.schema";
import { vnYear } from "./finance.service";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Actor = { id: string; name: string; email: string; roles: string[] };

export const SYSTEM_ACTOR: Actor = { id: "system", name: "Hệ thống", email: "system@omniflow.local", roles: [] };

export const vnd = (value: string | null | undefined): Vnd => (value == null ? 0n : BigInt(value));

export async function loadActor(tx: Pick<Tx, "select">, userId: string | null | undefined): Promise<Actor> {
  if (!userId) return SYSTEM_ACTOR;
  const [row] = await tx.select({ id: user.id, name: user.name, email: user.email, role: user.role }).from(user).where(eq(user.id, userId));
  if (!row) return SYSTEM_ACTOR;
  return { id: row.id, name: row.name, email: row.email, roles: (row.role ?? "").split(",").map((r) => r.trim()).filter(Boolean) };
}

export async function loadSettings(executor: Pick<Tx, "select">): Promise<FinanceSettings> {
  const rows = await executor.select().from(financeSettings);
  const merged: Record<string, unknown> = { ...DEFAULT_FINANCE_SETTINGS };
  for (const row of rows) if (row.key in merged) merged[row.key] = row.value;
  return merged as FinanceSettings;
}

export async function lockRequest(tx: Tx, requestId: string) {
  const [row] = await tx
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      status: requests.status,
      requesterId: requests.requesterId,
      requestTypeId: requests.requestTypeId,
      departmentId: requests.departmentId,
      submittedAt: requests.submittedAt,
      createdAt: requests.createdAt,
      subtotalAmount: requests.subtotalAmount,
      taxAmount: requests.taxAmount,
      totalAmount: requests.totalAmount,
      approvedAmount: requests.approvedAmount,
      payableAmount: requests.payableAmount,
      paidAmount: requests.paidAmount,
      paymentStatus: requests.paymentStatus,
    })
    .from(requests)
    .where(eq(requests.id, requestId))
    .for("update");
  if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn");
  return { ...row, status: String(row.status) };
}

export type LockedRequest = Awaited<ReturnType<typeof lockRequest>>;

export async function loadTypeSettings(tx: Pick<Tx, "select">, requestTypeId: string) {
  const [row] = await tx.select().from(financeTypeSettings).where(eq(financeTypeSettings.requestTypeId, requestTypeId));
  return row ? { ...row, kind: row.kind as FinanceKind } : null;
}

export async function loadRequestFinance(tx: Pick<Tx, "select">, requestId: string) {
  const [row] = await tx.select().from(requestFinance).where(eq(requestFinance.requestId, requestId));
  return row ?? null;
}

export async function ensureRequestFinance(tx: Tx, requestId: string) {
  await tx.insert(requestFinance).values({ requestId }).onConflictDoNothing();
  return (await loadRequestFinance(tx, requestId))!;
}

export async function itemTotals(tx: Pick<Tx, "select">, requestId: string) {
  const [row] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      subtotal: sql<string>`coalesce(sum(${requestItems.amount}), 0)::text`,
      tax: sql<string>`coalesce(sum(${requestItems.taxAmount}), 0)::text`,
      total: sql<string>`coalesce(sum(${requestItems.totalAmount}), 0)::text`,
      approved: sql<string>`coalesce(sum(coalesce(${requestItems.approvedTotalAmount}, ${requestItems.totalAmount})), 0)::text`,
    })
    .from(requestItems)
    .where(eq(requestItems.requestId, requestId));
  return { count: row.count, subtotal: vnd(row.subtotal), tax: vnd(row.tax), total: vnd(row.total), approved: vnd(row.approved) };
}

export async function reservedForRequest(tx: Pick<Tx, "select">, requestId: string) {
  const [row] = await tx
    .select({ reserved: sql<string>`coalesce(sum(${budgetLedger.reservedDelta}), 0)::text` })
    .from(budgetLedger)
    .where(eq(budgetLedger.requestId, requestId));
  return vnd(row.reserved);
}

export async function lockBudget(tx: Tx, budgetId: string) {
  const [row] = await tx.select().from(budgets).where(eq(budgets.id, budgetId)).for("update");
  if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy ngân sách");
  return { ...row, plan: vnd(row.planAmount), reserved: vnd(row.reservedAmount), consumed: vnd(row.consumedAmount) };
}

export async function findBudget(
  tx: Tx,
  key: { departmentId: string; year: number; categoryId: string },
  create: boolean,
) {
  const where = and(
    eq(budgets.departmentId, key.departmentId),
    eq(budgets.year, key.year),
    eq(budgets.categoryId, key.categoryId),
  );
  const [existing] = await tx.select({ id: budgets.id }).from(budgets).where(where);
  if (existing || !create) return existing?.id ?? null;
  await tx
    .insert(budgets)
    .values({ departmentId: key.departmentId, year: key.year, categoryId: key.categoryId })
    .onConflictDoNothing();
  const [created] = await tx.select({ id: budgets.id }).from(budgets).where(where);
  return created.id;
}

export async function resolveBudgetId(tx: Tx, request: LockedRequest, create: boolean) {
  const rf = await loadRequestFinance(tx, request.id);
  if (rf?.budgetId) return rf.budgetId;
  if (rf?.advanceRequestId) {
    const advance = await loadRequestFinance(tx, rf.advanceRequestId);
    if (advance?.budgetId) return advance.budgetId;
  }
  const sourceId = await purchaseSourceId(tx, request.id);
  if (sourceId) {
    const source = await loadRequestFinance(tx, sourceId);
    if (source?.budgetId) return source.budgetId;
  }
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type || !request.departmentId) return null;
  const year = vnYear(request.submittedAt ?? new Date());
  return findBudget(tx, { departmentId: request.departmentId, year, categoryId: type.expenseCategoryId }, create);
}

type Entry = {
  entryType: "PLAN" | "RESERVE" | "RELEASE" | "CONSUME" | "REFUND" | "REVERSAL";
  planDelta?: Vnd;
  reservedDelta?: Vnd;
  consumedDelta?: Vnd;
  requestId?: string | null;
  voucherId?: string | null;
  reversesId?: string | null;
  note: string;
  actorId: string | null;
};

export async function postEntry(tx: Tx, budgetId: string, entry: Entry) {
  const plan = entry.planDelta ?? 0n;
  const reserved = entry.reservedDelta ?? 0n;
  const consumed = entry.consumedDelta ?? 0n;
  const [row] = await tx
    .insert(budgetLedger)
    .values({
      budgetId,
      entryType: entry.entryType,
      planDelta: plan.toString(),
      reservedDelta: reserved.toString(),
      consumedDelta: consumed.toString(),
      requestId: entry.requestId ?? null,
      voucherId: entry.voucherId ?? null,
      reversesId: entry.reversesId ?? null,
      note: entry.note.slice(0, 500),
      actorId: entry.actorId === SYSTEM_ACTOR.id ? null : entry.actorId,
    })
    .returning({ id: budgetLedger.id });
  await tx
    .update(budgets)
    .set({
      planAmount: sql`${budgets.planAmount} + ${plan.toString()}::numeric`,
      reservedAmount: sql`${budgets.reservedAmount} + ${reserved.toString()}::numeric`,
      consumedAmount: sql`${budgets.consumedAmount} + ${consumed.toString()}::numeric`,
    })
    .where(eq(budgets.id, budgetId));
  return row.id;
}

export async function syncReservation(tx: Tx, request: LockedRequest, target: Vnd, actor: Actor, reason: string) {
  if (target < 0n) throw new ActionError("CONFLICT", "Số giữ chỗ ngân sách không được âm");
  const current = await reservedForRequest(tx, request.id);
  const budgetId = await resolveBudgetId(tx, request, target > 0n || current > 0n);
  if (!budgetId) return { before: current, after: current, budgetId: null };
  await ensureRequestFinance(tx, request.id);
  await tx.update(requestFinance).set({ budgetId }).where(eq(requestFinance.requestId, request.id));
  const budget = await lockBudget(tx, budgetId);
  const delta = target - current;
  if (delta > 0n && budget.plan - budget.reserved - budget.consumed < delta) {
    const type = await loadTypeSettings(tx, request.requestTypeId);
    if (type?.overBudgetPolicy === "BLOCK") {
      throw new ActionError("CONFLICT", "Ngân sách vừa được đơn khác sử dụng, không còn đủ cho đơn này. Vui lòng tải lại và kiểm tra.");
    }
  }
  if (delta !== 0n) {
    await postEntry(tx, budgetId, {
      entryType: delta > 0n ? "RESERVE" : "RELEASE",
      reservedDelta: delta,
      requestId: request.id,
      note: `${request.code ?? "Đơn nháp"}: ${reason}`,
      actorId: actor.id,
    });
    await recordAudit(tx, actor, {
      action: delta > 0n ? "BUDGET_RESERVED" : "BUDGET_RELEASED",
      targetType: "request",
      targetId: request.id,
      summary: `${request.code ?? request.id}: ${delta > 0n ? "giữ thêm" : "trả lại"} ${formatVnd(delta > 0n ? delta : -delta)} ngân sách (${reason})`,
      changes: { reserved: { from: current.toString(), to: target.toString() }, budgetId },
    });
  }
  return { before: current, after: target, budgetId };
}

export async function committedAmount(tx: Pick<Tx, "select">, requestId: string) {
  const [row] = await tx
    .select({
      payments: sql<string>`coalesce(sum(${paymentVouchers.amount}) filter (where ${paymentVouchers.kind} = 'PAYMENT' and ${paymentVouchers.status} <> 'VOIDED'), 0)::text`,
      reversals: sql<string>`coalesce(sum(${paymentVouchers.amount}) filter (where ${paymentVouchers.kind} = 'REVERSAL' and ${paymentVouchers.status} = 'CONFIRMED'), 0)::text`,
    })
    .from(paymentVouchers)
    .where(eq(paymentVouchers.requestId, requestId));
  return vnd(row.payments) - vnd(row.reversals);
}

export async function linkedClaims(tx: Pick<Tx, "select">, sourceId: string, excludeId?: string) {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(coalesce(${requests.approvedAmount}, ${requests.totalAmount})), 0)::text` })
    .from(requests)
    .where(
      and(
        eq(requests.sourceRequestId, sourceId),
        inArray(requests.status, [...LINK_ACTIVE_STATUSES]),
        excludeId ? ne(requests.id, excludeId) : undefined,
      ),
    );
  return vnd(row.total);
}

export async function purchaseSourceId(tx: Pick<Tx, "select">, requestId: string) {
  const [row] = await tx.select({ sourceId: requests.sourceRequestId }).from(requests).where(eq(requests.id, requestId));
  if (!row?.sourceId) return null;
  const [source] = await tx
    .select({ kind: financeTypeSettings.kind })
    .from(requests)
    .innerJoin(financeTypeSettings, eq(financeTypeSettings.requestTypeId, requests.requestTypeId))
    .where(eq(requests.id, row.sourceId));
  return source?.kind === "PURCHASE" ? row.sourceId : null;
}

async function heldByLinked(tx: Tx, sourceId: string) {
  const [row] = await tx
    .select({ held: sql<string>`coalesce(sum(${budgetLedger.reservedDelta} + ${budgetLedger.consumedDelta}), 0)::text` })
    .from(budgetLedger)
    .innerJoin(requests, eq(requests.id, budgetLedger.requestId))
    .where(eq(requests.sourceRequestId, sourceId));
  return vnd(row.held);
}

export async function sourceReservation(tx: Tx, requestId: string) {
  const sourceId = await purchaseSourceId(tx, requestId);
  return sourceId ? reservedForRequest(tx, sourceId) : 0n;
}

export async function syncLinkedReservation(tx: Tx, request: LockedRequest, target: Vnd, actor: Actor, reason: string) {
  const sourceId = await purchaseSourceId(tx, request.id);
  if (!sourceId) return syncReservation(tx, request, target, actor, reason);
  const source = await lockRequest(tx, sourceId);
  const free = async (extra: Vnd) => {
    const left = vnd(source.payableAmount) - vnd(source.paidAmount) - (await heldByLinked(tx, sourceId)) - extra;
    return left > 0n ? left : 0n;
  };
  const current = await reservedForRequest(tx, request.id);
  const label = request.code ?? "đề nghị thanh toán";
  if (target > current) {
    await syncReservation(tx, source, await free(target - current), actor, `chuyển giữ chỗ sang ${label} (${reason})`);
    return syncReservation(tx, request, target, actor, reason);
  }
  const result = await syncReservation(tx, request, target, actor, reason);
  await syncReservation(tx, source, await free(0n), actor, `nhận lại giữ chỗ từ ${label} (${reason})`);
  return result;
}
