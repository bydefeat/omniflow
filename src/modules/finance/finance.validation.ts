import { z } from "zod";

import { PIN_HINT, PIN_PATTERN } from "@/modules/signatures/signatures.constant";
import { VAT_RATES } from "@/shared/libs/money.lib";

const id = z.string().min(1).max(64);
const vnd = z.string().trim().regex(/^\d{1,15}$/, "Số tiền là số nguyên VNĐ, không âm, tối đa 15 chữ số");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày theo dạng YYYY-MM-DD");
const reason = z.string().trim().min(1, "Ghi lý do").max(500);
const password = z.string().min(1, "Nhập lại mật khẩu để ký").max(200);
const account = z.string().trim().regex(/^[1-9]\d{2,5}$/, "Số hiệu tài khoản gồm 3 đến 6 chữ số");

export const postingsInput = z
  .array(z.object({ side: z.enum(["DEBIT", "CREDIT"]), account, amount: vnd }))
  .min(2, "Định khoản cần ít nhất một dòng Nợ và một dòng Có")
  .max(10);

export const financeDetailsInput = z.object({
  requestId: id,
  settlementDueDate: isoDate.nullable().optional(),
  advanceRequestId: id.nullable().optional(),
  supplierId: id.nullable().optional(),
});

const invoiceRef = z.object({ templateCode: z.string().trim().max(1), symbol: z.string().trim().max(6), number: z.string().trim().max(8) });

export const invoiceInput = z.object({
  requestId: id,
  templateCode: z.string().trim().max(1),
  symbol: z.string().trim().max(6),
  number: z.string().trim().max(8),
  issueDate: isoDate,
  sellerTaxCode: z.string().trim().max(14),
  sellerName: z.string().trim().min(1, "Nhập tên người bán").max(300),
  buyerTaxCode: z.string().trim().max(14).nullable(),
  subtotalAmount: z.string().trim().regex(/^-?\d{1,15}$/, "Tiền hàng là số nguyên VNĐ"),
  taxAmount: z.string().trim().regex(/^-?\d{1,15}$/, "Tiền thuế là số nguyên VNĐ"),
  paymentMethod: z.enum(["CASH", "NON_CASH"]),
  relation: z.enum(["ORIGINAL", "REPLACEMENT", "ADJUSTMENT"]),
  original: invoiceRef.nullable(),
  attachmentId: id.nullable(),
});

export const removeInvoiceInput = z.object({ invoiceId: id, reason: z.string().trim().max(200) });

export const verifyInvoiceInput = z.object({
  invoiceId: id,
  result: z.enum(["VALID", "INVALID"]),
  note: z.string().trim().max(500),
});

export const reduceItemsInput = z.object({
  requestId: id,
  lines: z
    .array(
      z.object({
        itemId: id,
        approvedQuantity: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, "Số lượng tối đa 2 chữ số thập phân"),
        approvedUnitPrice: vnd,
        reason,
      }),
    )
    .min(1)
    .max(100),
});

export const voucherInput = z.object({
  requestId: id,
  method: z.enum(["CASH", "TRANSFER"]),
  payeeType: z.enum(["EMPLOYEE", "SUPPLIER", "INDIVIDUAL"]),
  payeeName: z.string().trim().min(1).max(200),
  payeeAddress: z.string().trim().max(300).nullable(),
  bankName: z.string().trim().max(200).nullable(),
  bankAccountNo: z.string().trim().max(30).nullable(),
  beneficiaryName: z.string().trim().max(200).nullable(),
  amount: vnd,
  description: z.string().trim().min(1, "Ghi lý do chi").max(500),
  attachedDocuments: z.number().int().min(0).max(999),
  postings: postingsInput.nullish(),
});

export const voucherPostingsInput = z.object({ voucherId: id, postings: postingsInput });

export const signVoucherInput = z
  .object({
    voucherId: id,
    slot: z.enum(["CHIEF", "DIRECTOR"]),
    pin: z.string().regex(PIN_PATTERN, PIN_HINT).optional(),
    password: password.optional(),
  })
  .refine((v) => v.pin || v.password, { message: "Nhập PIN chứng thư số hoặc mật khẩu để ký" });
export const confirmVoucherInput = z.object({ voucherId: id, bankReference: z.string().trim().max(50).nullable(), password });
export const voidVoucherInput = z.object({ voucherId: id, reason });
export const reversalInput = z.object({ voucherId: id, reason, password });
export const voucherIdInput = z.object({ voucherId: id });
export const settlementInput = z.object({ requestId: id, receivedAmount: vnd.nullable(), password });

export const budgetPlanInput = z.object({
  departmentId: id,
  year: z.number().int().min(2000).max(2100),
  categoryId: id,
  planAmount: vnd,
  note: reason,
});

export const categoryInput = z.object({
  id: id.optional(),
  code: z.string().trim().regex(/^[A-Za-z0-9_]{1,20}$/, "Mã gồm chữ, số, gạch dưới"),
  name: z.string().trim().min(1).max(200),
  isActive: z.boolean(),
});

export const typeSettingsInput = z.object({
  requestTypeId: id,
  kind: z.enum(["PAYMENT", "PURCHASE", "ADVANCE", "SETTLEMENT"]).nullable(),
  expenseCategoryId: id,
  overBudgetPolicy: z.enum(["BLOCK", "REQUIRE_CEO"]),
  requireInvoices: z.boolean(),
  minAttachments: z.number().int().min(0).max(20),
  debitAccount: account.or(z.literal("")).nullish(),
});

const vatRow = z.object({ rate: z.enum(VAT_RATES), validFrom: isoDate.nullable(), validTo: isoDate.nullable() });

export const settingValueSchemas = {
  accountingRegime: z.enum(["TT99", "TT133"]),
  accountingPolicyRef: z.string().trim().max(100),
  nonCashVatThreshold: vnd,
  nonCashCitThreshold: vnd,
  blockCashInvoiceAtThreshold: z.boolean(),
  vatRates: z.array(vatRow).min(1),
  pitCasualThreshold: vnd,
  pitCasualRatePercent: z.number().int().min(0).max(100),
  advanceBlockIfOutstanding: z.boolean(),
  advanceMaxOpen: z.number().int().min(1).max(20),
  advanceSettlementDays: z.number().int().min(1).max(365),
  retentionVoucherYears: z.number().int().min(10).max(100),
  retentionInternalYears: z.number().int().min(5).max(100),
  bankConsentVersion: z.string().trim().min(1).max(20),
} as const;

export const settingInput = z.object({ key: z.enum(Object.keys(settingValueSchemas) as [keyof typeof settingValueSchemas]), value: z.unknown() });

export const authorizationInput = z
  .object({
    scope: z.enum(["DIRECTOR", "CHIEF_ACCOUNTANT"]),
    grantorId: id,
    granteeId: id,
    maxAmount: vnd,
    validFrom: isoDate,
    validTo: isoDate,
    documentNo: z.string().trim().min(1, "Nhập số văn bản ủy quyền").max(50),
    documentDate: isoDate,
  })
  .refine((v) => v.validFrom <= v.validTo, { message: "Ngày hết hạn phải sau ngày hiệu lực", path: ["validTo"] })
  .refine((v) => v.grantorId !== v.granteeId, { message: "Không tự ủy quyền cho chính mình", path: ["granteeId"] });

export const idInput = z.object({ id });

export const bankAccountInput = z.object({
  bankName: z.string().trim().min(1).max(200),
  holderName: z.string().trim().min(1).max(200),
  accountNo: z.string().trim().max(30),
  consent: z.literal(true, "Cần tích chọn đồng ý xử lý dữ liệu"),
});

export const linkedDraftInput = z.object({
  sourceRequestId: z.string().min(1),
  target: z.enum(["PAYMENT", "ADVANCE"]),
});

export const acceptanceFileInput = z.object({
  requestId: z.string().min(1),
  attachmentId: z.string().min(1).nullable(),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const supplierInput = z.object({
  id: id.optional(),
  taxCode: z.string().trim().regex(/^\d{10}(-\d{3})?$/, "Mã số thuế gồm 10 số hoặc 10-3 số"),
  name: z.string().trim().min(1, "Nhập tên nhà cung cấp").max(300),
  address: optionalText(300),
  bankName: optionalText(200),
  bankAccountNo: optionalText(30),
  beneficiaryName: optionalText(200),
  isActive: z.boolean().default(true),
});
