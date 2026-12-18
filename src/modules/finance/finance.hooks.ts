import { and, count, eq, isNull, ne, sql } from "drizzle-orm";

import { recordAudit } from "@/modules/audit/audit.service";
import { attachments, requestItems, requests } from "@/modules/requests/requests.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { formatVnd, maxVnd, type Vnd } from "@/shared/libs/money.lib";

import { IN_REVIEW_STATUSES, VOIDING_CLOSE_REASONS } from "./finance.constant";
import {
  ensureRequestFinance,
  itemTotals,
  loadActor,
  lockBudget,
  loadRequestFinance,
  loadSettings,
  loadTypeSettings,
  type LockedRequest,
  lockRequest,
  reservedForRequest,
  resolveBudgetId,
  sourceReservation,
  syncLinkedReservation,
  type Tx,
  vnd,
} from "./finance.ledger";
import { validateLinked } from "./finance.links";
import { advances, budgets, expenseCategories, financeTypeSettings, itemReductions, requestFinance, requestInvoices } from "./finance.schema";
import {
  advanceDueDateProblem,
  advanceEligibilityProblem,
  budgetAvailability,
  invoiceComparison,
  invoiceTotalProblem,
  paymentStatusOf,
  reviewReservationTarget,
  settle,
  vatRateProblem,
  vnDate,
} from "./finance.service";

export type OverBudget = {
  budgetId: string | null;
  categoryName: string;
  required: Vnd;
  available: Vnd;
  over: boolean;
  overBy: Vnd;
  policy: "BLOCK" | "REQUIRE_CEO";
  requiresCeo: boolean;
  reason: string | null;
};

async function advancePaidFor(tx: Tx, advanceRequestId: string | null | undefined) {
  if (!advanceRequestId) return 0n;
  const [row] = await tx.select({ paid: requests.paidAmount }).from(requests).where(eq(requests.id, advanceRequestId));
  return vnd(row?.paid);
}

async function reviewTarget(tx: Tx, request: LockedRequest, kind: Parameters<typeof reviewReservationTarget>[0]) {
  const totals = await itemTotals(tx, request.id);
  const rf = await loadRequestFinance(tx, request.id);
  return reviewReservationTarget(kind, totals.approved, await advancePaidFor(tx, rf?.advanceRequestId));
}

export async function computeOverBudget(tx: Tx, requestId: string): Promise<OverBudget | null> {
  const request = await lockRequest(tx, requestId);
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) return null;
  const target = await reviewTarget(tx, request, type.kind);
  const need = target - (await reservedForRequest(tx, requestId));
  const required = need > 0n ? maxVnd(0n, need - (await sourceReservation(tx, requestId))) : need;
  const budgetId = await resolveBudgetId(tx, request, false);
  if (budgetId) await lockBudget(tx, budgetId);
  const [budget] = budgetId ? await tx.select().from(budgets).where(eq(budgets.id, budgetId)) : [];
  const [category] = await tx
    .select({ name: expenseCategories.name })
    .from(expenseCategories)
    .where(eq(expenseCategories.id, budget?.categoryId ?? type.expenseCategoryId));
  const availability = budgetAvailability(
    budget ? { plan: vnd(budget.planAmount), reserved: vnd(budget.reservedAmount), consumed: vnd(budget.consumedAmount) } : null,
    required,
  );
  const categoryName = category?.name ?? "";
  return {
    budgetId: budgetId ?? null,
    categoryName,
    required,
    ...availability,
    policy: type.overBudgetPolicy,
    requiresCeo: availability.over && type.overBudgetPolicy === "REQUIRE_CEO",
    reason: availability.over
      ? `Vượt ngân sách "${categoryName}": cần ${formatVnd(required)}, còn ${formatVnd(availability.available)}`
      : null,
  };
}

function fail(message: string): never {
  throw new ActionError("UNPROCESSABLE_CONTENT", message);
}

export async function beforeSubmitValidate(tx: Tx, requestId: string): Promise<{ warnings: string[] }> {
  const request = await lockRequest(tx, requestId);
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) return { warnings: [] };
  await validateLinked(tx, { id: request.id, requesterId: request.requesterId, kind: type.kind });
  const settings = await loadSettings(tx);
  const today = vnDate();
  const warnings: string[] = [];

  const totals = await itemTotals(tx, requestId);
  if (totals.count === 0) fail("Cần ít nhất một hạng mục chi tiết");
  if (
    vnd(request.subtotalAmount) !== totals.subtotal ||
    vnd(request.taxAmount) !== totals.tax ||
    vnd(request.totalAmount) !== totals.total
  ) {
    throw new ActionError("CONFLICT", "Tổng tiền đơn không khớp các hạng mục; hãy lưu lại đơn để hệ thống tính lại");
  }
  if (totals.total <= 0n) fail("Tổng tiền đề nghị phải lớn hơn 0");

  const invoices = await tx
    .select()
    .from(requestInvoices)
    .where(and(eq(requestInvoices.requestId, requestId), isNull(requestInvoices.voidedAt)));
  const rateDates = [today, ...invoices.map((i) => i.issueDate)];
  const rates = await tx.selectDistinct({ rate: requestItems.vatRate }).from(requestItems).where(eq(requestItems.requestId, requestId));
  for (const { rate } of rates) {
    const problems = rateDates.map((date) => vatRateProblem(rate, date, settings.vatRates));
    if (problems.every(Boolean)) fail(problems[0]!);
  }

  if (type.minAttachments > 0) {
    const [{ files }] = await tx
      .select({ files: count() })
      .from(attachments)
      .where(and(eq(attachments.requestId, requestId), isNull(attachments.removedAt)));
    if (files < type.minAttachments) fail(`Loại đơn này cần ít nhất ${type.minAttachments} tệp đính kèm (báo giá, chứng từ)`);
  }

  if (type.requireInvoices) {
    const problem = invoiceTotalProblem(
      invoices.map((i) => vnd(i.totalAmount)),
      totals.total,
    );
    if (problem) fail(problem);
  }
  const mismatch = invoiceComparison({
    invoiceTotal: invoices.reduce((sum, i) => sum + vnd(i.totalAmount), 0n),
    invoiceCount: invoices.length,
    proposed: totals.total,
    approved: null,
  });
  if (mismatch && !type.requireInvoices) warnings.push(mismatch);
  const flagged = invoices.filter((i) => i.vatNonDeductible || i.citNonDeductible);
  if (flagged.length > 0) {
    warnings.push(`${flagged.length} hóa đơn bị gắn cờ không được khấu trừ thuế hoặc không được tính chi phí được trừ`);
  }

  const rf = await loadRequestFinance(tx, requestId);
  if (type.kind === "ADVANCE") {
    const dueProblem = advanceDueDateProblem(rf?.settlementDueDate, today, settings.advanceSettlementDays);
    if (dueProblem) fail(dueProblem);
    const open = await tx
      .select({ code: requests.code, dueDate: advances.dueDate })
      .from(advances)
      .innerJoin(requests, eq(requests.id, advances.requestId))
      .where(and(eq(advances.requesterId, request.requesterId), eq(advances.status, "OPEN")));
    const inFlight = await tx
      .select({ code: requests.code })
      .from(requests)
      .innerJoin(financeTypeSettings, eq(financeTypeSettings.requestTypeId, requests.requestTypeId))
      .where(
        and(
          eq(requests.requesterId, request.requesterId),
          eq(financeTypeSettings.kind, "ADVANCE"),
          ne(requests.id, requestId),
          sql`${requests.status}::text in (${sql.join(
            IN_REVIEW_STATUSES.map((s) => sql`${s}`),
            sql`, `,
          )})`,
        ),
      );
    const problem = advanceEligibilityProblem({
      openAdvances: open.map((a) => ({
        code: a.code ?? "",
        dueDate: settings.advanceBlockIfOutstanding ? a.dueDate : "9999-12-31",
      })),
      inFlightAdvanceCodes: inFlight.map((r) => r.code ?? ""),
      today,
      maxOpen: settings.advanceMaxOpen,
    });
    if (problem) fail(problem);
  }

  if (type.kind === "SETTLEMENT") {
    if (!rf?.advanceRequestId || rf.linkVoidedAt) fail("Chọn khoản tạm ứng cần quyết toán");
    const [advance] = await tx
      .select({
        status: advances.status,
        requesterId: advances.requesterId,
        paymentStatus: requests.paymentStatus,
        code: requests.code,
      })
      .from(advances)
      .innerJoin(requests, eq(requests.id, advances.requestId))
      .where(eq(advances.requestId, rf.advanceRequestId));
    if (!advance || advance.requesterId !== request.requesterId) fail("Khoản tạm ứng không phải của bạn");
    if (advance.status !== "OPEN") fail(`Khoản tạm ứng ${advance.code} đã tất toán`);
    if (advance.paymentStatus !== "PAID") fail(`Khoản tạm ứng ${advance.code} chưa được chi đủ, chưa quyết toán được`);
  }

  const budget = await computeOverBudget(tx, requestId);
  if (budget?.over && budget.policy === "BLOCK") fail(`${budget.reason}. Loại đơn này không cho vượt ngân sách.`);
  if (budget?.requiresCeo) warnings.push(`${budget.reason}: lộ trình cần thêm bước Tổng giám đốc duyệt`);
  return { warnings };
}

async function freezeProposal(tx: Tx, requestId: string) {
  await tx
    .update(requestItems)
    .set({
      approvedQuantity: sql`${requestItems.quantity}`,
      approvedUnitPrice: sql`${requestItems.unitPrice}`,
      approvedAmount: sql`${requestItems.amount}`,
      approvedTaxAmount: sql`${requestItems.taxAmount}`,
      approvedTotalAmount: sql`${requestItems.totalAmount}`,
    })
    .where(and(eq(requestItems.requestId, requestId), isNull(requestItems.approvedQuantity)));
}

export async function onSubmitted(tx: Tx, requestId: string, actorId?: string) {
  const request = await lockRequest(tx, requestId);
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) return;
  await freezeProposal(tx, requestId);
  const actor = await loadActor(tx, actorId ?? request.requesterId);
  await syncLinkedReservation(tx, request, await reviewTarget(tx, request, type.kind), actor, "nộp đơn");
}

export async function onResubmitted(tx: Tx, requestId: string, actorId?: string) {
  const request = await lockRequest(tx, requestId);
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) return { requiresFullReview: false };
  const [[reduced], [edited]] = await Promise.all([
    tx.select({ id: itemReductions.id }).from(itemReductions).where(eq(itemReductions.requestId, requestId)).limit(1),
    tx
      .select({ id: requestItems.id })
      .from(requestItems)
      .where(and(eq(requestItems.requestId, requestId), isNull(requestItems.approvedQuantity)))
      .limit(1),
  ]);
  await freezeProposal(tx, requestId);
  const actor = await loadActor(tx, actorId ?? request.requesterId);
  await syncLinkedReservation(tx, request, await reviewTarget(tx, request, type.kind), actor, "trình lại sau khi sửa");
  return { requiresFullReview: Boolean(reduced && edited) };
}

export async function onFinalApproved(tx: Tx, requestId: string, actorId?: string) {
  const request = await lockRequest(tx, requestId);
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) return;
  if (request.approvedAmount != null) throw new ActionError("CONFLICT", "Đơn đã được chốt số tiền duyệt");
  const actor = await loadActor(tx, actorId);
  const approved = (await itemTotals(tx, requestId)).approved;
  let payable = approved;
  const rf = await ensureRequestFinance(tx, requestId);
  if (type.kind === "SETTLEMENT") {
    const advancePaid = await advancePaidFor(tx, rf.advanceRequestId);
    const outcome = settle(approved, advancePaid);
    payable = outcome.payable;
    await tx
      .update(requestFinance)
      .set({
        advancePaidAmount: advancePaid.toString(),
        settlementDifference: outcome.difference.toString(),
        settlementOutcome: outcome.outcome,
      })
      .where(eq(requestFinance.requestId, requestId));
  }
  await tx
    .update(requests)
    .set({
      approvedAmount: approved.toString(),
      payableAmount: payable.toString(),
      paymentStatus: paymentStatusOf(payable, 0n),
    })
    .where(eq(requests.id, requestId));
  await recordAudit(tx, actor, {
    action: "REQUEST_AMOUNT_APPROVED",
    targetType: "request",
    targetId: requestId,
    summary: `${request.code}: chốt số được duyệt ${formatVnd(approved)}, phải chi ${formatVnd(payable)} (đề nghị ${formatVnd(vnd(request.totalAmount))})`,
    changes: {
      approvedAmount: { from: null, to: approved.toString() },
      payableAmount: { from: null, to: payable.toString() },
    },
  });
  if (type.kind === "ADVANCE" && approved > 0n) {
    if (!rf.settlementDueDate) throw new ActionError("CONFLICT", "Đơn tạm ứng thiếu hạn hoàn ứng");
    await tx.insert(advances).values({
      requestId,
      requesterId: request.requesterId,
      amount: approved.toString(),
      dueDate: rf.settlementDueDate,
    });
    await recordAudit(tx, actor, {
      action: "ADVANCE_OPENED",
      targetType: "request",
      targetId: requestId,
      summary: `${request.code}: mở khoản tạm ứng ${formatVnd(approved)}, hạn hoàn ứng ${rf.settlementDueDate}`,
    });
  }
  await syncLinkedReservation(tx, { ...request, approvedAmount: approved.toString() }, payable, actor, "chốt số được duyệt");
}

export async function onClosed(tx: Tx, requestId: string, reason: string, actorId?: string) {
  const request = await lockRequest(tx, requestId);
  if (vnd(request.paidAmount) > 0n) {
    throw new ActionError("CONFLICT", `Đơn ${request.code} đã chi ${formatVnd(vnd(request.paidAmount))}; phải lập phiếu hủy chi trước`);
  }
  if (request.approvedAmount != null) throw new ActionError("CONFLICT", `Đơn ${request.code} đã chốt số tiền duyệt, không đóng được`);
  const actor = await loadActor(tx, actorId);
  const reserved = await reservedForRequest(tx, requestId);
  if (reserved !== 0n) await syncLinkedReservation(tx, request, 0n, actor, `đơn ${reason.toLowerCase()}`);
  if (!VOIDING_CLOSE_REASONS.includes(reason)) return;
  const voidReason = reason === "REJECTED" ? "Đơn bị từ chối" : "Đơn đã hủy";
  const voided = await tx
    .update(requestInvoices)
    .set({ voidedAt: new Date(), voidReason })
    .where(and(eq(requestInvoices.requestId, requestId), isNull(requestInvoices.voidedAt)))
    .returning({ id: requestInvoices.id, number: requestInvoices.number });
  if (voided.length > 0) {
    await recordAudit(tx, actor, {
      action: "INVOICE_VOIDED",
      targetType: "request",
      targetId: requestId,
      summary: `${request.code}: giải phóng ${voided.length} hóa đơn (${voidReason.toLowerCase()})`,
      changes: { invoices: voided.map((v) => v.number) },
    });
  }
  await tx
    .update(requestFinance)
    .set({ linkVoidedAt: new Date() })
    .where(and(eq(requestFinance.requestId, requestId), isNull(requestFinance.linkVoidedAt)));
}

