import { createHash } from "node:crypto";

import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { getActorContext } from "@/modules/approvals/approvals.query";
import { approvals } from "@/modules/approvals/approvals.schema";
import { decideAct } from "@/modules/approvals/approvals.service";
import { recordAudit } from "@/modules/audit/audit.service";
import { notifyUsers, usersWithRoles } from "@/modules/notifications/notifications.service";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { decryptField, encryptField } from "@/shared/libs/field-crypto.lib";
import { computeLine, formatVnd, isVatRate, normalizeQuantity, parseVnd, type Vnd } from "@/shared/libs/money.lib";

import {
  APPROVED_STATUSES,
  BANK_CONSENT_TEXT,
  BUDGET_ADMIN_ROLES,
  EDITABLE_STATUSES,
  FINANCE_SETTING_DEFINITIONS,
  type FinanceSettings,
  type PostingLine,
  POSTING_SIDE_LABELS,
  type SignMethod,
  IN_REVIEW_STATUSES,
  ORGANIZATION,
  SENSITIVE_DATA_ROLES,
  VOUCHER_PREPARER_ROLES,
  VOUCHER_SERIES,
} from "./finance.constant";
import {
  type Actor,
  ensureRequestFinance,
  findBudget,
  itemTotals,
  loadRequestFinance,
  loadSettings,
  loadTypeSettings,
  lockBudget,
  committedAmount,
  linkedClaims,
  type LockedRequest,
  lockRequest,
  postEntry,
  reservedForRequest,
  resolveBudgetId,
  syncLinkedReservation,
  type Tx,
  vnd,
} from "./finance.ledger";
import { acceptanceOf } from "./finance.links";
import { voucherContentHash } from "./finance.journal";
import {
  advances,
  budgetLedger,
  expenseCategories,
  financeSettings,
  financeTypeSettings,
  itemReductions,
  payeeBankAccounts,
  paymentVouchers,
  requestFinance,
  requestInvoices,
  spendingAuthorizations,
  suppliers,
  voucherCounters,
  voucherReceipts,
} from "./finance.schema";
import {
  authorizationProblem,
  checkInvoice,
  defaultPostings,
  type InvoiceDraft,
  isChartAccount,
  postingProblem,
  reversePostings,
  voucherVat,
  normalizeInvoiceNumber,
  paymentStatusOf,
  pitWithholding,
  reductionProblem,
  segregationProblem,
  splitPurchaseWarning,
  voucherCode,
  isValidTaxCode,
  voucherInvoiceProblem,
  voucherMethodProblem,
  vnDate,
  vnYear,
} from "./finance.service";

const BANK_CONTEXT = "bank-account";

export const hasAnyRole = (actor: Actor, roles: readonly string[]) => roles.some((r) => actor.roles.includes(r));

function deny(message: string): never {
  throw new ActionError("FORBIDDEN", message);
}

function reject(message: string): never {
  throw new ActionError("UNPROCESSABLE_CONTENT", message);
}

function conflict(message: string): never {
  throw new ActionError("CONFLICT", message);
}

const statusIn = (status: string, list: string[]) => list.includes(status);

async function approverIdsOf(tx: Tx, requestId: string) {
  const rows = await tx
    .select({ actedById: approvals.actedById, onBehalfOfId: approvals.onBehalfOfId })
    .from(approvals)
    .where(and(eq(approvals.requestId, requestId), isNotNull(approvals.actedById)));
  return [...new Set(rows.flatMap((r) => [r.actedById, r.onBehalfOfId]).filter((v): v is string => Boolean(v)))];
}

export async function saveFinanceDetails(
  tx: Tx,
  actor: Actor,
  input: { requestId: string; settlementDueDate?: string | null; advanceRequestId?: string | null; supplierId?: string | null },
) {
  const request = await lockRequest(tx, input.requestId);
  if (request.requesterId !== actor.id) deny("Chỉ người làm đơn được sửa thông tin này");
  if (!statusIn(request.status, EDITABLE_STATUSES)) conflict("Đơn đã gửi, không sửa được thông tin tài chính");
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) reject("Loại đơn này không có thông tin tài chính");
  await ensureRequestFinance(tx, request.id);
  if (input.supplierId !== undefined && (type.kind === "PURCHASE" || type.kind === "PAYMENT")) {
    if (input.supplierId) {
      const [supplier] = await tx.select({ isActive: suppliers.isActive }).from(suppliers).where(eq(suppliers.id, input.supplierId));
      if (!supplier?.isActive) reject("Nhà cung cấp không tồn tại hoặc đã ngừng giao dịch");
    }
    await tx.update(requestFinance).set({ supplierId: input.supplierId }).where(eq(requestFinance.requestId, request.id));
  }
  if (type.kind === "ADVANCE") {
    await tx
      .update(requestFinance)
      .set({ settlementDueDate: input.settlementDueDate ?? null })
      .where(eq(requestFinance.requestId, request.id));
  }
  if (type.kind === "SETTLEMENT") {
    if (input.advanceRequestId) {
      const [advance] = await tx
        .select({ requesterId: advances.requesterId, status: advances.status })
        .from(advances)
        .where(eq(advances.requestId, input.advanceRequestId));
      if (!advance || advance.requesterId !== actor.id) reject("Khoản tạm ứng không phải của bạn");
      if (advance.status !== "OPEN") reject("Khoản tạm ứng đã tất toán");
    }
    try {
      await tx
        .update(requestFinance)
        .set({ advanceRequestId: input.advanceRequestId ?? null, linkVoidedAt: null })
        .where(eq(requestFinance.requestId, request.id));
    } catch (error) {
      if (pgErrorCode(error) === PG_ERRORS.UNIQUE) conflict("Khoản tạm ứng này đã có đơn hoàn ứng khác đang xử lý");
      throw error;
    }
  }
}

export type InvoiceInput = {
  requestId: string;
  templateCode: string;
  symbol: string;
  number: string;
  issueDate: string;
  sellerTaxCode: string;
  sellerName: string;
  buyerTaxCode: string | null;
  subtotalAmount: string;
  taxAmount: string;
  paymentMethod: "CASH" | "NON_CASH";
  relation: "ORIGINAL" | "REPLACEMENT" | "ADJUSTMENT";
  original: { templateCode: string; symbol: string; number: string } | null;
  attachmentId: string | null;
};

async function canManageInvoices(tx: Tx, actor: Actor, request: LockedRequest) {
  if (request.requesterId === actor.id && statusIn(request.status, EDITABLE_STATUSES)) return;
  if (
    hasAnyRole(actor, VOUCHER_PREPARER_ROLES) &&
    request.requesterId !== actor.id &&
    statusIn(request.status, APPROVED_STATUSES) &&
    request.paymentStatus !== "PAID"
  ) {
    const type = await loadTypeSettings(tx, request.requestTypeId);
    if (type?.kind === "PURCHASE") return;
  }
  deny("Bạn không được thêm hoặc hủy hóa đơn của đơn này ở trạng thái hiện tại");
}

async function findActiveInvoice(tx: Tx, identity: { sellerTaxCode: string; templateCode: string; symbol: string; number: string }) {
  const [row] = await tx
    .select({ id: requestInvoices.id, requestId: requestInvoices.requestId, code: requests.code, title: requests.title })
    .from(requestInvoices)
    .innerJoin(requests, eq(requests.id, requestInvoices.requestId))
    .where(
      and(
        eq(requestInvoices.sellerTaxCode, identity.sellerTaxCode),
        eq(requestInvoices.templateCode, identity.templateCode),
        eq(requestInvoices.symbol, identity.symbol),
        eq(requestInvoices.number, identity.number),
        isNull(requestInvoices.voidedAt),
      ),
    );
  return row ?? null;
}

const describeRequest = (row: { code: string | null; title: string }) => `${row.code ?? "đơn nháp"} (${row.title})`;

export async function addInvoice(tx: Tx, actor: Actor, input: InvoiceInput) {
  const request = await lockRequest(tx, input.requestId);
  await canManageInvoices(tx, actor, request);
  const settings = await loadSettings(tx);
  const number = normalizeInvoiceNumber(input.number) ?? input.number;
  const original = input.original && { ...input.original, number: normalizeInvoiceNumber(input.original.number) ?? input.original.number };
  const draft: InvoiceDraft = {
    templateCode: input.templateCode,
    symbol: input.symbol.trim().toUpperCase(),
    number,
    issueDate: input.issueDate,
    sellerTaxCode: input.sellerTaxCode.trim(),
    sellerName: input.sellerName.trim(),
    buyerTaxCode: input.buyerTaxCode?.trim() || null,
    subtotalAmount: parseVnd(input.subtotalAmount),
    taxAmount: parseVnd(input.taxAmount),
    paymentMethod: input.paymentMethod,
    relation: input.relation,
    original: original ? { ...original, symbol: original.symbol.trim().toUpperCase() } : null,
  };
  const check = checkInvoice(draft, {
    today: vnDate(),
    companyTaxCode: ORGANIZATION.taxCode,
    vatThreshold: parseVnd(settings.nonCashVatThreshold),
    citThreshold: parseVnd(settings.nonCashCitThreshold),
    blockCashAtThreshold: settings.blockCashInvoiceAtThreshold,
  });
  if (check.errors.length > 0) reject(check.errors.join(". "));

  const duplicate = await findActiveInvoice(tx, draft);
  if (duplicate) {
    conflict(`Hóa đơn ${draft.symbol} số ${draft.number} của MST ${draft.sellerTaxCode} đã dùng ở đơn ${describeRequest(duplicate)}`);
  }
  if (draft.relation === "REPLACEMENT" && draft.original) {
    const replaced = await findActiveInvoice(tx, { sellerTaxCode: draft.sellerTaxCode, ...draft.original });
    if (replaced) {
      conflict(`Hóa đơn gốc ${draft.original.symbol} số ${draft.original.number} đang được dùng ở đơn ${describeRequest(replaced)}; hủy hóa đơn gốc trước để không hạch toán trùng`);
    }
  }
  if (draft.relation === "ADJUSTMENT" && draft.original) {
    const adjusted = await findActiveInvoice(tx, { sellerTaxCode: draft.sellerTaxCode, ...draft.original });
    if (!adjusted || adjusted.requestId !== request.id) reject("Hóa đơn điều chỉnh phải đi cùng hóa đơn gốc trong cùng đơn");
  }
  if (draft.relation === "ORIGINAL") {
    const [replacement] = await tx
      .select({ code: requests.code, title: requests.title })
      .from(requestInvoices)
      .innerJoin(requests, eq(requests.id, requestInvoices.requestId))
      .where(
        and(
          eq(requestInvoices.relation, "REPLACEMENT"),
          eq(requestInvoices.sellerTaxCode, draft.sellerTaxCode),
          eq(requestInvoices.originalTemplateCode, draft.templateCode),
          eq(requestInvoices.originalSymbol, draft.symbol),
          eq(requestInvoices.originalNumber, draft.number),
          isNull(requestInvoices.voidedAt),
        ),
      );
    if (replacement) conflict(`Hóa đơn này đã bị thay thế bởi hóa đơn đang dùng ở đơn ${describeRequest(replacement)}`);
  }

  const total = draft.subtotalAmount + draft.taxAmount;
  const warnings = [...check.warnings];
  let vatNonDeductible = check.vatNonDeductible;
  let citNonDeductible = check.citNonDeductible;
  if (draft.paymentMethod === "CASH") {
    const [{ sameDay }] = await tx
      .select({ sameDay: sql<string>`coalesce(sum(${requestInvoices.totalAmount}), 0)::text` })
      .from(requestInvoices)
      .where(
        and(
          eq(requestInvoices.sellerTaxCode, draft.sellerTaxCode),
          eq(requestInvoices.issueDate, draft.issueDate),
          eq(requestInvoices.paymentMethod, "CASH"),
          isNull(requestInvoices.voidedAt),
        ),
      );
    const split = splitPurchaseWarning(vnd(sameDay) + total, parseVnd(settings.nonCashVatThreshold));
    if (split && !vatNonDeductible) {
      warnings.push(split);
      vatNonDeductible = true;
      citNonDeductible = true;
    }
  }

  let created: { id: string };
  try {
    [created] = await tx
      .insert(requestInvoices)
      .values({
        requestId: request.id,
        templateCode: draft.templateCode,
        symbol: draft.symbol,
        number: draft.number,
        issueDate: draft.issueDate,
        sellerTaxCode: draft.sellerTaxCode,
        sellerName: draft.sellerName,
        buyerTaxCode: draft.buyerTaxCode,
        subtotalAmount: draft.subtotalAmount.toString(),
        taxAmount: draft.taxAmount.toString(),
        totalAmount: total.toString(),
        paymentMethod: draft.paymentMethod,
        relation: draft.relation,
        originalTemplateCode: draft.original?.templateCode ?? null,
        originalSymbol: draft.original?.symbol ?? null,
        originalNumber: draft.original?.number ?? null,
        vatNonDeductible,
        citNonDeductible,
        warnings,
        attachmentId: input.attachmentId,
        createdById: actor.id,
      })
      .returning({ id: requestInvoices.id });
  } catch (error) {
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) conflict("Hóa đơn này vừa được dùng ở một đơn khác");
    throw error;
  }
  await recordAudit(tx, actor, {
    action: "INVOICE_ADDED",
    targetType: "invoice",
    targetId: created.id,
    summary: `${request.code ?? "Đơn nháp"}: thêm hóa đơn ${draft.templateCode}${draft.symbol} số ${draft.number} của ${draft.sellerName}, ${formatVnd(total)}`,
    changes: { sellerTaxCode: draft.sellerTaxCode, total: total.toString(), warnings },
  });
  return { id: created.id, warnings };
}

export async function removeInvoice(tx: Tx, actor: Actor, invoiceId: string, reason: string) {
  const [invoice] = await tx.select().from(requestInvoices).where(eq(requestInvoices.id, invoiceId));
  if (!invoice || invoice.voidedAt) throw new ActionError("NOT_FOUND", "Không tìm thấy hóa đơn");
  const request = await lockRequest(tx, invoice.requestId);
  await canManageInvoices(tx, actor, request);
  if (vnd(request.paidAmount) > 0n) conflict("Đơn đã có khoản chi, không hủy được hóa đơn");
  if (!request.code) {
    await tx.delete(requestInvoices).where(eq(requestInvoices.id, invoiceId));
    return;
  }
  if (!reason.trim()) reject("Ghi lý do hủy hóa đơn");
  await tx
    .update(requestInvoices)
    .set({ voidedAt: new Date(), voidReason: reason.trim().slice(0, 200) })
    .where(eq(requestInvoices.id, invoiceId));
  await recordAudit(tx, actor, {
    action: "INVOICE_VOIDED",
    targetType: "invoice",
    targetId: invoiceId,
    summary: `${request.code}: hủy hóa đơn ${invoice.symbol} số ${invoice.number}: ${reason.trim()}`,
  });
}

export async function verifyInvoice(
  tx: Tx,
  actor: Actor,
  input: { invoiceId: string; result: "VALID" | "INVALID"; note: string },
) {
  if (!hasAnyRole(actor, VOUCHER_PREPARER_ROLES)) deny("Chỉ kế toán ghi nhận kết quả tra cứu hóa đơn");
  const [invoice] = await tx.select().from(requestInvoices).where(eq(requestInvoices.id, input.invoiceId)).for("update");
  if (!invoice || invoice.voidedAt) throw new ActionError("NOT_FOUND", "Không tìm thấy hóa đơn");
  if (invoice.verifiedAt) conflict("Hóa đơn đã được ghi nhận kết quả tra cứu");
  if (input.result === "INVALID" && !input.note.trim()) reject("Ghi lý do hóa đơn không hợp lệ");
  await tx
    .update(requestInvoices)
    .set({ verifiedAt: new Date(), verifiedById: actor.id, verificationResult: input.result, verificationNote: input.note.trim() || null })
    .where(eq(requestInvoices.id, input.invoiceId));
  await recordAudit(tx, actor, {
    action: "INVOICE_VERIFIED",
    targetType: "invoice",
    targetId: input.invoiceId,
    summary: `Tra cứu hóa đơn ${invoice.symbol} số ${invoice.number} (MST ${invoice.sellerTaxCode}): ${input.result === "VALID" ? "hợp lệ" : "không hợp lệ"}`,
    changes: { result: input.result, note: input.note },
  });
}

export type ReductionLine = { itemId: string; approvedQuantity: string; approvedUnitPrice: string; reason: string };

export async function reduceApprovedItems(tx: Tx, actor: Actor, requestId: string, lines: ReductionLine[]) {
  if (lines.length === 0) reject("Chọn ít nhất một dòng để duyệt giảm");
  const request = await lockRequest(tx, requestId);
  if (!statusIn(request.status, IN_REVIEW_STATUSES)) conflict("Chỉ duyệt giảm khi đơn đang chờ duyệt");
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) reject("Loại đơn này không có số tiền để duyệt giảm");
  const waiting = await tx
    .select({ id: approvals.id, result: approvals.result, approverId: approvals.approverId, approverRole: approvals.approverRole })
    .from(approvals)
    .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "WAITING")))
    .for("update");
  const context = await getActorContext(actor.id);
  const turn = waiting
    .map((w) => ({ w, decision: decideAct({ ...w, requesterId: request.requesterId }, context.id, context.delegators.map((d) => d.id)) }))
    .find((x) => x.decision.allowed);
  if (!turn || !turn.decision.allowed) deny("Chỉ người đang giữ lượt duyệt đơn này được duyệt giảm");
  const onBehalfOfId = turn.decision.onBehalfOfId;

  const ids = lines.map((l) => l.itemId);
  if (new Set(ids).size !== ids.length) reject("Mỗi hạng mục chỉ xuất hiện một lần");
  const items = await tx
    .select()
    .from(requestItems)
    .where(and(eq(requestItems.requestId, requestId), inArray(requestItems.id, ids)))
    .orderBy(asc(requestItems.sortOrder))
    .for("update");
  if (items.length !== ids.length) throw new ActionError("NOT_FOUND", "Có hạng mục không thuộc đơn này");
  const before = await itemTotals(tx, requestId);
  const changes: Record<string, unknown>[] = [];
  for (const line of lines) {
    const item = items.find((i) => i.id === line.itemId)!;
    if (item.approvedQuantity == null || item.approvedUnitPrice == null) conflict("Đơn chưa được chốt số đề nghị");
    if (!isVatRate(item.vatRate)) conflict("Thuế suất của hạng mục không hợp lệ");
    let quantity: string;
    let unitPrice: Vnd;
    try {
      quantity = normalizeQuantity(line.approvedQuantity);
      unitPrice = parseVnd(line.approvedUnitPrice);
    } catch (error) {
      reject((error as Error).message);
    }
    const current = { quantity: item.approvedQuantity, unitPrice: vnd(item.approvedUnitPrice), vatRate: item.vatRate };
    const problem = reductionProblem(current, { quantity, unitPrice }, line.reason);
    if (problem) reject(`${item.name}: ${problem}`);
    const next = computeLine({ quantity, unitPrice, vatRate: item.vatRate });
    await tx
      .update(requestItems)
      .set({
        approvedQuantity: quantity,
        approvedUnitPrice: unitPrice.toString(),
        approvedAmount: next.amount.toString(),
        approvedTaxAmount: next.taxAmount.toString(),
        approvedTotalAmount: next.totalAmount.toString(),
        reductionReason: line.reason.trim().slice(0, 500),
      })
      .where(eq(requestItems.id, item.id));
    await tx.insert(itemReductions).values({
      requestId,
      itemId: item.id,
      itemName: item.name,
      approvalId: turn.w.id,
      actorId: actor.id,
      onBehalfOfId,
      fromQuantity: item.approvedQuantity,
      fromUnitPrice: item.approvedUnitPrice,
      fromTotal: item.approvedTotalAmount!,
      toQuantity: quantity,
      toUnitPrice: unitPrice.toString(),
      toTotal: next.totalAmount.toString(),
      reason: line.reason.trim().slice(0, 500),
    });
    changes.push({
      item: item.name,
      from: { quantity: item.approvedQuantity, unitPrice: item.approvedUnitPrice, total: item.approvedTotalAmount },
      to: { quantity, unitPrice: unitPrice.toString(), total: next.totalAmount.toString() },
      reason: line.reason.trim(),
    });
  }
  const after = await itemTotals(tx, requestId);
  await recordAudit(tx, actor, {
    action: "ITEMS_REDUCED",
    targetType: "request",
    targetId: requestId,
    summary: `${request.code}: duyệt giảm từ ${formatVnd(before.approved)} còn ${formatVnd(after.approved)}${onBehalfOfId ? " (duyệt thay)" : ""}`,
    changes: { approvedTotal: { from: before.approved.toString(), to: after.approved.toString() }, lines: changes },
  });
  const rf = await loadRequestFinance(tx, requestId);
  const advancePaid = rf?.advanceRequestId
    ? vnd((await tx.select({ paid: requests.paidAmount }).from(requests).where(eq(requests.id, rf.advanceRequestId)))[0]?.paid)
    : 0n;
  const target = type.kind === "SETTLEMENT" ? (after.approved > advancePaid ? after.approved - advancePaid : 0n) : after.approved;
  await syncLinkedReservation(tx, request, target, actor, "duyệt giảm");
  return { before: before.approved, after: after.approved };
}

const voucherHref = (id: string) => `/workspace/finance/vouchers/${id}`;

async function lockVoucher(tx: Tx, voucherId: string) {
  const [target] = await tx.select({ requestId: paymentVouchers.requestId }).from(paymentVouchers).where(eq(paymentVouchers.id, voucherId));
  if (!target) throw new ActionError("NOT_FOUND", "Không tìm thấy phiếu chi");
  const request = await lockRequest(tx, target.requestId);
  const [voucher] = await tx.select().from(paymentVouchers).where(eq(paymentVouchers.id, voucherId)).for("update");
  return { request, voucher };
}

async function nextVoucherNumber(tx: Tx, series: string, year: number) {
  const [counter] = await tx
    .insert(voucherCounters)
    .values({ series, year, lastNumber: 1 })
    .onConflictDoUpdate({
      target: [voucherCounters.series, voucherCounters.year],
      set: { lastNumber: sql`${voucherCounters.lastNumber} + 1` },
    })
    .returning({ lastNumber: voucherCounters.lastNumber });
  return counter.lastNumber;
}

export type VoucherInput = {
  requestId: string;
  method: "CASH" | "TRANSFER";
  payeeType: "EMPLOYEE" | "SUPPLIER" | "INDIVIDUAL";
  payeeName: string;
  payeeAddress: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  beneficiaryName: string | null;
  amount: string;
  description: string;
  attachedDocuments: number;
  postings?: PostingLine[] | null;
};

const describePostings = (lines: PostingLine[]) =>
  lines.map((l) => `${POSTING_SIDE_LABELS[l.side]} ${l.account} ${formatVnd(l.amount)}`).join("; ");

export async function prepareVoucher(tx: Tx, actor: Actor, input: VoucherInput) {
  if (!hasAnyRole(actor, VOUCHER_PREPARER_ROLES)) deny("Chỉ kế toán được lập phiếu chi");
  const request = await lockRequest(tx, input.requestId);
  if (!statusIn(request.status, APPROVED_STATUSES) || request.payableAmount == null) conflict("Đơn chưa được duyệt xong, chưa lập phiếu chi được");
  const problem = segregationProblem({
    stage: "PREPARE",
    actorId: actor.id,
    requesterId: request.requesterId,
    approverIds: await approverIdsOf(tx, request.id),
  });
  if (problem) deny(problem);
  const amount = parseVnd(input.amount);
  if (amount <= 0n) reject("Số tiền chi phải lớn hơn 0");
  const committed = await committedAmount(tx, request.id);
  const linked = await linkedClaims(tx, request.id);
  const remaining = vnd(request.payableAmount) - committed - linked;
  if (amount > remaining) {
    conflict(
      `Số tiền ${formatVnd(amount)} vượt số còn được lập phiếu ${formatVnd(remaining > 0n ? remaining : 0n)} (phải chi ${formatVnd(vnd(request.payableAmount))}${linked > 0n ? `, đã chuyển ${formatVnd(linked)} sang các đề nghị thanh toán lập từ đơn này` : ""})`,
    );
  }
  if (!input.payeeName.trim() || !input.description.trim()) reject("Phiếu chi phải có người nhận tiền và lý do chi");

  const invoices = await tx
    .select()
    .from(requestInvoices)
    .where(and(eq(requestInvoices.requestId, request.id), isNull(requestInvoices.voidedAt)));
  const unverified = invoices.filter((i) => i.verificationResult !== "VALID");
  if (unverified.length > 0) {
    conflict(`Còn ${unverified.length} hóa đơn chưa được tra cứu hợp lệ trên hoadondientu.gdt.gov.vn (${unverified.map((i) => `${i.symbol}-${i.number}`).join(", ")})`);
  }
  const settings = await loadSettings(tx);
  const methodProblem = voucherMethodProblem({
    method: input.method,
    payeeType: input.payeeType,
    amount: committed + amount,
    invoiceTotals: invoices.map((i) => vnd(i.totalAmount)),
    nonCashThreshold: parseVnd(settings.nonCashVatThreshold),
  });
  if (methodProblem) reject(methodProblem);
  const invoiceProblem = voucherInvoiceProblem({
    invoiceCount: invoices.length,
    invoiceTotal: invoices.reduce((sum, i) => sum + vnd(i.totalAmount), 0n),
    committedAfter: committed + amount,
  });
  if (invoiceProblem) conflict(invoiceProblem);

  let payeeUserId: string | null = null;
  let bankAccountId: string | null = null;
  let bank: { bankName: string; encrypted: string; last4: string; beneficiaryName: string } | null = null;
  if (input.payeeType === "EMPLOYEE") {
    payeeUserId = request.requesterId;
    const [requester] = await tx.select({ name: user.name }).from(user).where(eq(user.id, request.requesterId));
    if (input.payeeName.trim() !== requester.name) reject(`Người nhận tiền phải là người đề nghị (${requester.name})`);
    if (input.method === "TRANSFER") {
      const [account] = await tx
        .select()
        .from(payeeBankAccounts)
        .where(and(eq(payeeBankAccounts.userId, request.requesterId), isNull(payeeBankAccounts.revokedAt)));
      if (!account) reject("Người đề nghị chưa đăng ký tài khoản nhận tiền (kèm đồng ý xử lý dữ liệu)");
      bankAccountId = account.id;
      bank = { bankName: account.bankName, encrypted: account.accountNoEncrypted, last4: account.accountLast4, beneficiaryName: account.holderName };
    }
  } else if (input.method === "TRANSFER" && input.payeeType === "SUPPLIER" && !input.bankAccountNo?.trim()) {
    const rf = await loadRequestFinance(tx, request.id);
    const [supplier] = rf?.supplierId ? await tx.select().from(suppliers).where(eq(suppliers.id, rf.supplierId)) : [];
    if (!supplier?.bankAccountNoEncrypted) reject("Nhà cung cấp của đơn chưa khai báo tài khoản; nhập số tài khoản người thụ hưởng");
    if (input.payeeName.trim() !== supplier.name) reject(`Người nhận tiền phải là nhà cung cấp của đơn (${supplier.name})`);
    bank = {
      bankName: supplier.bankName!,
      encrypted: supplier.bankAccountNoEncrypted,
      last4: supplier.bankAccountLast4!,
      beneficiaryName: supplier.beneficiaryName!,
    };
  } else if (input.method === "TRANSFER") {
    const accountNo = (input.bankAccountNo ?? "").replace(/\s/g, "");
    if (!/^\d{6,20}$/.test(accountNo)) reject("Số tài khoản người thụ hưởng gồm 6 đến 20 chữ số");
    if (!input.bankName?.trim() || !input.beneficiaryName?.trim()) reject("Ủy nhiệm chi cần ngân hàng và tên người thụ hưởng");
    bank = {
      bankName: input.bankName.trim(),
      encrypted: encryptField(accountNo, BANK_CONTEXT),
      last4: accountNo.slice(-4),
      beneficiaryName: input.beneficiaryName.trim(),
    };
  }
  const today = vnDate();
  const pit = pitWithholding(input.payeeType, amount, {
    threshold: parseVnd(settings.pitCasualThreshold),
    ratePercent: settings.pitCasualRatePercent,
    validFrom: FINANCE_SETTING_DEFINITIONS.find((d) => d.key === "pitCasualThreshold")?.validFrom,
    today,
  });

  const acceptance = await acceptanceOf(tx, request.id);
  if (acceptance.file && !acceptance.confirmed) {
    conflict(`Biên bản nghiệm thu "${acceptance.file.fileName}" do người đề nghị tự đánh dấu, cần kế toán hoặc người duyệt đơn xác nhận trước khi lập phiếu chi`);
  }
  const type = await loadTypeSettings(tx, request.requestTypeId);
  if (!type) conflict("Loại đơn chưa cấu hình tài chính");
  const postings =
    input.postings ??
    defaultPostings({
      regime: settings.accountingRegime,
      kind: type.kind,
      payeeType: input.payeeType,
      method: input.method,
      amount,
      deductibleVat: voucherVat({
        committedBefore: committed,
        amount,
        invoiceTotal: invoices.reduce((sum, i) => sum + vnd(i.totalAmount), 0n),
        deductibleVat: invoices.filter((i) => !i.vatNonDeductible).reduce((sum, i) => sum + vnd(i.taxAmount), 0n),
      }),
      typeDebitAccount: type.debitAccount,
    });
  const postingIssue = postingProblem(postings, { regime: settings.accountingRegime, method: input.method, kind: "PAYMENT", amount });
  if (postingIssue) reject(postingIssue);

  const series = VOUCHER_SERIES[input.method];
  const year = vnYear();
  const number = await nextVoucherNumber(tx, series, year);
  const code = voucherCode(series, year, number);
  const [created] = await tx
    .insert(paymentVouchers)
    .values({
      requestId: request.id,
      requesterId: request.requesterId,
      series,
      year,
      number,
      code,
      method: input.method,
      payeeType: input.payeeType,
      payeeUserId,
      payeeName: input.payeeName.trim(),
      payeeAddress: input.payeeAddress?.trim() || null,
      bankAccountId,
      bankName: bank?.bankName ?? null,
      bankAccountNoEncrypted: bank?.encrypted ?? null,
      bankAccountLast4: bank?.last4 ?? null,
      beneficiaryName: bank?.beneficiaryName ?? null,
      amount: amount.toString(),
      pitWithholdingAmount: pit?.toString() ?? null,
      description: input.description.trim(),
      attachedDocuments: input.attachedDocuments,
      accountingRegime: settings.accountingRegime,
      accountingPolicyRef: settings.accountingPolicyRef || null,
      postings,
      preparedById: actor.id,
    })
    .returning({ id: paymentVouchers.id });
  await recordAudit(tx, actor, {
    action: "VOUCHER_PREPARED",
    targetType: "payment_voucher",
    targetId: created.id,
    summary: `Lập ${code} cho ${request.code}: ${formatVnd(amount)} trả ${input.payeeName.trim()}; định khoản ${describePostings(postings)}`,
    changes: { amount: amount.toString(), method: input.method, remainingBefore: remaining.toString(), postings },
  });
  await notifyUsers(
    tx,
    (await usersWithRoles(tx, ["chief_accountant", "ceo"])).filter((id) => id !== request.requesterId),
    { type: "APPROVAL_NEEDED", title: `Phiếu chi ${code} (${formatVnd(amount)}) chờ ký duyệt cho đơn ${request.code}`, href: voucherHref(created.id) },
    actor.id,
  );
  const warnings = pit ? [`Chi cho cá nhân vãng lai từ ngưỡng: dự kiến khấu trừ thuế TNCN ${formatVnd(pit)}`] : [];
  return { id: created.id, code, warnings };
}

async function activeAuthorization(tx: Tx, actorId: string, scope: "DIRECTOR" | "CHIEF_ACCOUNTANT", amount: Vnd) {
  const rows = await tx
    .select()
    .from(spendingAuthorizations)
    .where(and(eq(spendingAuthorizations.granteeId, actorId), eq(spendingAuthorizations.scope, scope)));
  const today = vnDate();
  let lastProblem = "Không có văn bản ủy quyền ký thay";
  for (const row of rows) {
    const problem = authorizationProblem(
      { scope: row.scope, maxAmount: vnd(row.maxAmount), validFrom: row.validFrom, validTo: row.validTo, revoked: row.revokedAt != null },
      { scope, amount, on: today },
    );
    if (!problem) return { id: row.id, documentNo: row.documentNo };
    lastProblem = `${problem} (UQ số ${row.documentNo})`;
  }
  deny(lastProblem);
}

export async function updateVoucherPostings(tx: Tx, actor: Actor, voucherId: string, postings: PostingLine[]) {
  const { voucher } = await lockVoucher(tx, voucherId);
  if (voucher.preparedById !== actor.id || !hasAnyRole(actor, VOUCHER_PREPARER_ROLES)) deny("Chỉ kế toán lập phiếu được sửa định khoản");
  if (voucher.status !== "DRAFT" || voucher.chiefSignedById || voucher.directorSignedById) conflict(`Phiếu ${voucher.code} đã có chữ ký, định khoản đã khóa`);
  const regime = voucher.accountingRegime === "TT133" ? "TT133" : "TT99";
  const problem = postingProblem(postings, { regime, method: voucher.method, kind: voucher.kind, amount: vnd(voucher.amount) });
  if (problem) reject(problem);
  await tx.update(paymentVouchers).set({ postings }).where(eq(paymentVouchers.id, voucherId));
  await recordAudit(tx, actor, {
    action: "VOUCHER_POSTINGS_CHANGED",
    targetType: "payment_voucher",
    targetId: voucherId,
    summary: `${voucher.code}: sửa định khoản thành ${describePostings(postings)}`,
    changes: { postings: { from: voucher.postings, to: postings } },
  });
}

export async function signVoucher(tx: Tx, actor: Actor, voucherId: string, slot: "CHIEF" | "DIRECTOR", method: SignMethod = "PASSWORD") {
  const { request, voucher } = await lockVoucher(tx, voucherId);
  if (voucher.status !== "DRAFT") conflict(`Phiếu ${voucher.code} không còn chờ ký`);
  const problem = segregationProblem({
    stage: "SIGN",
    actorId: actor.id,
    requesterId: request.requesterId,
    approverIds: [],
    preparedById: voucher.preparedById,
    signerIds: [voucher.chiefSignedById, voucher.directorSignedById].filter((v): v is string => Boolean(v)),
  });
  if (problem) deny(problem);
  const amount = vnd(voucher.amount);
  const now = new Date();
  let authorizationId: string | null = null;
  if (slot === "CHIEF") {
    if (voucher.chiefSignedById) conflict("Kế toán trưởng đã ký phiếu này");
    if (!actor.roles.includes("chief_accountant")) authorizationId = (await activeAuthorization(tx, actor.id, "CHIEF_ACCOUNTANT", amount)).id;
  } else {
    if (voucher.directorSignedById) conflict("Giám đốc đã ký phiếu này");
    if (!actor.roles.includes("ceo")) authorizationId = (await activeAuthorization(tx, actor.id, "DIRECTOR", amount)).id;
  }
  const otherSigned = slot === "CHIEF" ? voucher.directorSignedById : voucher.chiefSignedById;
  const contentHash = voucherContentHash(voucher);
  await tx
    .update(paymentVouchers)
    .set({
      ...(slot === "CHIEF"
        ? { chiefSignedById: actor.id, chiefSignedAt: now, chiefAuthorizationId: authorizationId, chiefSignMethod: method, chiefContentHash: contentHash }
        : { directorSignedById: actor.id, directorSignedAt: now, directorAuthorizationId: authorizationId, directorSignMethod: method, directorContentHash: contentHash }),
      status: otherSigned ? "APPROVED" : "DRAFT",
    })
    .where(eq(paymentVouchers.id, voucherId));
  await recordAudit(tx, actor, {
    action: "VOUCHER_SIGNED",
    targetType: "payment_voucher",
    targetId: voucherId,
    summary: `${voucher.code}: ${slot === "CHIEF" ? "Kế toán trưởng" : "Giám đốc"} ký duyệt chi ${formatVnd(amount)}${authorizationId ? " (ký thay theo ủy quyền)" : ""}, xác nhận bằng ${method === "PIN" ? "PIN chứng thư số" : "mật khẩu tài khoản"}`,
    changes: { slot, authorizationId, method, status: { from: voucher.status, to: otherSigned ? "APPROVED" : "DRAFT" } },
  });
  if (otherSigned) {
    const excluded = [request.requesterId, voucher.preparedById, otherSigned, actor.id];
    await notifyUsers(
      tx,
      (await usersWithRoles(tx, voucher.method === "CASH" ? ["cashier"] : ["cashier", "accountant"])).filter((id) => !excluded.includes(id)),
      { type: "APPROVAL_NEEDED", title: `Phiếu chi ${voucher.code} đủ chữ ký, chờ chi ${formatVnd(amount)} cho đơn ${request.code}`, href: voucherHref(voucherId) },
    );
  }
}

async function settleAdvance(tx: Tx, actor: Actor, advanceRequestId: string, settlementRequestId: string) {
  const now = new Date();
  const updated = await tx
    .update(advances)
    .set({ status: "SETTLED", settledAt: now, settledById: actor.id, settlementRequestId })
    .where(and(eq(advances.requestId, advanceRequestId), eq(advances.status, "OPEN")))
    .returning({ amount: advances.amount });
  if (updated.length === 0) conflict("Khoản tạm ứng đã được tất toán trước đó");
  await tx
    .update(requestFinance)
    .set({ settlementConfirmedAt: now, settlementConfirmedById: actor.id })
    .where(eq(requestFinance.requestId, settlementRequestId));
  await recordAudit(tx, actor, {
    action: "ADVANCE_SETTLED",
    targetType: "request",
    targetId: advanceRequestId,
    summary: `Tất toán khoản tạm ứng ${formatVnd(vnd(updated[0].amount))}`,
    changes: { settlementRequestId },
  });
}

export async function confirmVoucher(tx: Tx, actor: Actor, voucherId: string, bankReference: string | null) {
  const { request, voucher } = await lockVoucher(tx, voucherId);
  if (voucher.status !== "APPROVED") conflict(`Phiếu ${voucher.code} chưa đủ chữ ký Giám đốc và Kế toán trưởng, chưa được chi (Luật Kế toán Điều 19 khoản 3)`);
  const allowed = voucher.method === "CASH" ? actor.roles.includes("cashier") : hasAnyRole(actor, ["cashier", "accountant"]);
  if (!allowed) deny(voucher.method === "CASH" ? "Chỉ thủ quỹ được chi tiền mặt" : "Chỉ thủ quỹ hoặc kế toán thanh toán xác nhận chuyển khoản");
  const problem = segregationProblem({
    stage: "CONFIRM",
    actorId: actor.id,
    requesterId: request.requesterId,
    approverIds: [],
    preparedById: voucher.preparedById,
    signerIds: [voucher.chiefSignedById!, voucher.directorSignedById!],
  });
  if (problem) deny(problem);
  const reference = bankReference?.trim() || null;
  if (voucher.method === "TRANSFER" && !reference) reject("Nhập số ủy nhiệm chi hoặc mã giao dịch ngân hàng làm chứng từ thanh toán không dùng tiền mặt");

  const amount = vnd(voucher.amount);
  const payable = vnd(request.payableAmount);
  const paidBefore = vnd(request.paidAmount);
  const paidAfter = voucher.kind === "PAYMENT" ? paidBefore + amount : paidBefore - amount;
  if (paidAfter > payable) conflict(`Chi ${formatVnd(amount)} sẽ vượt số được duyệt chi: đã chi ${formatVnd(paidBefore)} / ${formatVnd(payable)}`);
  if (paidAfter < 0n) conflict("Số đã chi không thể âm");

  const now = new Date();
  await tx
    .update(paymentVouchers)
    .set({ status: "CONFIRMED", confirmedById: actor.id, confirmedAt: now, bankReference: reference })
    .where(eq(paymentVouchers.id, voucherId));
  const status = paymentStatusOf(payable, paidAfter);
  await tx.update(requests).set({ paidAmount: paidAfter.toString(), paymentStatus: status }).where(eq(requests.id, request.id));

  const budgetId = await resolveBudgetId(tx, request, false);
  if (!budgetId) conflict("Đơn chưa gắn ngân sách, không ghi sổ chi được");
  await lockBudget(tx, budgetId);
  if (voucher.kind === "PAYMENT") {
    const reserved = await reservedForRequest(tx, request.id);
    if (reserved < amount) conflict(`Giữ chỗ ngân sách của đơn (${formatVnd(reserved)}) nhỏ hơn số chi`);
    await postEntry(tx, budgetId, {
      entryType: "CONSUME",
      reservedDelta: -amount,
      consumedDelta: amount,
      requestId: request.id,
      voucherId,
      note: `${voucher.code}: chi ${request.code}`,
      actorId: actor.id,
    });
  } else {
    const [consumed] = await tx
      .select()
      .from(budgetLedger)
      .where(and(eq(budgetLedger.voucherId, voucher.reversesId!), eq(budgetLedger.entryType, "CONSUME")));
    if (!consumed) conflict("Không tìm thấy bút toán chi gốc để đảo");
    await postEntry(tx, consumed.budgetId, {
      entryType: "REVERSAL",
      reservedDelta: -vnd(consumed.reservedDelta),
      consumedDelta: -vnd(consumed.consumedDelta),
      requestId: request.id,
      voucherId,
      reversesId: consumed.id,
      note: `${voucher.code}: đảo bút toán chi ${request.code}`,
      actorId: actor.id,
    });
  }
  await recordAudit(tx, actor, {
    action: "VOUCHER_CONFIRMED",
    targetType: "payment_voucher",
    targetId: voucherId,
    summary: `${voucher.code}: ${voucher.kind === "PAYMENT" ? "đã chi" : "đã hủy chi"} ${formatVnd(amount)} cho ${request.code}`,
    changes: {
      paidAmount: { from: paidBefore.toString(), to: paidAfter.toString() },
      paymentStatus: { from: request.paymentStatus, to: status },
      bankReference: reference,
    },
  });

  if (voucher.kind === "PAYMENT") {
    await notifyUsers(tx, [request.requesterId], {
      type: "REQUEST_PROGRESS",
      title: `${request.code}: đã ${voucher.method === "CASH" ? "chi tiền mặt" : "chuyển khoản"} ${formatVnd(amount)} theo ${voucher.code}`,
      href: `/workspace/requests/${request.id}`,
    });
  }
  if (voucher.kind === "PAYMENT" && status === "PAID") {
    const rf = await loadRequestFinance(tx, request.id);
    if (rf?.advanceRequestId && !rf.linkVoidedAt && rf.settlementOutcome === "PAY_EXTRA") {
      await settleAdvance(tx, actor, rf.advanceRequestId, request.id);
    }
  }
  return { paidAmount: paidAfter, paymentStatus: status };
}

export async function voidVoucher(tx: Tx, actor: Actor, voucherId: string, reason: string) {
  const { request, voucher } = await lockVoucher(tx, voucherId);
  if (!["DRAFT", "APPROVED"].includes(voucher.status)) conflict("Phiếu đã chi; muốn hủy phải lập phiếu hủy chi (bút toán đảo)");
  if (voucher.preparedById !== actor.id && !actor.roles.includes("chief_accountant")) deny("Chỉ người lập hoặc kế toán trưởng được hủy phiếu");
  if (!reason.trim()) reject("Ghi lý do hủy phiếu");
  await tx
    .update(paymentVouchers)
    .set({ status: "VOIDED", voidedById: actor.id, voidedAt: new Date(), voidReason: reason.trim().slice(0, 500) })
    .where(eq(paymentVouchers.id, voucherId));
  await recordAudit(tx, actor, {
    action: "VOUCHER_VOIDED",
    targetType: "payment_voucher",
    targetId: voucherId,
    summary: `${voucher.code} (${request.code}) bị hủy trước khi chi: ${reason.trim()}`,
  });
}

export async function prepareReversal(tx: Tx, actor: Actor, voucherId: string, reason: string) {
  if (!hasAnyRole(actor, VOUCHER_PREPARER_ROLES)) deny("Chỉ kế toán được lập phiếu hủy chi");
  const { request, voucher } = await lockVoucher(tx, voucherId);
  if (voucher.kind !== "PAYMENT" || voucher.status !== "CONFIRMED") conflict("Chỉ lập phiếu hủy cho phiếu chi đã chi");
  if (!reason.trim()) reject("Ghi lý do hủy chi");
  if (actor.id === request.requesterId) deny("Người làm đơn không được lập phiếu hủy chi cho đơn của mình");
  const [existing] = await tx
    .select({ code: paymentVouchers.code })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.reversesId, voucherId), ne(paymentVouchers.status, "VOIDED")));
  if (existing) conflict(`Phiếu ${voucher.code} đã có phiếu hủy ${existing.code}`);
  const rf = await loadRequestFinance(tx, request.id);
  const [settled] = await tx
    .select({ requestId: advances.requestId })
    .from(advances)
    .where(
      and(
        eq(advances.status, "SETTLED"),
        or(eq(advances.requestId, request.id), rf?.advanceRequestId ? eq(advances.requestId, rf.advanceRequestId) : sql`false`),
      ),
    );
  if (settled) conflict("Khoản tạm ứng liên quan đã tất toán; không hủy chi được, hãy lập đơn điều chỉnh");
  const [settling] = await tx
    .select({ code: requests.code })
    .from(requestFinance)
    .innerJoin(requests, eq(requests.id, requestFinance.requestId))
    .where(
      and(
        eq(requestFinance.advanceRequestId, request.id),
        isNull(requestFinance.linkVoidedAt),
        sql`${requests.status}::text not in ('DRAFT', 'REJECTED', 'CANCELLED')`,
      ),
    )
    .limit(1);
  if (settling) conflict(`Khoản tạm ứng này đang được quyết toán ở đơn ${settling.code ?? "nháp"}; hủy hoặc hoàn tất quyết toán trước khi hủy chi`);
  const year = vnYear();
  const number = await nextVoucherNumber(tx, voucher.series, year);
  const code = voucherCode(voucher.series, year, number);
  const [created] = await tx
    .insert(paymentVouchers)
    .values({
      requestId: voucher.requestId,
      requesterId: voucher.requesterId,
      series: voucher.series,
      year,
      number,
      code,
      kind: "REVERSAL",
      reversesId: voucher.id,
      method: voucher.method,
      payeeType: voucher.payeeType,
      payeeUserId: voucher.payeeUserId,
      payeeName: voucher.payeeName,
      payeeAddress: voucher.payeeAddress,
      bankAccountId: voucher.bankAccountId,
      bankName: voucher.bankName,
      bankAccountNoEncrypted: voucher.bankAccountNoEncrypted,
      bankAccountLast4: voucher.bankAccountLast4,
      beneficiaryName: voucher.beneficiaryName,
      amount: voucher.amount,
      description: `Hủy chi theo phiếu ${voucher.code}: ${reason.trim()}`.slice(0, 500),
      attachedDocuments: 0,
      accountingRegime: voucher.accountingRegime,
      accountingPolicyRef: voucher.accountingPolicyRef,
      postings: voucher.postings ? reversePostings(voucher.postings) : null,
      preparedById: actor.id,
    })
    .returning({ id: paymentVouchers.id });
  await recordAudit(tx, actor, {
    action: "VOUCHER_PREPARED",
    targetType: "payment_voucher",
    targetId: created.id,
    summary: `Lập phiếu hủy chi ${code} đảo ${voucher.code} (${formatVnd(vnd(voucher.amount))}): ${reason.trim()}`,
  });
  return { id: created.id, code };
}

export async function acknowledgeReceipt(tx: Tx, actor: Actor, voucherId: string) {
  const [voucher] = await tx.select().from(paymentVouchers).where(eq(paymentVouchers.id, voucherId));
  if (!voucher || voucher.payeeUserId !== actor.id) deny("Chỉ người nhận tiền xác nhận được");
  if (voucher.status !== "CONFIRMED" || voucher.kind !== "PAYMENT") conflict("Phiếu chưa chi");
  try {
    await tx.insert(voucherReceipts).values({ voucherId, userId: actor.id });
  } catch (error) {
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) conflict("Bạn đã xác nhận nhận tiền");
    throw error;
  }
  await recordAudit(tx, actor, {
    action: "VOUCHER_RECEIVED",
    targetType: "payment_voucher",
    targetId: voucherId,
    summary: `${voucher.code}: người nhận xác nhận đã nhận đủ ${formatVnd(vnd(voucher.amount))}`,
  });
}

export async function confirmSettlement(tx: Tx, actor: Actor, settlementRequestId: string, receivedAmount: string | null) {
  if (!hasAnyRole(actor, ["accountant", "chief_accountant", "cashier"])) deny("Chỉ kế toán hoặc thủ quỹ xác nhận quyết toán");
  const request = await lockRequest(tx, settlementRequestId);
  if (actor.id === request.requesterId) deny("Người làm đơn không tự xác nhận quyết toán");
  const rf = await loadRequestFinance(tx, settlementRequestId);
  if (!rf?.advanceRequestId || !rf.settlementOutcome || rf.settlementDifference == null) conflict("Đơn hoàn ứng chưa được duyệt xong");
  if (rf.settlementConfirmedAt) conflict("Đã xác nhận quyết toán");
  if (rf.settlementOutcome === "PAY_EXTRA") conflict("Phần chênh công ty chi bù được tất toán khi phiếu chi đã chi đủ");
  const difference = vnd(rf.settlementDifference);
  if (rf.settlementOutcome === "REFUND") {
    const received = receivedAmount == null ? -1n : parseVnd(receivedAmount);
    if (received !== -difference) reject(`Phải thu lại đúng ${formatVnd(-difference)}`);
    const advance = await lockRequest(tx, rf.advanceRequestId);
    const budgetId = await resolveBudgetId(tx, advance, false);
    if (!budgetId) conflict("Khoản tạm ứng chưa gắn ngân sách");
    await lockBudget(tx, budgetId);
    await postEntry(tx, budgetId, {
      entryType: "REFUND",
      consumedDelta: difference,
      requestId: settlementRequestId,
      note: `${request.code}: thu lại tạm ứng thừa của ${advance.code}`,
      actorId: actor.id,
    });
    await tx
      .update(requestFinance)
      .set({ refundReceivedAmount: received.toString() })
      .where(eq(requestFinance.requestId, settlementRequestId));
  }
  await settleAdvance(tx, actor, rf.advanceRequestId, settlementRequestId);
}

export async function setBudgetPlan(
  tx: Tx,
  actor: Actor,
  input: { departmentId: string; year: number; categoryId: string; planAmount: string; note: string },
) {
  if (!hasAnyRole(actor, BUDGET_ADMIN_ROLES)) deny("Bạn không có quyền lập dự toán");
  if (!input.note.trim()) reject("Ghi căn cứ điều chỉnh dự toán");
  const target = parseVnd(input.planAmount);
  if (target < 0n) reject("Dự toán không được âm");
  const budgetId = (await findBudget(tx, input, true))!;
  const budget = await lockBudget(tx, budgetId);
  const delta = target - budget.plan;
  if (delta === 0n) return;
  await postEntry(tx, budgetId, { entryType: "PLAN", planDelta: delta, note: input.note.trim(), actorId: actor.id });
  await recordAudit(tx, actor, {
    action: "BUDGET_PLAN_CHANGED",
    targetType: "budget",
    targetId: budgetId,
    summary: `Dự toán ${input.year}: ${formatVnd(budget.plan)} → ${formatVnd(target)} (${input.note.trim()})`,
    changes: { planAmount: { from: budget.plan.toString(), to: target.toString() } },
  });
}

export async function saveExpenseCategory(tx: Tx, actor: Actor, input: { id?: string; code: string; name: string; isActive: boolean }) {
  if (!hasAnyRole(actor, BUDGET_ADMIN_ROLES)) deny("Bạn không có quyền sửa khoản mục chi");
  const values = { code: input.code.trim().toUpperCase(), name: input.name.trim(), isActive: input.isActive };
  try {
    const [row] = input.id
      ? await tx.update(expenseCategories).set(values).where(eq(expenseCategories.id, input.id)).returning({ id: expenseCategories.id })
      : await tx.insert(expenseCategories).values(values).returning({ id: expenseCategories.id });
    await recordAudit(tx, actor, {
      action: "EXPENSE_CATEGORY_SAVED",
      targetType: "expense_category",
      targetId: row.id,
      summary: `Khoản mục ${values.code} – ${values.name}${values.isActive ? "" : " (ngừng dùng)"}`,
    });
  } catch (error) {
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) conflict("Mã khoản mục đã tồn tại");
    throw error;
  }
}

export async function saveTypeSettings(
  tx: Tx,
  actor: Actor,
  input: {
    requestTypeId: string;
    kind: "PAYMENT" | "PURCHASE" | "ADVANCE" | "SETTLEMENT" | null;
    expenseCategoryId: string;
    overBudgetPolicy: "BLOCK" | "REQUIRE_CEO";
    requireInvoices: boolean;
    minAttachments: number;
    debitAccount?: string | null;
  },
) {
  if (!actor.roles.includes("admin")) deny("Chỉ quản trị viên cấu hình loại đơn");
  if (input.debitAccount) {
    const regime = (await loadSettings(tx)).accountingRegime;
    if (!isChartAccount(regime, input.debitAccount)) reject(`Tài khoản ${input.debitAccount} không có trong danh mục tài khoản ${regime}`);
  }
  if (input.kind === null) {
    await tx.delete(financeTypeSettings).where(eq(financeTypeSettings.requestTypeId, input.requestTypeId));
  } else {
    const values = {
      kind: input.kind,
      expenseCategoryId: input.expenseCategoryId,
      overBudgetPolicy: input.overBudgetPolicy,
      requireInvoices: input.kind === "PAYMENT" || input.kind === "SETTLEMENT" ? true : input.requireInvoices,
      minAttachments: input.minAttachments,
      ...(input.debitAccount !== undefined ? { debitAccount: input.debitAccount || null } : {}),
    };
    await tx
      .insert(financeTypeSettings)
      .values({ requestTypeId: input.requestTypeId, ...values })
      .onConflictDoUpdate({ target: financeTypeSettings.requestTypeId, set: values });
  }
  await recordAudit(tx, actor, {
    action: "FINANCE_TYPE_SETTING_SAVED",
    targetType: "request_type",
    targetId: input.requestTypeId,
    summary: input.kind ? `Cấu hình tài chính loại đơn: ${input.kind}` : "Bỏ cấu hình tài chính loại đơn",
    changes: input,
  });
}

export async function saveFinanceSetting(tx: Tx, actor: Actor, key: keyof FinanceSettings, value: unknown) {
  if (!actor.roles.includes("admin")) deny("Chỉ quản trị viên sửa cấu hình tài chính");
  const before = (await loadSettings(tx))[key];
  await tx
    .insert(financeSettings)
    .values({ key, value, updatedById: actor.id })
    .onConflictDoUpdate({ target: financeSettings.key, set: { value, updatedById: actor.id, updatedAt: new Date() } });
  await recordAudit(tx, actor, {
    action: "FINANCE_SETTING_CHANGED",
    targetType: "finance_setting",
    targetId: key,
    summary: `Sửa cấu hình ${key}`,
    changes: { [key]: { from: before, to: value } },
  });
}

export async function grantAuthorization(
  tx: Tx,
  actor: Actor,
  input: {
    scope: "DIRECTOR" | "CHIEF_ACCOUNTANT";
    grantorId: string;
    granteeId: string;
    maxAmount: string;
    validFrom: string;
    validTo: string;
    documentNo: string;
    documentDate: string;
  },
) {
  if (!actor.roles.includes("admin")) deny("Chỉ quản trị viên ghi nhận văn bản ủy quyền");
  const [grantor] = await tx.select({ role: user.role }).from(user).where(eq(user.id, input.grantorId));
  const needed = input.scope === "DIRECTOR" ? "ceo" : "chief_accountant";
  if (!grantor || !(grantor.role ?? "").split(",").includes(needed)) {
    reject(input.scope === "DIRECTOR" ? "Người ủy quyền phải là Giám đốc (vai trò Tổng giám đốc)" : "Người ủy quyền phải là Kế toán trưởng");
  }
  const [row] = await tx
    .insert(spendingAuthorizations)
    .values({ ...input, maxAmount: parseVnd(input.maxAmount).toString(), createdById: actor.id })
    .returning({ id: spendingAuthorizations.id });
  await recordAudit(tx, actor, {
    action: "AUTHORIZATION_GRANTED",
    targetType: "authorization",
    targetId: row.id,
    summary: `Ghi nhận ủy quyền ký ${input.scope === "DIRECTOR" ? "Giám đốc" : "Kế toán trưởng"} số ${input.documentNo}, hạn mức ${formatVnd(parseVnd(input.maxAmount))}, ${input.validFrom} → ${input.validTo}`,
    changes: input,
  });
}

export async function revokeAuthorization(tx: Tx, actor: Actor, id: string) {
  if (!actor.roles.includes("admin")) deny("Chỉ quản trị viên thu hồi ủy quyền");
  const updated = await tx
    .update(spendingAuthorizations)
    .set({ revokedAt: new Date(), revokedById: actor.id })
    .where(and(eq(spendingAuthorizations.id, id), isNull(spendingAuthorizations.revokedAt)))
    .returning({ documentNo: spendingAuthorizations.documentNo });
  if (updated.length === 0) throw new ActionError("NOT_FOUND", "Không tìm thấy ủy quyền còn hiệu lực");
  await recordAudit(tx, actor, {
    action: "AUTHORIZATION_REVOKED",
    targetType: "authorization",
    targetId: id,
    summary: `Thu hồi ủy quyền số ${updated[0].documentNo}`,
  });
}

export const consentHash = (text: string) => createHash("sha256").update(text).digest("hex");

export async function registerBankAccount(
  tx: Tx,
  actor: Actor,
  input: { bankName: string; holderName: string; accountNo: string; consent: boolean },
) {
  if (!input.consent) reject("Cần đồng ý xử lý dữ liệu tài khoản ngân hàng");
  const accountNo = input.accountNo.replace(/\s/g, "");
  if (!/^\d{6,20}$/.test(accountNo)) reject("Số tài khoản gồm 6 đến 20 chữ số");
  if (!input.bankName.trim() || !input.holderName.trim()) reject("Nhập ngân hàng và tên chủ tài khoản");
  const settings = await loadSettings(tx);
  await tx
    .update(payeeBankAccounts)
    .set({ revokedAt: new Date() })
    .where(and(eq(payeeBankAccounts.userId, actor.id), isNull(payeeBankAccounts.revokedAt)));
  const [row] = await tx
    .insert(payeeBankAccounts)
    .values({
      userId: actor.id,
      bankName: input.bankName.trim(),
      holderName: input.holderName.trim().toUpperCase(),
      accountNoEncrypted: encryptField(accountNo, BANK_CONTEXT),
      accountLast4: accountNo.slice(-4),
      consentVersion: settings.bankConsentVersion,
      consentTextSha256: consentHash(BANK_CONSENT_TEXT),
      consentAt: new Date(),
    })
    .returning({ id: payeeBankAccounts.id });
  await recordAudit(tx, actor, {
    action: "BANK_ACCOUNT_REGISTERED",
    targetType: "bank_account",
    targetId: row.id,
    summary: `Đăng ký tài khoản nhận tiền ****${accountNo.slice(-4)} tại ${input.bankName.trim()}, đồng ý phiên bản ${settings.bankConsentVersion}`,
  });
}

export async function revokeBankAccount(tx: Tx, actor: Actor) {
  const updated = await tx
    .update(payeeBankAccounts)
    .set({ revokedAt: new Date() })
    .where(and(eq(payeeBankAccounts.userId, actor.id), isNull(payeeBankAccounts.revokedAt)))
    .returning({ id: payeeBankAccounts.id });
  if (updated.length === 0) throw new ActionError("NOT_FOUND", "Bạn chưa có tài khoản nhận tiền");
  await recordAudit(tx, actor, {
    action: "BANK_ACCOUNT_REVOKED",
    targetType: "bank_account",
    targetId: updated[0].id,
    summary: "Thu hồi đồng ý và tài khoản nhận tiền",
  });
}

export async function revealVoucherAccount(tx: Tx, actor: Actor, voucherId: string) {
  if (!hasAnyRole(actor, SENSITIVE_DATA_ROLES)) deny("Bạn không được xem đầy đủ số tài khoản");
  const [voucher] = await tx
    .select({ code: paymentVouchers.code, encrypted: paymentVouchers.bankAccountNoEncrypted })
    .from(paymentVouchers)
    .where(eq(paymentVouchers.id, voucherId));
  if (!voucher?.encrypted) throw new ActionError("NOT_FOUND", "Phiếu không có số tài khoản");
  await recordAudit(tx, actor, {
    action: "SENSITIVE_DATA_VIEWED",
    targetType: "payment_voucher",
    targetId: voucherId,
    summary: `Xem đầy đủ số tài khoản người thụ hưởng của ${voucher.code}`,
  });
  return decryptField(voucher.encrypted, BANK_CONTEXT);
}

export function decryptAccountForPrint(encrypted: string | null) {
  return encrypted ? decryptField(encrypted, BANK_CONTEXT) : null;
}

export const SUPPLIER_EDITOR_ROLES = [...VOUCHER_PREPARER_ROLES, "admin"] as const;

export async function saveSupplier(
  tx: Tx,
  actor: Actor,
  input: {
    id?: string;
    taxCode: string;
    name: string;
    address: string | null;
    bankName: string | null;
    bankAccountNo: string | null;
    beneficiaryName: string | null;
    isActive: boolean;
  },
) {
  if (!hasAnyRole(actor, SUPPLIER_EDITOR_ROLES)) deny("Chỉ kế toán được sửa danh mục nhà cung cấp (người mua hàng không tự sửa tài khoản người nhận tiền)");
  const taxCode = input.taxCode.trim();
  if (!isValidTaxCode(taxCode)) reject("Mã số thuế không hợp lệ (sai số kiểm tra)");
  const accountNo = input.bankAccountNo?.replace(/\s/g, "") || null;
  if (accountNo && !/^\d{6,20}$/.test(accountNo)) reject("Số tài khoản gồm 6 đến 20 chữ số");
  if (accountNo && (!input.bankName?.trim() || !input.beneficiaryName?.trim())) reject("Nhập ngân hàng và tên người thụ hưởng kèm số tài khoản");
  const values = {
    taxCode,
    name: input.name.trim(),
    address: input.address?.trim() || null,
    bankName: input.bankName?.trim() || null,
    beneficiaryName: input.beneficiaryName?.trim().toUpperCase() || null,
    isActive: input.isActive,
    ...(accountNo ? { bankAccountNoEncrypted: encryptField(accountNo, BANK_CONTEXT), bankAccountLast4: accountNo.slice(-4) } : {}),
  };
  try {
    const [row] = input.id
      ? await tx.update(suppliers).set(values).where(eq(suppliers.id, input.id)).returning({ id: suppliers.id })
      : await tx.insert(suppliers).values({ ...values, createdById: actor.id }).returning({ id: suppliers.id });
    if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy nhà cung cấp");
    await recordAudit(tx, actor, {
      action: "SUPPLIER_SAVED",
      targetType: "supplier",
      targetId: row.id,
      summary: `${input.id ? "Sửa" : "Thêm"} nhà cung cấp ${values.name} (MST ${taxCode})${accountNo ? `, tài khoản ****${accountNo.slice(-4)}` : ""}`,
    });
    return row;
  } catch (error) {
    if (pgErrorCode(error) === PG_ERRORS.UNIQUE) conflict(`Đã có nhà cung cấp mã số thuế ${taxCode}`);
    throw error;
  }
}
