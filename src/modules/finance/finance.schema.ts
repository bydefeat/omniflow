import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { approvals } from "@/modules/approvals/approvals.schema";
import { departments } from "@/modules/departments/departments.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { attachments, requestItems, requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

import type { PostingLine } from "./finance.constant";

const money = () => numeric({ precision: 18, scale: 0 });

export const financeKind = pgEnum("finance_kind", ["PAYMENT", "PURCHASE", "ADVANCE", "SETTLEMENT"]);
export const overBudgetPolicy = pgEnum("over_budget_policy", ["BLOCK", "REQUIRE_CEO"]);
export const budgetEntryType = pgEnum("budget_entry_type", [
  "PLAN",
  "RESERVE",
  "RELEASE",
  "CONSUME",
  "REFUND",
  "REVERSAL",
]);
export const advanceStatus = pgEnum("advance_status", ["OPEN", "SETTLED"]);
export const settlementOutcome = pgEnum("settlement_outcome", ["PAY_EXTRA", "REFUND", "EVEN"]);
export const invoicePaymentMethod = pgEnum("invoice_payment_method", ["CASH", "NON_CASH"]);
export const voucherKind = pgEnum("voucher_kind", ["PAYMENT", "REVERSAL"]);
export const voucherMethod = pgEnum("voucher_method", ["CASH", "TRANSFER"]);
export const voucherPayeeType = pgEnum("voucher_payee_type", ["EMPLOYEE", "SUPPLIER", "INDIVIDUAL"]);
export const invoiceRelation = pgEnum("invoice_relation", ["ORIGINAL", "REPLACEMENT", "ADJUSTMENT"]);
export const invoiceVerification = pgEnum("invoice_verification", ["VALID", "INVALID"]);
export const spendingAuthorizationScope = pgEnum("authorization_scope", ["DIRECTOR", "CHIEF_ACCOUNTANT"]);
export const voucherStatus = pgEnum("voucher_status", ["DRAFT", "APPROVED", "CONFIRMED", "VOIDED"]);

export const expenseCategories = pgTable("expense_categories", {
  id: id(),
  code: varchar({ length: 20 }).notNull().unique(),
  name: varchar({ length: 100 }).notNull(),
  isActive: boolean().notNull().default(true),
  ...timestamps,
});

export const financeTypeSettings = pgTable(
  "finance_type_settings",
  {
    requestTypeId: text()
      .primaryKey()
      .references(() => requestTypes.id, { onDelete: "cascade" }),
    kind: financeKind().notNull(),
    expenseCategoryId: text().notNull(),
    overBudgetPolicy: overBudgetPolicy().notNull().default("BLOCK"),
    requireInvoices: boolean().notNull().default(false),
    minAttachments: integer().notNull().default(0),
    debitAccount: varchar({ length: 10 }),
    ...timestamps,
  },
  (t) => [
    foreignKey({ name: "finance_type_settings_category_fk", columns: [t.expenseCategoryId], foreignColumns: [expenseCategories.id] }),
    check("finance_type_settings_min_attachments", sql`${t.minAttachments} between 0 and 20`),
    check("finance_type_settings_debit_account", sql`${t.debitAccount} is null or ${t.debitAccount} ~ '^[1-9][0-9]{2,5}$'`),
    check(
      "finance_type_settings_invoices_by_kind",
      sql`${t.kind} not in ('PAYMENT', 'SETTLEMENT') or ${t.requireInvoices}`,
    ),
  ],
);

export const financeSettings = pgTable("finance_settings", {
  key: varchar({ length: 60 }).primaryKey(),
  value: jsonb().$type<unknown>().notNull(),
  updatedById: text()
    .notNull()
    .references(() => user.id),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const spendingAuthorizations = pgTable(
  "spending_authorizations",
  {
    id: id(),
    scope: spendingAuthorizationScope().notNull(),
    grantorId: text()
      .notNull()
      .references(() => user.id),
    granteeId: text()
      .notNull()
      .references(() => user.id),
    maxAmount: money().notNull(),
    validFrom: date({ mode: "string" }).notNull(),
    validTo: date({ mode: "string" }).notNull(),
    documentNo: varchar({ length: 50 }).notNull(),
    documentDate: date({ mode: "string" }).notNull(),
    createdById: text()
      .notNull()
      .references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
    revokedById: text().references(() => user.id),
  },
  (t) => [
    index().on(t.granteeId, t.scope),
    check("spending_authorizations_period", sql`${t.validFrom} <= ${t.validTo} and ${t.documentDate} <= ${t.validFrom}`),
    check("spending_authorizations_amount", sql`${t.maxAmount} > 0`),
    check("spending_authorizations_parties", sql`${t.grantorId} <> ${t.granteeId}`),
    check("spending_authorizations_revoked", sql`(${t.revokedAt} is null) = (${t.revokedById} is null)`),
  ],
);

export const payeeBankAccounts = pgTable(
  "payee_bank_accounts",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id),
    bankName: varchar({ length: 200 }).notNull(),
    holderName: varchar({ length: 200 }).notNull(),
    accountNoEncrypted: text().notNull(),
    accountLast4: varchar({ length: 4 }).notNull(),
    consentVersion: varchar({ length: 20 }).notNull(),
    consentTextSha256: varchar({ length: 64 }).notNull(),
    consentAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payee_bank_accounts_one_active").on(t.userId).where(sql`${t.revokedAt} is null`),
    check("payee_bank_accounts_last4", sql`${t.accountLast4} ~ '^[0-9]{4}$'`),
  ],
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: id(),
    taxCode: varchar({ length: 14 }).notNull().unique(),
    name: varchar({ length: 300 }).notNull(),
    address: varchar({ length: 300 }),
    bankName: varchar({ length: 200 }),
    bankAccountNoEncrypted: text(),
    bankAccountLast4: varchar({ length: 4 }),
    beneficiaryName: varchar({ length: 200 }),
    isActive: boolean().notNull().default(true),
    createdById: text()
      .notNull()
      .references(() => user.id),
    ...timestamps,
  },
  (t) => [
    check("suppliers_tax_code", sql`${t.taxCode} ~ '^[0-9]{10}(-[0-9]{3})?$'`),
    check(
      "suppliers_bank_fields",
      sql`(${t.bankAccountNoEncrypted} is null and ${t.bankAccountLast4} is null)
        or (${t.bankAccountNoEncrypted} is not null and ${t.bankAccountLast4} ~ '^[0-9]{4}$' and ${t.bankName} is not null and ${t.beneficiaryName} is not null)`,
    ),
  ],
);

export const budgets = pgTable(
  "budgets",
  {
    id: id(),
    departmentId: text()
      .notNull()
      .references(() => departments.id),
    year: integer().notNull(),
    categoryId: text()
      .notNull()
      .references(() => expenseCategories.id),
    planAmount: money().notNull().default("0"),
    reservedAmount: money().notNull().default("0"),
    consumedAmount: money().notNull().default("0"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("budgets_scope_unique").on(t.departmentId, t.year, t.categoryId),
    check("budgets_year", sql`${t.year} between 2000 and 2100`),
    check(
      "budgets_non_negative",
      sql`${t.planAmount} >= 0 and ${t.reservedAmount} >= 0 and ${t.consumedAmount} >= 0`,
    ),
  ],
);

export const budgetLedger = pgTable(
  "budget_ledger",
  {
    id: id(),
    budgetId: text()
      .notNull()
      .references(() => budgets.id),
    requestId: text().references(() => requests.id),
    voucherId: text().references((): AnyPgColumn => paymentVouchers.id),
    entryType: budgetEntryType().notNull(),
    planDelta: money().notNull().default("0"),
    reservedDelta: money().notNull().default("0"),
    consumedDelta: money().notNull().default("0"),
    reversesId: text()
      .unique()
      .references((): AnyPgColumn => budgetLedger.id),
    note: varchar({ length: 500 }).notNull(),
    actorId: text().references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.budgetId, t.createdAt),
    index().on(t.requestId),
    check(
      "budget_ledger_shape",
      sql`case ${t.entryType}
        when 'PLAN' then ${t.planDelta} <> 0 and ${t.reservedDelta} = 0 and ${t.consumedDelta} = 0 and ${t.requestId} is null
        when 'RESERVE' then ${t.reservedDelta} > 0 and ${t.planDelta} = 0 and ${t.consumedDelta} = 0 and ${t.requestId} is not null
        when 'RELEASE' then ${t.reservedDelta} < 0 and ${t.planDelta} = 0 and ${t.consumedDelta} = 0 and ${t.requestId} is not null
        when 'CONSUME' then ${t.consumedDelta} > 0 and ${t.reservedDelta} = -${t.consumedDelta} and ${t.planDelta} = 0 and ${t.voucherId} is not null
        when 'REFUND' then ${t.consumedDelta} < 0 and ${t.reservedDelta} = 0 and ${t.planDelta} = 0 and ${t.requestId} is not null
        when 'REVERSAL' then ${t.reversesId} is not null and ${t.consumedDelta} <= 0 and ${t.reservedDelta} = -${t.consumedDelta} and ${t.planDelta} = 0 and ${t.voucherId} is not null
      end`,
    ),
    check("budget_ledger_reverses_only_reversal", sql`(${t.entryType} = 'REVERSAL') = (${t.reversesId} is not null)`),
  ],
);

export const requestFinance = pgTable(
  "request_finance",
  {
    requestId: text()
      .primaryKey()
      .references(() => requests.id, { onDelete: "cascade" }),
    budgetId: text().references(() => budgets.id),
    settlementDueDate: date({ mode: "string" }),
    advanceRequestId: text().references(() => requests.id),
    linkVoidedAt: timestamp({ withTimezone: true }),
    advancePaidAmount: money(),
    settlementDifference: money(),
    settlementOutcome: settlementOutcome(),
    refundReceivedAmount: money(),
    settlementConfirmedAt: timestamp({ withTimezone: true }),
    settlementConfirmedById: text().references(() => user.id),
    acceptanceEnvelopeId: text().references(() => signingEnvelopes.id),
    supplierId: text().references(() => suppliers.id),
    acceptanceConfirmedAttachmentId: text().references(() => attachments.id),
    acceptanceConfirmedById: text().references(() => user.id),
    acceptanceConfirmedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check(
      "request_finance_acceptance_confirmed",
      sql`num_nonnulls(${t.acceptanceConfirmedAttachmentId}, ${t.acceptanceConfirmedById}, ${t.acceptanceConfirmedAt}) in (0, 3)`,
    ),
    uniqueIndex("request_finance_one_active_settlement")
      .on(t.advanceRequestId)
      .where(sql`${t.advanceRequestId} is not null and ${t.linkVoidedAt} is null`),
    check("request_finance_not_self", sql`${t.advanceRequestId} is null or ${t.advanceRequestId} <> ${t.requestId}`),
    check(
      "request_finance_outcome_matches_difference",
      sql`(${t.settlementOutcome} is null and ${t.settlementDifference} is null and ${t.advancePaidAmount} is null)
        or (${t.advancePaidAmount} >= 0 and (
          (${t.settlementOutcome} = 'PAY_EXTRA' and ${t.settlementDifference} > 0)
          or (${t.settlementOutcome} = 'REFUND' and ${t.settlementDifference} < 0)
          or (${t.settlementOutcome} = 'EVEN' and ${t.settlementDifference} = 0)))`,
    ),
    check(
      "request_finance_refund_exact",
      sql`${t.refundReceivedAmount} is null or (${t.settlementOutcome} = 'REFUND' and ${t.refundReceivedAmount} = -${t.settlementDifference})`,
    ),
    check(
      "request_finance_confirmed_fields",
      sql`(${t.settlementConfirmedAt} is null) = (${t.settlementConfirmedById} is null)
        and (${t.settlementConfirmedAt} is null or ${t.settlementOutcome} is not null)
        and (${t.settlementOutcome} is distinct from 'REFUND' or (${t.settlementConfirmedAt} is null) = (${t.refundReceivedAmount} is null))`,
    ),
  ],
);

export const advances = pgTable(
  "advances",
  {
    requestId: text()
      .primaryKey()
      .references(() => requests.id),
    requesterId: text()
      .notNull()
      .references(() => user.id),
    amount: money().notNull(),
    dueDate: date({ mode: "string" }).notNull(),
    status: advanceStatus().notNull().default("OPEN"),
    settlementRequestId: text()
      .unique()
      .references(() => requests.id),
    settledAt: timestamp({ withTimezone: true }),
    settledById: text().references(() => user.id),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.requesterId, t.status),
    check("advances_amount_positive", sql`${t.amount} > 0`),
    check(
      "advances_settled_fields",
      sql`(${t.status} = 'SETTLED') = (${t.settledAt} is not null and ${t.settledById} is not null and ${t.settlementRequestId} is not null)`,
    ),
  ],
);

export const itemReductions = pgTable(
  "item_reductions",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id),
    itemId: text().references(() => requestItems.id, { onDelete: "set null" }),
    itemName: varchar({ length: 200 }).notNull(),
    approvalId: text().references(() => approvals.id),
    actorId: text()
      .notNull()
      .references(() => user.id),
    onBehalfOfId: text().references(() => user.id),
    fromQuantity: numeric({ precision: 10, scale: 2 }).notNull(),
    fromUnitPrice: money().notNull(),
    fromTotal: money().notNull(),
    toQuantity: numeric({ precision: 10, scale: 2 }).notNull(),
    toUnitPrice: money().notNull(),
    toTotal: money().notNull(),
    reason: varchar({ length: 500 }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.requestId),
    check(
      "item_reductions_only_decrease",
      sql`${t.toQuantity} >= 0 and ${t.toUnitPrice} >= 0 and ${t.toQuantity} <= ${t.fromQuantity} and ${t.toUnitPrice} <= ${t.fromUnitPrice} and ${t.toTotal} < ${t.fromTotal}`,
    ),
    check("item_reductions_reason", sql`length(trim(${t.reason})) > 0`),
  ],
);

export const requestInvoices = pgTable(
  "request_invoices",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    templateCode: varchar({ length: 1 }).notNull(),
    symbol: varchar({ length: 6 }).notNull(),
    number: varchar({ length: 8 }).notNull(),
    issueDate: date({ mode: "string" }).notNull(),
    sellerTaxCode: varchar({ length: 14 }).notNull(),
    sellerName: varchar({ length: 300 }).notNull(),
    buyerTaxCode: varchar({ length: 14 }),
    subtotalAmount: money().notNull(),
    taxAmount: money().notNull(),
    totalAmount: money().notNull(),
    paymentMethod: invoicePaymentMethod().notNull(),
    relation: invoiceRelation().notNull().default("ORIGINAL"),
    originalTemplateCode: varchar({ length: 1 }),
    originalSymbol: varchar({ length: 6 }),
    originalNumber: varchar({ length: 8 }),
    vatNonDeductible: boolean().notNull().default(false),
    citNonDeductible: boolean().notNull().default(false),
    warnings: jsonb().$type<string[]>().notNull().default([]),
    attachmentId: text().references(() => attachments.id),
    createdById: text()
      .notNull()
      .references(() => user.id),
    verifiedAt: timestamp({ withTimezone: true }),
    verifiedById: text().references(() => user.id),
    verificationResult: invoiceVerification(),
    verificationNote: varchar({ length: 300 }),
    voidedAt: timestamp({ withTimezone: true }),
    voidReason: varchar({ length: 200 }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index().on(t.requestId),
    index().on(t.sellerTaxCode, t.issueDate),
    uniqueIndex("request_invoices_unique_active")
      .on(t.sellerTaxCode, t.templateCode, t.symbol, t.number)
      .where(sql`${t.voidedAt} is null`),
    check("request_invoices_template", sql`${t.templateCode} ~ '^[1-9]$'`),
    check("request_invoices_symbol", sql`${t.symbol} ~ '^[CK][0-9]{2}[TDLMNBGHXF][A-Z]{2}$'`),
    check("request_invoices_number", sql`${t.number} ~ '^[1-9][0-9]{0,7}$'`),
    check("request_invoices_seller_tax_code", sql`${t.sellerTaxCode} ~ '^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$'`),
    check("request_invoices_buyer_tax_code", sql`${t.buyerTaxCode} is null or ${t.buyerTaxCode} ~ '^[0-9]{10}(-[0-9]{3})?$'`),
    check(
      "request_invoices_amounts",
      sql`${t.totalAmount} = ${t.subtotalAmount} + ${t.taxAmount}
        and (${t.relation} = 'ADJUSTMENT' or (${t.subtotalAmount} >= 0 and ${t.taxAmount} >= 0 and ${t.totalAmount} > 0))
        and ${t.totalAmount} <> 0`,
    ),
    check(
      "request_invoices_relation_original",
      sql`(${t.relation} = 'ORIGINAL') = (num_nonnulls(${t.originalTemplateCode}, ${t.originalSymbol}, ${t.originalNumber}) = 0)
        and num_nonnulls(${t.originalTemplateCode}, ${t.originalSymbol}, ${t.originalNumber}) in (0, 3)`,
    ),
    check(
      "request_invoices_verified_fields",
      sql`num_nonnulls(${t.verifiedAt}, ${t.verifiedById}, ${t.verificationResult}) in (0, 3)`,
    ),
    check("request_invoices_void_reason", sql`(${t.voidedAt} is null) = (${t.voidReason} is null)`),
  ],
);

export const voucherCounters = pgTable(
  "voucher_counters",
  {
    series: varchar({ length: 3 }).notNull(),
    year: integer().notNull(),
    lastNumber: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.series, t.year] }), check("voucher_counters_positive", sql`${t.lastNumber} > 0`)],
);

export const paymentVouchers = pgTable(
  "payment_vouchers",
  {
    id: id(),
    requestId: text()
      .notNull()
      .references(() => requests.id),
    requesterId: text()
      .notNull()
      .references(() => user.id),
    series: varchar({ length: 3 }).notNull(),
    year: integer().notNull(),
    number: integer().notNull(),
    code: varchar({ length: 30 }).notNull().unique(),
    kind: voucherKind().notNull().default("PAYMENT"),
    reversesId: text().references((): AnyPgColumn => paymentVouchers.id),
    method: voucherMethod().notNull(),
    payeeType: voucherPayeeType().notNull(),
    payeeUserId: text().references(() => user.id),
    payeeName: varchar({ length: 200 }).notNull(),
    payeeAddress: varchar({ length: 300 }),
    bankAccountId: text().references(() => payeeBankAccounts.id),
    bankName: varchar({ length: 200 }),
    bankAccountNoEncrypted: text(),
    bankAccountLast4: varchar({ length: 4 }),
    beneficiaryName: varchar({ length: 200 }),
    amount: money().notNull(),
    pitWithholdingAmount: money(),
    description: varchar({ length: 500 }).notNull(),
    attachedDocuments: integer().notNull().default(0),
    accountingRegime: varchar({ length: 5 }).notNull(),
    accountingPolicyRef: varchar({ length: 100 }),
    status: voucherStatus().notNull().default("DRAFT"),
    preparedById: text()
      .notNull()
      .references(() => user.id),
    preparedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    chiefSignedById: text().references(() => user.id),
    chiefSignedAt: timestamp({ withTimezone: true }),
    chiefAuthorizationId: text(),
    chiefSignMethod: varchar({ length: 8 }),
    chiefContentHash: varchar({ length: 64 }),
    directorSignedById: text().references(() => user.id),
    directorSignedAt: timestamp({ withTimezone: true }),
    directorAuthorizationId: text(),
    directorSignMethod: varchar({ length: 8 }),
    directorContentHash: varchar({ length: 64 }),
    postings: jsonb().$type<PostingLine[]>(),
    confirmedById: text().references(() => user.id),
    confirmedAt: timestamp({ withTimezone: true }),
    bankReference: varchar({ length: 50 }),
    voidedById: text().references(() => user.id),
    voidedAt: timestamp({ withTimezone: true }),
    voidReason: varchar({ length: 500 }),
    ...timestamps,
  },
  (t) => [
    foreignKey({ name: "payment_vouchers_chief_auth_fk", columns: [t.chiefAuthorizationId], foreignColumns: [spendingAuthorizations.id] }),
    foreignKey({ name: "payment_vouchers_director_auth_fk", columns: [t.directorAuthorizationId], foreignColumns: [spendingAuthorizations.id] }),
    uniqueIndex("payment_vouchers_register_unique").on(t.series, t.year, t.number),
    index().on(t.requestId),
    index().on(t.status),
    uniqueIndex("payment_vouchers_one_active_reversal")
      .on(t.reversesId)
      .where(sql`${t.reversesId} is not null and ${t.status} <> 'VOIDED'`),
    check("payment_vouchers_series", sql`${t.series} in ('PC', 'UNC')`),
    check("payment_vouchers_series_matches_method", sql`(${t.series} = 'PC') = (${t.method} = 'CASH')`),
    check("payment_vouchers_regime", sql`${t.accountingRegime} in ('TT99', 'TT133')`),
    check("payment_vouchers_number_positive", sql`${t.number} > 0`),
    check("payment_vouchers_amount_positive", sql`${t.amount} > 0`),
    check("payment_vouchers_pit", sql`${t.pitWithholdingAmount} is null or (${t.pitWithholdingAmount} >= 0 and ${t.pitWithholdingAmount} < ${t.amount})`),
    check("payment_vouchers_attached_documents", sql`${t.attachedDocuments} >= 0`),
    check("payment_vouchers_reversal_link", sql`(${t.kind} = 'REVERSAL') = (${t.reversesId} is not null)`),
    check(
      "payment_vouchers_transfer_details",
      sql`(${t.method} = 'CASH' and ${t.bankAccountNoEncrypted} is null)
        or (${t.method} = 'TRANSFER' and ${t.bankName} is not null and ${t.bankAccountNoEncrypted} is not null and ${t.bankAccountLast4} ~ '^[0-9]{4}$' and ${t.beneficiaryName} is not null)`,
    ),
    check(
      "payment_vouchers_segregation",
      sql`${t.preparedById} <> ${t.requesterId}
        and (${t.chiefSignedById} is null or ${t.chiefSignedById} not in (${t.preparedById}, ${t.requesterId}))
        and (${t.directorSignedById} is null or ${t.directorSignedById} not in (${t.preparedById}, ${t.requesterId}))
        and (${t.chiefSignedById} is null or ${t.directorSignedById} is null or ${t.chiefSignedById} <> ${t.directorSignedById})
        and (${t.confirmedById} is null or (${t.confirmedById} not in (${t.requesterId}, ${t.preparedById}, ${t.chiefSignedById}, ${t.directorSignedById})))`,
    ),
    check(
      "payment_vouchers_signature_fields",
      sql`(${t.chiefSignedById} is null) = (${t.chiefSignedAt} is null)
        and (${t.directorSignedById} is null) = (${t.directorSignedAt} is null)
        and (${t.chiefAuthorizationId} is null or ${t.chiefSignedById} is not null)
        and (${t.directorAuthorizationId} is null or ${t.directorSignedById} is not null)`,
    ),
    check(
      "payment_vouchers_sign_methods",
      sql`(${t.chiefSignMethod} is null or (${t.chiefSignMethod} in ('PIN', 'PASSWORD') and ${t.chiefSignedById} is not null))
        and (${t.directorSignMethod} is null or (${t.directorSignMethod} in ('PIN', 'PASSWORD') and ${t.directorSignedById} is not null))`,
    ),
    check("payment_vouchers_postings_array", sql`${t.postings} is null or jsonb_typeof(${t.postings}) = 'array'`),
    check(
      "payment_vouchers_status_fields",
      sql`case ${t.status}
        when 'DRAFT' then ${t.confirmedById} is null and ${t.voidedById} is null and (${t.chiefSignedById} is null or ${t.directorSignedById} is null)
        when 'APPROVED' then ${t.chiefSignedById} is not null and ${t.directorSignedById} is not null and ${t.confirmedById} is null and ${t.voidedById} is null
        when 'CONFIRMED' then ${t.chiefSignedById} is not null and ${t.directorSignedById} is not null and ${t.confirmedById} is not null and ${t.confirmedAt} is not null and ${t.voidedById} is null
          and (${t.method} = 'CASH' or ${t.bankReference} is not null)
        when 'VOIDED' then ${t.voidedById} is not null and ${t.voidedAt} is not null and ${t.voidReason} is not null and ${t.confirmedById} is null
      end`,
    ),
  ],
);

export const voucherReceipts = pgTable("voucher_receipts", {
  voucherId: text()
    .primaryKey()
    .references(() => paymentVouchers.id),
  userId: text()
    .notNull()
    .references(() => user.id),
  acknowledgedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
