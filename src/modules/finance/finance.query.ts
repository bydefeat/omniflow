import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getActorContext } from "@/modules/approvals/approvals.query";
import { approvals } from "@/modules/approvals/approvals.schema";
import { decideAct } from "@/modules/approvals/approvals.service";
import { departments } from "@/modules/departments/departments.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { attachments, requestItems, requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { parseRoles } from "@/shared/libs/role.lib";

import { BUDGET_ADMIN_ROLES, FINANCE_ROLES, SENSITIVE_DATA_ROLES, VOUCHER_PREPARER_ROLES } from "./finance.constant";
import { contentSeals, journalLines, ledgerSummary, voucherContentHash } from "./finance.journal";
import { loadActor, loadSettings, loadTypeSettings, vnd } from "./finance.ledger";
import { acceptanceConfirmProblem, acceptanceOf, capOf, usedOf } from "./finance.links";
import {
  advances,
  budgetLedger,
  budgets,
  expenseCategories,
  financeTypeSettings,
  itemReductions,
  payeeBankAccounts,
  paymentVouchers,
  requestFinance,
  requestInvoices,
  spendingAuthorizations,
  suppliers,
  voucherReceipts,
} from "./finance.schema";
import { linkSourceProblem, linkTargetOf, maskAccount, vnDate, vnYear } from "./finance.service";

export async function getFinanceAccess(userId: string) {
  const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId));
  const roles = parseRoles(row?.role);
  const has = (list: readonly string[]) => list.some((r) => roles.includes(r));
  const today = vnDate();
  const grants = await db
    .select({ scope: spendingAuthorizations.scope })
    .from(spendingAuthorizations)
    .where(
      and(
        eq(spendingAuthorizations.granteeId, userId),
        isNull(spendingAuthorizations.revokedAt),
        sql`${spendingAuthorizations.validFrom} <= ${today}`,
        sql`${spendingAuthorizations.validTo} >= ${today}`,
      ),
    );
  const granted = (scope: string) => grants.some((g) => g.scope === scope);
  return {
    roles,
    canFinance: has(FINANCE_ROLES) || roles.includes("admin"),
    canPrepare: has(VOUCHER_PREPARER_ROLES),
    canSeeSensitive: has(SENSITIVE_DATA_ROLES),
    canBudget: has(BUDGET_ADMIN_ROLES),
    isChief: roles.includes("chief_accountant"),
    isCeo: roles.includes("ceo"),
    signsChief: roles.includes("chief_accountant") || granted("CHIEF_ACCOUNTANT"),
    signsDirector: roles.includes("ceo") || granted("DIRECTOR"),
    isCashier: roles.includes("cashier"),
    isAdmin: roles.includes("admin"),
  };
}

export type FinanceAccess = Awaited<ReturnType<typeof getFinanceAccess>>;

export async function canViewRequestFinance(userId: string, access: FinanceAccess, requestId: string) {
  if (access.canFinance) return true;
  const [own] = await db.select({ id: requests.id }).from(requests).where(and(eq(requests.id, requestId), eq(requests.requesterId, userId)));
  if (own) return true;
  const [assigned] = await db
    .select({ id: approvals.id })
    .from(approvals)
    .where(
      and(
        eq(approvals.requestId, requestId),
        or(eq(approvals.approverId, userId), eq(approvals.actedById, userId), access.roles.length ? inArray(approvals.approverRole, access.roles) : undefined),
      ),
    )
    .limit(1);
  return Boolean(assigned);
}

export async function getRequestFinancePanel(requestId: string) {
  const [head] = await db
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      status: requests.status,
      requesterId: requests.requesterId,
      requesterName: user.name,
      typeName: requestTypes.name,
      departmentName: departments.name,
      totalAmount: requests.totalAmount,
      approvedAmount: requests.approvedAmount,
      payableAmount: requests.payableAmount,
      paidAmount: requests.paidAmount,
      paymentStatus: requests.paymentStatus,
      kind: financeTypeSettings.kind,
      requireInvoices: financeTypeSettings.requireInvoices,
      overBudgetPolicy: financeTypeSettings.overBudgetPolicy,
      categoryName: expenseCategories.name,
    })
    .from(requests)
    .innerJoin(user, eq(user.id, requests.requesterId))
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .leftJoin(departments, eq(departments.id, requests.departmentId))
    .leftJoin(financeTypeSettings, eq(financeTypeSettings.requestTypeId, requests.requestTypeId))
    .leftJoin(expenseCategories, eq(expenseCategories.id, financeTypeSettings.expenseCategoryId))
    .where(eq(requests.id, requestId));
  if (!head || !head.kind) return null;

  const advanceRequest = alias(requests, "advance_request");
  const [finance] = await db
    .select({ rf: requestFinance, advanceCode: advanceRequest.code, advancePaid: advanceRequest.paidAmount })
    .from(requestFinance)
    .leftJoin(advanceRequest, eq(advanceRequest.id, requestFinance.advanceRequestId))
    .where(eq(requestFinance.requestId, requestId));

  const verifier = alias(user, "verifier");
  const [items, invoices, vouchers, reductions, budget, advance, ledger] = await Promise.all([
    db
      .select({
        id: requestItems.id,
        name: requestItems.name,
        unit: requestItems.unit,
        quantity: requestItems.quantity,
        unitPrice: requestItems.unitPrice,
        vatRate: requestItems.vatRate,
        totalAmount: requestItems.totalAmount,
        approvedQuantity: requestItems.approvedQuantity,
        approvedUnitPrice: requestItems.approvedUnitPrice,
        approvedTotalAmount: requestItems.approvedTotalAmount,
        reductionReason: requestItems.reductionReason,
      })
      .from(requestItems)
      .where(eq(requestItems.requestId, requestId))
      .orderBy(asc(requestItems.sortOrder)),
    db
      .select({
        id: requestInvoices.id,
        templateCode: requestInvoices.templateCode,
        symbol: requestInvoices.symbol,
        number: requestInvoices.number,
        issueDate: requestInvoices.issueDate,
        sellerTaxCode: requestInvoices.sellerTaxCode,
        sellerName: requestInvoices.sellerName,
        buyerTaxCode: requestInvoices.buyerTaxCode,
        subtotalAmount: requestInvoices.subtotalAmount,
        taxAmount: requestInvoices.taxAmount,
        totalAmount: requestInvoices.totalAmount,
        paymentMethod: requestInvoices.paymentMethod,
        relation: requestInvoices.relation,
        vatNonDeductible: requestInvoices.vatNonDeductible,
        citNonDeductible: requestInvoices.citNonDeductible,
        warnings: requestInvoices.warnings,
        verifiedAt: requestInvoices.verifiedAt,
        verifiedByName: verifier.name,
        verificationResult: requestInvoices.verificationResult,
        verificationNote: requestInvoices.verificationNote,
        voidedAt: requestInvoices.voidedAt,
        voidReason: requestInvoices.voidReason,
      })
      .from(requestInvoices)
      .leftJoin(verifier, eq(verifier.id, requestInvoices.verifiedById))
      .where(eq(requestInvoices.requestId, requestId))
      .orderBy(asc(requestInvoices.createdAt)),
    db
      .select({
        id: paymentVouchers.id,
        code: paymentVouchers.code,
        kind: paymentVouchers.kind,
        method: paymentVouchers.method,
        amount: paymentVouchers.amount,
        status: paymentVouchers.status,
        preparedAt: paymentVouchers.preparedAt,
        confirmedAt: paymentVouchers.confirmedAt,
      })
      .from(paymentVouchers)
      .where(eq(paymentVouchers.requestId, requestId))
      .orderBy(asc(paymentVouchers.preparedAt)),
    db
      .select({
        id: itemReductions.id,
        itemName: itemReductions.itemName,
        fromTotal: itemReductions.fromTotal,
        toTotal: itemReductions.toTotal,
        reason: itemReductions.reason,
        actorName: user.name,
        createdAt: itemReductions.createdAt,
      })
      .from(itemReductions)
      .innerJoin(user, eq(user.id, itemReductions.actorId))
      .where(eq(itemReductions.requestId, requestId))
      .orderBy(asc(itemReductions.createdAt)),
    finance?.rf.budgetId
      ? db
          .select({ plan: budgets.planAmount, reserved: budgets.reservedAmount, consumed: budgets.consumedAmount, year: budgets.year })
          .from(budgets)
          .where(eq(budgets.id, finance.rf.budgetId))
          .then((r) => r[0] ?? null)
      : null,
    db.select().from(advances).where(eq(advances.requestId, requestId)).then((r) => r[0] ?? null),
    db
      .select({ reserved: sql<string>`coalesce(sum(${budgetLedger.reservedDelta}), 0)::text` })
      .from(budgetLedger)
      .where(eq(budgetLedger.requestId, requestId))
      .then((r) => r[0].reserved),
  ]);

  return {
    ...head,
    settlementDueDate: finance?.rf.settlementDueDate ?? null,
    advanceRequestId: finance?.rf.linkVoidedAt ? null : (finance?.rf.advanceRequestId ?? null),
    advanceCode: finance?.advanceCode ?? null,
    settlementOutcome: finance?.rf.settlementOutcome ?? null,
    settlementDifference: finance?.rf.settlementDifference ?? null,
    settlementConfirmedAt: finance?.rf.settlementConfirmedAt ?? null,
    refundReceivedAmount: finance?.rf.refundReceivedAmount ?? null,
    reservedForRequest: ledger,
    items,
    invoices,
    vouchers,
    reductions,
    budget: budget && { ...budget, available: (vnd(budget.plan) - vnd(budget.reserved) - vnd(budget.consumed)).toString() },
    advance,
    supplierId: finance?.rf.supplierId ?? null,
  };
}

export type RequestFinancePanelData = NonNullable<Awaited<ReturnType<typeof getRequestFinancePanel>>>;

export async function hasFinanceSettings(requestTypeId: string) {
  const [row] = await db
    .select({ id: financeTypeSettings.requestTypeId })
    .from(financeTypeSettings)
    .where(eq(financeTypeSettings.requestTypeId, requestTypeId));
  return Boolean(row);
}

export async function listOpenAdvancesOf(userId: string) {
  return db
    .select({ requestId: advances.requestId, code: requests.code, title: requests.title, amount: advances.amount, dueDate: advances.dueDate })
    .from(advances)
    .innerJoin(requests, eq(requests.id, advances.requestId))
    .where(and(eq(advances.requesterId, userId), eq(advances.status, "OPEN")))
    .orderBy(asc(advances.dueDate));
}

const committedSql = sql<string>`coalesce((select sum(case when pv.kind = 'PAYMENT' then pv.amount else -pv.amount end)
  from payment_vouchers pv where pv.request_id = ${requests.id}
  and ((pv.kind = 'PAYMENT' and pv.status <> 'VOIDED') or (pv.kind = 'REVERSAL' and pv.status = 'CONFIRMED'))), 0)::text`;

const linkedSql = sql<string>`coalesce((select sum(coalesce(lr.approved_amount, lr.total_amount)) from requests lr
  where lr.source_request_id = ${requests.id} and lr.status in ('IN_REVIEW', 'RETURNED', 'APPROVED', 'COMPLETED')), 0)::text`;

export async function listPayables(viewerId: string) {
  return db
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      requesterName: user.name,
      departmentName: departments.name,
      kind: financeTypeSettings.kind,
      approvedAmount: requests.approvedAmount,
      payableAmount: requests.payableAmount,
      paidAmount: requests.paidAmount,
      committedAmount: committedSql,
      paymentStatus: requests.paymentStatus,
      completedAt: requests.completedAt,
      unverifiedInvoices: sql<number>`(select count(*) from request_invoices ri where ri.request_id = ${requests.id}
        and ri.voided_at is null and ri.verification_result is distinct from 'VALID')::int`,
      blockedReason: sql<string | null>`case
        when ${requests.requesterId} = ${viewerId} then 'Bạn là người làm đơn, không được tự lập phiếu chi'
        when exists (select 1 from approvals a where a.request_id = ${requests.id} and a.acted_by_id = ${viewerId} and a.result = 'APPROVED')
          then 'Bạn đã duyệt đơn này nên không được lập phiếu chi (tách bạch nhiệm vụ); nhờ kế toán khác lập'
        else null end`,
      linkedAmount: linkedSql,
      attachedDocuments: sql<number>`((select count(*) from attachments a where a.request_id = ${requests.id} and a.removed_at is null and a.comment_id is null)
        + (select count(*) from request_invoices ri where ri.request_id = ${requests.id} and ri.voided_at is null and ri.attachment_id is null))::int`,
      approvedLines: sql<string>`coalesce((select string_agg(ri.name || ' ' || replace(trim_scale(ri.approved_quantity)::text, '.', ',') || ' ' || ri.unit, '; ' order by ri.sort_order)
        from request_items ri where ri.request_id = ${requests.id} and ri.approved_quantity > 0), '')`,
      supplierName: suppliers.name,
      supplierAddress: suppliers.address,
      supplierBankName: suppliers.bankName,
      supplierBankLast4: suppliers.bankAccountLast4,
      supplierBeneficiary: suppliers.beneficiaryName,
      invoiceSeller: sql<string | null>`(select ri.seller_name from request_invoices ri where ri.request_id = ${requests.id} and ri.voided_at is null order by ri.created_at limit 1)`,
      typeDebitAccount: financeTypeSettings.debitAccount,
      invoiceTotal: sql<string>`coalesce((select sum(ri.total_amount) from request_invoices ri where ri.request_id = ${requests.id} and ri.voided_at is null), 0)::text`,
      deductibleVat: sql<string>`coalesce((select sum(ri.tax_amount) from request_invoices ri where ri.request_id = ${requests.id} and ri.voided_at is null and not ri.vat_non_deductible), 0)::text`,
      acceptancePending: sql<boolean>`(exists (select 1 from attachments a where a.request_id = ${requests.id} and a.is_acceptance_record and a.removed_at is null)
        and ${requestFinance.acceptanceConfirmedAt} is null
        and not exists (select 1 from signing_envelopes e where e.id = ${requestFinance.acceptanceEnvelopeId} and e.status = 'COMPLETED'))`,
    })
    .from(requests)
    .innerJoin(user, eq(user.id, requests.requesterId))
    .innerJoin(financeTypeSettings, eq(financeTypeSettings.requestTypeId, requests.requestTypeId))
    .leftJoin(departments, eq(departments.id, requests.departmentId))
    .leftJoin(requestFinance, eq(requestFinance.requestId, requests.id))
    .leftJoin(suppliers, eq(suppliers.id, requestFinance.supplierId))
    .where(inArray(requests.paymentStatus, ["UNPAID", "PARTIALLY_PAID"]))
    .orderBy(asc(requests.completedAt));
}

export type PayableRow = Awaited<ReturnType<typeof listPayables>>[number];

export async function getPayableRequest(requestId: string) {
  const [row] = await db
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      requesterName: user.name,
      payableAmount: requests.payableAmount,
      paidAmount: requests.paidAmount,
      committedAmount: committedSql,
      hasBankAccount: sql<boolean>`exists (select 1 from payee_bank_accounts b where b.user_id = ${requests.requesterId} and b.revoked_at is null)`,
    })
    .from(requests)
    .innerJoin(user, eq(user.id, requests.requesterId))
    .where(eq(requests.id, requestId));
  return row ?? null;
}

export async function listVouchers(filter: { status?: string; year?: number }) {
  const preparer = alias(user, "preparer");
  return db
    .select({
      id: paymentVouchers.id,
      code: paymentVouchers.code,
      kind: paymentVouchers.kind,
      method: paymentVouchers.method,
      payeeName: paymentVouchers.payeeName,
      amount: paymentVouchers.amount,
      status: paymentVouchers.status,
      requestCode: requests.code,
      preparedByName: preparer.name,
      preparedAt: paymentVouchers.preparedAt,
      chiefSigned: sql<boolean>`${paymentVouchers.chiefSignedById} is not null`,
      directorSigned: sql<boolean>`${paymentVouchers.directorSignedById} is not null`,
      confirmedAt: paymentVouchers.confirmedAt,
    })
    .from(paymentVouchers)
    .innerJoin(requests, eq(requests.id, paymentVouchers.requestId))
    .innerJoin(preparer, eq(preparer.id, paymentVouchers.preparedById))
    .where(
      and(
        filter.status ? eq(paymentVouchers.status, filter.status as "DRAFT") : undefined,
        eq(paymentVouchers.year, filter.year ?? vnYear()),
      ),
    )
    .orderBy(desc(paymentVouchers.series), desc(paymentVouchers.number));
}

export type VoucherRow = Awaited<ReturnType<typeof listVouchers>>[number];

export async function getVoucher(voucherId: string) {
  const preparer = alias(user, "preparer");
  const chief = alias(user, "chief");
  const director = alias(user, "director");
  const confirmer = alias(user, "confirmer");
  const voider = alias(user, "voider");
  const reversed = alias(paymentVouchers, "reversed");
  const [row] = await db
    .select({
      v: paymentVouchers,
      requestCode: requests.code,
      requestTitle: requests.title,
      requestPayable: requests.payableAmount,
      requestPaid: requests.paidAmount,
      preparerName: preparer.name,
      chiefName: chief.name,
      directorName: director.name,
      confirmerName: confirmer.name,
      voiderName: voider.name,
      reversedCode: reversed.code,
      receivedAt: voucherReceipts.acknowledgedAt,
    })
    .from(paymentVouchers)
    .innerJoin(requests, eq(requests.id, paymentVouchers.requestId))
    .innerJoin(preparer, eq(preparer.id, paymentVouchers.preparedById))
    .leftJoin(chief, eq(chief.id, paymentVouchers.chiefSignedById))
    .leftJoin(director, eq(director.id, paymentVouchers.directorSignedById))
    .leftJoin(confirmer, eq(confirmer.id, paymentVouchers.confirmedById))
    .leftJoin(voider, eq(voider.id, paymentVouchers.voidedById))
    .leftJoin(reversed, eq(reversed.id, paymentVouchers.reversesId))
    .leftJoin(voucherReceipts, eq(voucherReceipts.voucherId, paymentVouchers.id))
    .where(eq(paymentVouchers.id, voucherId));
  if (!row) return null;
  const { bankAccountNoEncrypted, ...voucher } = row.v;
  const [reversal] = await db
    .select({ id: paymentVouchers.id, code: paymentVouchers.code, status: paymentVouchers.status })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.reversesId, voucherId), ne(paymentVouchers.status, "VOIDED")));
  const contentHash = voucherContentHash(voucher);
  return {
    ...row,
    v: { ...voucher, hasAccount: Boolean(bankAccountNoEncrypted), maskedAccount: maskAccount(voucher.bankAccountLast4) },
    reversal: reversal ?? null,
    contentHash,
    seals: contentSeals(contentHash, [
      { slot: "Kế toán trưởng", hash: voucher.chiefContentHash },
      { slot: "Giám đốc", hash: voucher.directorContentHash },
    ]),
  };
}

export async function getGeneralLedger(filter: { period: string; account?: string }) {
  const rows = await db
    .select({
      id: paymentVouchers.id,
      code: paymentVouchers.code,
      description: paymentVouchers.description,
      confirmedAt: paymentVouchers.confirmedAt,
      postings: paymentVouchers.postings,
    })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.status, "CONFIRMED"), isNotNull(paymentVouchers.postings)));
  const vouchers = rows.map((r) => ({ ...r, date: vnDate(r.confirmedAt ?? new Date()) }));
  const summary = ledgerSummary(journalLines(vouchers, filter.account), filter.period);
  return {
    opening: summary.opening.toString(),
    debit: summary.debit.toString(),
    credit: summary.credit.toString(),
    closing: summary.closing.toString(),
    lines: summary.lines.map((l) => ({ ...l, amount: l.amount.toString() })),
  };
}

export type GeneralLedger = Awaited<ReturnType<typeof getGeneralLedger>>;
export type GeneralLedgerLine = GeneralLedger["lines"][number];

export type VoucherDetailData = NonNullable<Awaited<ReturnType<typeof getVoucher>>>;

export async function getBudgetReport(year: number) {
  return db
    .select({
      id: budgets.id,
      departmentId: budgets.departmentId,
      departmentName: departments.name,
      categoryId: budgets.categoryId,
      categoryName: expenseCategories.name,
      plan: budgets.planAmount,
      reserved: budgets.reservedAmount,
      consumed: budgets.consumedAmount,
      available: sql<string>`(${budgets.planAmount} - ${budgets.reservedAmount} - ${budgets.consumedAmount})::text`,
    })
    .from(budgets)
    .innerJoin(departments, eq(departments.id, budgets.departmentId))
    .innerJoin(expenseCategories, eq(expenseCategories.id, budgets.categoryId))
    .where(eq(budgets.year, year))
    .orderBy(asc(departments.name), asc(expenseCategories.name));
}

export type BudgetRow = Awaited<ReturnType<typeof getBudgetReport>>[number];

export async function listBudgetLedger(budgetId: string) {
  return db
    .select({
      id: budgetLedger.id,
      entryType: budgetLedger.entryType,
      planDelta: budgetLedger.planDelta,
      reservedDelta: budgetLedger.reservedDelta,
      consumedDelta: budgetLedger.consumedDelta,
      note: budgetLedger.note,
      requestCode: requests.code,
      voucherCode: paymentVouchers.code,
      actorName: user.name,
      createdAt: budgetLedger.createdAt,
    })
    .from(budgetLedger)
    .leftJoin(requests, eq(requests.id, budgetLedger.requestId))
    .leftJoin(paymentVouchers, eq(paymentVouchers.id, budgetLedger.voucherId))
    .leftJoin(user, eq(user.id, budgetLedger.actorId))
    .where(eq(budgetLedger.budgetId, budgetId))
    .orderBy(desc(budgetLedger.createdAt));
}

export type LedgerRow = Awaited<ReturnType<typeof listBudgetLedger>>[number];

export async function listAdvances() {
  const today = vnDate();
  const settlement = alias(requests, "settlement");
  const rows = await db
    .select({
      requestId: advances.requestId,
      code: requests.code,
      title: requests.title,
      requesterName: user.name,
      amount: advances.amount,
      paidAmount: requests.paidAmount,
      dueDate: advances.dueDate,
      status: advances.status,
      settledAt: advances.settledAt,
      settlementCode: settlement.code,
    })
    .from(advances)
    .innerJoin(requests, eq(requests.id, advances.requestId))
    .innerJoin(user, eq(user.id, advances.requesterId))
    .leftJoin(settlement, eq(settlement.id, advances.settlementRequestId))
    .orderBy(asc(advances.status), asc(advances.dueDate));
  return rows.map((r) => ({ ...r, overdue: r.status === "OPEN" && r.dueDate < today }));
}

export type AdvanceRow = Awaited<ReturnType<typeof listAdvances>>[number];

export async function listPendingSettlements() {
  return db
    .select({
      requestId: requests.id,
      code: requests.code,
      title: requests.title,
      requesterName: user.name,
      outcome: requestFinance.settlementOutcome,
      difference: requestFinance.settlementDifference,
    })
    .from(requestFinance)
    .innerJoin(requests, eq(requests.id, requestFinance.requestId))
    .innerJoin(user, eq(user.id, requests.requesterId))
    .where(and(inArray(requestFinance.settlementOutcome, ["REFUND", "EVEN"]), isNull(requestFinance.settlementConfirmedAt)));
}

export async function getReconciliation(year: number) {
  const [totals] = await db.execute<{ approved: string; payable: string; paid: string; count: number }>(sql`
    select coalesce(sum(approved_amount), 0)::text as approved, coalesce(sum(payable_amount), 0)::text as payable,
      coalesce(sum(paid_amount), 0)::text as paid, count(*)::int as count
    from requests where approved_amount is not null and extract(year from submitted_at at time zone 'Asia/Ho_Chi_Minh') = ${year}`);
  const paidMismatch = await db.execute<{ code: string; paid: string; vouchers: string }>(sql`
    select r.code, r.paid_amount::text as paid,
      coalesce(sum(case when v.kind = 'PAYMENT' then v.amount else -v.amount end) filter (where v.status = 'CONFIRMED'), 0)::text as vouchers
    from requests r left join payment_vouchers v on v.request_id = r.id
    group by r.id having r.paid_amount <> coalesce(sum(case when v.kind = 'PAYMENT' then v.amount else -v.amount end) filter (where v.status = 'CONFIRMED'), 0)`);
  const budgetMismatch = await db.execute<{ id: string; plan: string; ledger_plan: string; reserved: string; ledger_reserved: string; consumed: string; ledger_consumed: string }>(sql`
    select b.id, b.plan_amount::text as plan, coalesce(sum(l.plan_delta), 0)::text as ledger_plan,
      b.reserved_amount::text as reserved, coalesce(sum(l.reserved_delta), 0)::text as ledger_reserved,
      b.consumed_amount::text as consumed, coalesce(sum(l.consumed_delta), 0)::text as ledger_consumed
    from budgets b left join budget_ledger l on l.budget_id = b.id
    group by b.id
    having b.plan_amount <> coalesce(sum(l.plan_delta), 0) or b.reserved_amount <> coalesce(sum(l.reserved_delta), 0)
      or b.consumed_amount <> coalesce(sum(l.consumed_delta), 0)`);
  const totalsMismatch = await db.execute<{ code: string; total: string; items: string }>(sql`
    select r.code, r.total_amount::text as total, coalesce(sum(i.total_amount), 0)::text as items
    from requests r join request_items i on i.request_id = r.id
    where r.code is not null and r.total_amount is not null
    group by r.id having r.total_amount <> coalesce(sum(i.total_amount), 0)`);
  const reservationMismatch = await db.execute<{ code: string; expected: string; reserved: string }>(sql`
    select r.code, (r.payable_amount - r.paid_amount)::text as expected, coalesce(sum(l.reserved_delta), 0)::text as reserved
    from requests r join request_finance f on f.request_id = r.id left join budget_ledger l on l.request_id = r.id
    where r.payable_amount is not null
    group by r.id having (r.payable_amount - r.paid_amount) <> coalesce(sum(l.reserved_delta), 0)`);
  const invoiceMismatch = await db.execute<{ code: string; approved: string; invoices: string }>(sql`
    select r.code, r.approved_amount::text as approved, coalesce(sum(ri.total_amount) filter (where ri.voided_at is null), 0)::text as invoices
    from requests r join finance_type_settings t on t.request_type_id = r.request_type_id and t.require_invoices
    left join request_invoices ri on ri.request_id = r.id
    where r.approved_amount is not null
    group by r.id having coalesce(sum(ri.total_amount) filter (where ri.voided_at is null), 0) < r.approved_amount`);
  return {
    totals: totals ?? { approved: "0", payable: "0", paid: "0", count: 0 },
    paidMismatch: [...paidMismatch],
    budgetMismatch: [...budgetMismatch],
    totalsMismatch: [...totalsMismatch],
    reservationMismatch: [...reservationMismatch],
    invoiceMismatch: [...invoiceMismatch],
  };
}

export type ReconciliationData = Awaited<ReturnType<typeof getReconciliation>>;

export async function getMyBankAccount(userId: string) {
  const [row] = await db
    .select({
      bankName: payeeBankAccounts.bankName,
      holderName: payeeBankAccounts.holderName,
      accountLast4: payeeBankAccounts.accountLast4,
      consentVersion: payeeBankAccounts.consentVersion,
      consentAt: payeeBankAccounts.consentAt,
    })
    .from(payeeBankAccounts)
    .where(and(eq(payeeBankAccounts.userId, userId), isNull(payeeBankAccounts.revokedAt)));
  return row ? { ...row, masked: maskAccount(row.accountLast4) } : null;
}

export async function getFinanceAdminData() {
  const grantor = alias(user, "grantor");
  const grantee = alias(user, "grantee");
  const [settings, categories, types, authorizations, people] = await Promise.all([
    loadSettings(db),
    db.select().from(expenseCategories).orderBy(asc(expenseCategories.code)),
    db
      .select({
        id: requestTypes.id,
        code: requestTypes.code,
        name: requestTypes.name,
        kind: financeTypeSettings.kind,
        expenseCategoryId: financeTypeSettings.expenseCategoryId,
        overBudgetPolicy: financeTypeSettings.overBudgetPolicy,
        requireInvoices: financeTypeSettings.requireInvoices,
        minAttachments: financeTypeSettings.minAttachments,
        debitAccount: financeTypeSettings.debitAccount,
      })
      .from(requestTypes)
      .leftJoin(financeTypeSettings, eq(financeTypeSettings.requestTypeId, requestTypes.id))
      .orderBy(asc(requestTypes.code)),
    db
      .select({
        id: spendingAuthorizations.id,
        scope: spendingAuthorizations.scope,
        grantorName: grantor.name,
        granteeName: grantee.name,
        maxAmount: spendingAuthorizations.maxAmount,
        validFrom: spendingAuthorizations.validFrom,
        validTo: spendingAuthorizations.validTo,
        documentNo: spendingAuthorizations.documentNo,
        documentDate: spendingAuthorizations.documentDate,
        revokedAt: spendingAuthorizations.revokedAt,
      })
      .from(spendingAuthorizations)
      .innerJoin(grantor, eq(grantor.id, spendingAuthorizations.grantorId))
      .innerJoin(grantee, eq(grantee.id, spendingAuthorizations.granteeId))
      .orderBy(desc(spendingAuthorizations.createdAt)),
    db.select({ id: user.id, name: user.name, role: user.role }).from(user).orderBy(asc(user.name)),
  ]);
  return { settings, categories, types, authorizations, people: people.map((p) => ({ id: p.id, name: p.name, roles: parseRoles(p.role) })) };
}

export type FinanceAdminData = Awaited<ReturnType<typeof getFinanceAdminData>>;

export async function listBudgetDimensions() {
  const [depts, categories] = await Promise.all([
    db.select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name)),
    db.select({ id: expenseCategories.id, name: expenseCategories.name }).from(expenseCategories).where(eq(expenseCategories.isActive, true)),
  ]);
  return { departments: depts, categories };
}

export async function canReduceItems(userId: string, requestId: string) {
  const [[request], waiting, context] = await Promise.all([
    db.select({ requesterId: requests.requesterId }).from(requests).where(eq(requests.id, requestId)),
    db
      .select({ result: approvals.result, approverId: approvals.approverId, approverRole: approvals.approverRole })
      .from(approvals)
      .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "WAITING"))),
    getActorContext(userId),
  ]);
  if (!request) return false;
  return waiting.some((w) => decideAct({ ...w, requesterId: request.requesterId }, context.id, context.delegators.map((d) => d.id)).allowed);
}

export async function getRequestPayment(requestId: string) {
  const [head] = await db
    .select({ paymentStatus: requests.paymentStatus, payableAmount: requests.payableAmount, paidAmount: requests.paidAmount })
    .from(requests)
    .where(eq(requests.id, requestId));
  if (!head?.paymentStatus) return null;
  const vouchers = await db
    .select({
      id: paymentVouchers.id,
      code: paymentVouchers.code,
      kind: paymentVouchers.kind,
      method: paymentVouchers.method,
      status: paymentVouchers.status,
      amount: paymentVouchers.amount,
      confirmedAt: paymentVouchers.confirmedAt,
    })
    .from(paymentVouchers)
    .where(eq(paymentVouchers.requestId, requestId))
    .orderBy(asc(paymentVouchers.preparedAt));
  return { ...head, paymentStatus: head.paymentStatus, vouchers };
}

export type RequestPayment = NonNullable<Awaited<ReturnType<typeof getRequestPayment>>>;

const linkedType = alias(requestTypes, "linked_type");

async function linkRows(where: SQL) {
  return db
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      status: requests.status,
      typeName: linkedType.name,
      totalAmount: requests.totalAmount,
      approvedAmount: requests.approvedAmount,
      paidAmount: requests.paidAmount,
      paymentStatus: requests.paymentStatus,
    })
    .from(requests)
    .innerJoin(linkedType, eq(linkedType.id, requests.requestTypeId))
    .where(where)
    .orderBy(asc(requests.createdAt));
}

export type RequestLinkRow = Awaited<ReturnType<typeof linkRows>>[number];

export async function getRequestLinks(requestId: string, viewerId: string) {
  const [request] = await db
    .select({
      id: requests.id,
      code: requests.code,
      status: requests.status,
      requesterId: requests.requesterId,
      requestTypeId: requests.requestTypeId,
      typeCode: requestTypes.code,
      sourceRequestId: requests.sourceRequestId,
      payableAmount: requests.payableAmount,
      formData: requests.formData,
    })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .where(eq(requests.id, requestId));
  if (!request) return null;
  const rf = await db.select().from(requestFinance).where(eq(requestFinance.requestId, requestId));
  const advanceId = rf[0]?.advanceRequestId && !rf[0].linkVoidedAt ? rf[0].advanceRequestId : null;
  const sourceIds = [request.sourceRequestId, advanceId].filter((v): v is string => Boolean(v));
  const sources = sourceIds.length ? await linkRows(inArray(requests.id, sourceIds)) : [];
  const linked = await linkRows(eq(requests.sourceRequestId, requestId));
  const settlements = await db
    .select({ id: requestFinance.requestId })
    .from(requestFinance)
    .where(and(eq(requestFinance.advanceRequestId, requestId), isNull(requestFinance.linkVoidedAt)));
  const related = [
    ...linked,
    ...(settlements.length ? await linkRows(inArray(requests.id, settlements.map((s) => s.id))) : []),
  ];

  const type = await loadTypeSettings(db, request.requestTypeId);
  const kind = type?.kind ?? null;
  const target = linkTargetOf({ typeCode: request.typeCode, kind });
  let create: { target: "PAYMENT" | "ADVANCE"; remaining: string | null } | null = null;
  if (target) {
    const [viewer] = await db.select({ role: user.role }).from(user).where(eq(user.id, viewerId));
    const problem = linkSourceProblem({
      status: request.status,
      sourceRequesterId: request.requesterId,
      actorId: viewerId,
      actorRoles: parseRoles(viewer?.role),
      target,
      wanted: target,
    });
    const cap = capOf({ kind, payableAmount: request.payableAmount, formData: request.formData });
    const remaining = cap == null ? null : cap - (await usedOf(db, { id: request.id, kind }));
    if (!problem && (remaining == null || remaining > 0n)) create = { target, remaining: remaining?.toString() ?? null };
  }

  let acceptance: (Awaited<ReturnType<typeof acceptanceOf>> & { files: { id: string; fileName: string }[]; canConfirm: boolean }) | null = null;
  if (request.sourceRequestId) {
    const sourceType = sources.find((s) => s.id === request.sourceRequestId);
    const [sourceRow] = sourceType ? await db.select({ typeId: requests.requestTypeId }).from(requests).where(eq(requests.id, sourceType.id)) : [];
    if (sourceRow && (await loadTypeSettings(db, sourceRow.typeId))?.kind === "PURCHASE") {
      const files = await db
        .select({ id: attachments.id, fileName: attachments.fileName })
        .from(attachments)
        .where(and(eq(attachments.requestId, requestId), isNull(attachments.removedAt), isNull(attachments.commentId)))
        .orderBy(asc(attachments.uploadedAt));
      const current = await acceptanceOf(db, requestId);
      const canConfirm =
        Boolean(current.file) && !current.confirmed && !(await acceptanceConfirmProblem(db, await loadActor(db, viewerId), requestId));
      acceptance = { ...current, files, canConfirm };
    }
  }
  if (sources.length === 0 && related.length === 0 && !create && !acceptance) return null;
  return { requestId, status: request.status, sources, related, create, acceptance, owner: request.requesterId === viewerId };
}

export type RequestLinks = NonNullable<Awaited<ReturnType<typeof getRequestLinks>>>;

export async function listSuppliers(options: { activeOnly?: boolean } = {}) {
  return db
    .select({
      id: suppliers.id,
      taxCode: suppliers.taxCode,
      name: suppliers.name,
      address: suppliers.address,
      bankName: suppliers.bankName,
      bankAccountLast4: suppliers.bankAccountLast4,
      beneficiaryName: suppliers.beneficiaryName,
      isActive: suppliers.isActive,
    })
    .from(suppliers)
    .where(options.activeOnly ? eq(suppliers.isActive, true) : undefined)
    .orderBy(asc(suppliers.name));
}

export type SupplierRow = Awaited<ReturnType<typeof listSuppliers>>[number];
