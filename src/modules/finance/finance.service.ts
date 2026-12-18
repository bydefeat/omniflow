import { compareQuantity, computeLine, formatVnd, maxVnd, type Vnd, type VatRate } from "@/shared/libs/money.lib";
import { APP_TIME_ZONE } from "@/shared/libs/format.lib";

import {
  type AccountingRegime,
  CHART_OF_ACCOUNTS,
  DEFAULT_EXPENSE_ACCOUNT,
  type FinanceKind,
  MONEY_ACCOUNT_BY_METHOD,
  type PostingLine,
} from "./finance.constant";

const TAX_CODE_WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];

export function taxCodeCheckDigit(firstNine: string) {
  const sum = [...firstNine].reduce((total, digit, i) => total + Number(digit) * TAX_CODE_WEIGHTS[i], 0);
  const check = 10 - (sum % 11);
  return check === 10 ? null : check % 10;
}

export function isValidTaxCode(code: string, options: { allowPersonal?: boolean } = {}) {
  if (options.allowPersonal && /^\d{12}$/.test(code)) return true;
  const match = /^(\d{10})(?:-(\d{3}))?$/.exec(code);
  if (!match) return false;
  if (match[2] === "000") return false;
  return taxCodeCheckDigit(match[1].slice(0, 9)) === Number(match[1][9]);
}

export function vnDate(at: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

export function vnYear(at: Date = new Date()) {
  return Number(vnDate(at).slice(0, 4));
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type InvoiceDraft = {
  templateCode: string;
  symbol: string;
  number: string;
  issueDate: string;
  sellerTaxCode: string;
  sellerName: string;
  buyerTaxCode: string | null;
  subtotalAmount: Vnd;
  taxAmount: Vnd;
  paymentMethod: "CASH" | "NON_CASH";
  relation: "ORIGINAL" | "REPLACEMENT" | "ADJUSTMENT";
  original: { templateCode: string; symbol: string; number: string } | null;
};

export type InvoiceRules = {
  today: string;
  companyTaxCode: string;
  vatThreshold: Vnd;
  citThreshold: Vnd;
  blockCashAtThreshold: boolean;
};

export type InvoiceCheck = {
  errors: string[];
  warnings: string[];
  vatNonDeductible: boolean;
  citNonDeductible: boolean;
};

export const TEMPLATE_CODE_PATTERN = /^[1-9]$/;
export const INVOICE_SYMBOL_PATTERN = /^[CK]\d{2}[TDLMNBGHXF][A-Z]{2}$/;
export const TAX_CODE_PATTERN = /^\d{10}(-\d{3})?$|^\d{12}$/;

export function normalizeInvoiceNumber(number: string) {
  const digits = number.trim();
  if (!/^\d{1,8}$/.test(digits) || /^0+$/.test(digits)) return null;
  return BigInt(digits).toString();
}

function identityProblem(code: string, symbol: string, number: string, label: string) {
  if (!TEMPLATE_CODE_PATTERN.test(code)) return `Ký hiệu mẫu số ${label} là một chữ số từ 1 đến 9 (1 = hóa đơn GTGT)`;
  if (!INVOICE_SYMBOL_PATTERN.test(symbol)) {
    return `Ký hiệu ${label} gồm 6 ký tự: C hoặc K, 2 số cuối năm lập, 1 chữ loại (T, D, L, M, N, B, G, H, X, F), 2 chữ cái in hoa (ví dụ C26TAA)`;
  }
  if (!normalizeInvoiceNumber(number)) return `Số ${label} gồm tối đa 8 chữ số và khác 0`;
  return null;
}

export function checkInvoice(invoice: InvoiceDraft, rules: InvoiceRules): InvoiceCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const identity = identityProblem(invoice.templateCode, invoice.symbol, invoice.number, "hóa đơn");
  if (identity) errors.push(identity);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(invoice.issueDate)) errors.push("Ngày hóa đơn không hợp lệ");
  else if (invoice.issueDate > rules.today) errors.push("Ngày hóa đơn không được sau ngày hôm nay");
  if (!TAX_CODE_PATTERN.test(invoice.sellerTaxCode)) {
    errors.push("Mã số thuế người bán phải là 10 số, 10 số-3 số (chi nhánh) hoặc 12 số định danh cá nhân");
  } else if (!/^\d{12}$/.test(invoice.sellerTaxCode) && !isValidTaxCode(invoice.sellerTaxCode)) {
    warnings.push("Chữ số kiểm tra của mã số thuế người bán không khớp thuật toán thông dụng; hãy tra cứu lại trên cổng thuế");
  }
  if (!invoice.sellerName.trim()) errors.push("Nhập tên người bán");
  if (invoice.buyerTaxCode && !/^\d{10}(-\d{3})?$/.test(invoice.buyerTaxCode)) errors.push("Mã số thuế người mua không hợp lệ");
  if (invoice.relation === "ORIGINAL" && invoice.original) errors.push("Hóa đơn gốc không ghi thông tin hóa đơn bị thay thế");
  if (invoice.relation !== "ORIGINAL") {
    if (!invoice.original) errors.push("Nhập mẫu số, ký hiệu và số của hóa đơn bị thay thế hoặc điều chỉnh");
    else {
      const problem = identityProblem(invoice.original.templateCode, invoice.original.symbol, invoice.original.number, "hóa đơn gốc");
      if (problem) errors.push(problem);
    }
  }
  const total = invoice.subtotalAmount + invoice.taxAmount;
  if (invoice.relation !== "ADJUSTMENT" && (invoice.subtotalAmount < 0n || invoice.taxAmount < 0n)) {
    errors.push("Tiền hóa đơn không được âm (chỉ hóa đơn điều chỉnh giảm mới có số âm)");
  }
  if (total === 0n || (invoice.relation !== "ADJUSTMENT" && total < 0n)) errors.push("Tổng tiền hóa đơn phải khác 0");
  if (errors.length > 0) return { errors, warnings, vatNonDeductible: false, citNonDeductible: false };

  if (invoice.symbol.slice(1, 3) !== invoice.issueDate.slice(2, 4)) {
    warnings.push(`Hai số năm trong ký hiệu (${invoice.symbol.slice(1, 3)}) khác năm lập hóa đơn (${invoice.issueDate.slice(0, 4)})`);
  }
  let vatNonDeductible = false;
  let citNonDeductible = false;
  if (!invoice.buyerTaxCode || invoice.buyerTaxCode !== rules.companyTaxCode) {
    vatNonDeductible = true;
    citNonDeductible = true;
    warnings.push(
      `Hóa đơn không ghi mã số thuế công ty (${rules.companyTaxCode}) ở phần người mua: không được khấu trừ thuế GTGT và không hạch toán được chi phí`,
    );
  }
  if (invoice.paymentMethod === "CASH") {
    if (total >= rules.vatThreshold) {
      vatNonDeductible = true;
      warnings.push(`Hóa đơn từ ${formatVnd(rules.vatThreshold)} trả bằng tiền mặt: không được khấu trừ thuế GTGT đầu vào và phần thuế này không được tính vào chi phí`);
    }
    if (total >= rules.citThreshold) {
      citNonDeductible = true;
      warnings.push(`Khoản chi từ ${formatVnd(rules.citThreshold)} trả bằng tiền mặt: không được tính vào chi phí được trừ khi tính thuế TNDN`);
    }
    if (rules.blockCashAtThreshold && (total >= rules.vatThreshold || total >= rules.citThreshold)) {
      errors.push("Quy chế tài chính của công ty không cho dùng hóa đơn từ ngưỡng trên đã trả người bán bằng tiền mặt");
    }
  }
  return { errors, warnings, vatNonDeductible, citNonDeductible };
}

export function splitPurchaseWarning(sameDayCashTotal: Vnd, threshold: Vnd) {
  return sameDayCashTotal >= threshold
    ? `Các hóa đơn trả tiền mặt của cùng người bán trong cùng ngày cộng lại ${formatVnd(sameDayCashTotal)}, từ ${formatVnd(threshold)} trở lên: vẫn phải có chứng từ thanh toán không dùng tiền mặt (chống chia nhỏ hóa đơn)`
    : null;
}

export function vatRateProblem(rate: string, onDate: string, table: { rate: string; validFrom: string | null; validTo: string | null }[]) {
  const rules = table.filter((r) => r.rate === rate);
  if (rules.length === 0) return `Thuế suất ${rate} không có trong bảng thuế suất`;
  const valid = rules.some((r) => (!r.validFrom || r.validFrom <= onDate) && (!r.validTo || onDate <= r.validTo));
  if (valid) return null;
  const until = rules.map((r) => r.validTo).filter(Boolean).join(", ");
  return `Thuế suất ${rate}% không còn áp dụng tại ngày ${onDate}${until ? ` (hiệu lực đến ${until})` : ""}`;
}

export function pitWithholding(
  payeeType: "EMPLOYEE" | "SUPPLIER" | "INDIVIDUAL",
  amount: Vnd,
  rule: { threshold: Vnd; ratePercent: number; validFrom?: string; today: string },
) {
  if (payeeType !== "INDIVIDUAL" || amount < rule.threshold) return null;
  if (rule.validFrom && rule.today < rule.validFrom) return null;
  const withheld = (amount * BigInt(rule.ratePercent) * 2n + 100n) / 200n;
  return withheld;
}

export type Authorization = {
  scope: "DIRECTOR" | "CHIEF_ACCOUNTANT";
  maxAmount: Vnd;
  validFrom: string;
  validTo: string;
  revoked: boolean;
};

export function authorizationProblem(auth: Authorization | null, need: { scope: Authorization["scope"]; amount: Vnd; on: string }) {
  if (!auth) return "Không có văn bản ủy quyền còn hiệu lực";
  if (auth.revoked) return "Văn bản ủy quyền đã bị thu hồi";
  if (auth.scope !== need.scope) return "Văn bản ủy quyền không đúng phạm vi ký";
  if (need.on < auth.validFrom || need.on > auth.validTo) return `Văn bản ủy quyền chỉ có hiệu lực từ ${auth.validFrom} đến ${auth.validTo}`;
  if (need.amount > auth.maxAmount) return `Số tiền ${formatVnd(need.amount)} vượt hạn mức ủy quyền ${formatVnd(auth.maxAmount)}`;
  return null;
}

export function maskAccount(last4: string | null | undefined) {
  return last4 ? `****${last4}` : "—";
}

export function invoiceTotalProblem(invoiceTotals: Vnd[], requestTotal: Vnd) {
  if (invoiceTotals.length === 0) return "Đơn thanh toán cần ít nhất một hóa đơn";
  const sum = invoiceTotals.reduce((a, b) => a + b, 0n);
  if (sum !== requestTotal) {
    return `Tổng hóa đơn ${formatVnd(sum)} không khớp tổng đơn ${formatVnd(requestTotal)} (lệch ${formatVnd(sum - requestTotal)})`;
  }
  return null;
}

export function reviewReservationTarget(kind: FinanceKind, approvedTotal: Vnd, advancePaid: Vnd) {
  return kind === "SETTLEMENT" ? maxVnd(0n, approvedTotal - advancePaid) : approvedTotal;
}

export function settle(approvedTotal: Vnd, advancePaid: Vnd) {
  const difference = approvedTotal - advancePaid;
  const outcome = difference > 0n ? "PAY_EXTRA" : difference < 0n ? "REFUND" : "EVEN";
  return { difference, outcome, payable: maxVnd(0n, difference) } as const;
}

export function paymentStatusOf(payable: Vnd, paid: Vnd) {
  if (paid < 0n || paid > payable) throw new RangeError("Số đã chi phải trong khoảng 0 đến số phải chi");
  if (payable === 0n) return "NOT_REQUIRED" as const;
  if (paid === 0n) return "UNPAID" as const;
  return paid === payable ? ("PAID" as const) : ("PARTIALLY_PAID" as const);
}

export function budgetAvailability(budget: { plan: Vnd; reserved: Vnd; consumed: Vnd } | null, required: Vnd) {
  const available = budget ? budget.plan - budget.reserved - budget.consumed : 0n;
  const over = required > 0n && required > available;
  return { available, over, overBy: over ? required - maxVnd(available, 0n) : 0n };
}

export function advanceDueDateProblem(dueDate: string | null | undefined, today: string, maxDays: number) {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return "Nhập hạn hoàn ứng";
  if (dueDate <= today) return "Hạn hoàn ứng phải sau ngày hôm nay";
  if (dueDate > addDays(today, maxDays)) return `Hạn hoàn ứng tối đa ${maxDays} ngày kể từ hôm nay`;
  return null;
}

export function advanceEligibilityProblem(input: {
  openAdvances: { code: string; dueDate: string }[];
  inFlightAdvanceCodes: string[];
  today: string;
  maxOpen: number;
}) {
  const overdue = input.openAdvances.find((a) => a.dueDate < input.today);
  if (overdue) return `Khoản tạm ứng ${overdue.code} đã quá hạn hoàn ứng; phải quyết toán trước khi tạm ứng tiếp`;
  const outstanding = input.openAdvances.length + input.inFlightAdvanceCodes.length;
  if (outstanding >= input.maxOpen) {
    const codes = [...input.openAdvances.map((a) => a.code), ...input.inFlightAdvanceCodes].join(", ");
    return `Bạn đang có ${outstanding} khoản tạm ứng chưa quyết toán (${codes}); tối đa ${input.maxOpen}`;
  }
  return null;
}

export type ApprovedLine = { quantity: string; unitPrice: Vnd; vatRate: VatRate };

export function reductionProblem(current: ApprovedLine, next: { quantity: string; unitPrice: Vnd }, reason: string) {
  if (!reason.trim()) return "Ghi lý do duyệt giảm";
  if (next.unitPrice < 0n) return "Đơn giá không được âm";
  if (compareQuantity(next.quantity, "0") < 0) return "Số lượng không được âm";
  if (compareQuantity(next.quantity, current.quantity) > 0) return "Chỉ được giảm số lượng, không được tăng";
  if (next.unitPrice > current.unitPrice) return "Chỉ được giảm đơn giá, không được tăng";
  const before = computeLine(current).totalAmount;
  const after = computeLine({ ...next, vatRate: current.vatRate }).totalAmount;
  if (after >= before) return "Số mới phải nhỏ hơn số đang được duyệt";
  return null;
}

export function voucherMethodProblem(input: {
  method: "CASH" | "TRANSFER";
  payeeType: "EMPLOYEE" | "SUPPLIER" | "INDIVIDUAL";
  amount: Vnd;
  invoiceTotals: Vnd[];
  nonCashThreshold: Vnd;
}) {
  if (input.method === "TRANSFER" || input.payeeType !== "SUPPLIER") return null;
  const large = input.amount >= input.nonCashThreshold || input.invoiceTotals.some((t) => t >= input.nonCashThreshold);
  return large
    ? `Trả nhà cung cấp cho hóa đơn hoặc khoản chi từ ${formatVnd(input.nonCashThreshold)} phải chuyển khoản (ủy nhiệm chi): thanh toán tiền mặt thì không được khấu trừ thuế GTGT đầu vào và không được tính chi phí được trừ`
    : null;
}

export function segregationProblem(input: {
  stage: "PREPARE" | "SIGN" | "CONFIRM" | "SETTLE";
  actorId: string;
  requesterId: string;
  approverIds: string[];
  preparedById?: string;
  signerIds?: string[];
}) {
  if (input.actorId === input.requesterId) return "Người làm đơn không được tự lập, ký duyệt hay chi tiền cho đơn của mình";
  if (input.stage === "PREPARE" && input.approverIds.includes(input.actorId)) {
    return "Người đã duyệt đơn không được lập phiếu chi cho đơn đó";
  }
  if ((input.stage === "SIGN" || input.stage === "CONFIRM") && input.preparedById === input.actorId) {
    return "Người lập phiếu không được tự ký duyệt hay tự chi phiếu của mình";
  }
  if (input.stage === "SIGN" && input.signerIds?.includes(input.actorId)) {
    return "Một người chỉ được ký một ô trên phiếu chi";
  }
  if (input.stage === "CONFIRM" && input.signerIds?.includes(input.actorId)) {
    return "Thủ quỹ chi tiền phải khác người đã ký duyệt phiếu";
  }
  return null;
}

export function voucherCode(series: string, year: number, number: number) {
  return `${series}-${year}-${String(number).padStart(4, "0")}`;
}

export type LinkTarget = "PAYMENT" | "ADVANCE";

export function linkTargetOf(source: { typeCode: string; kind: FinanceKind | null }): LinkTarget | null {
  if (source.kind === "PURCHASE") return "PAYMENT";
  if (source.typeCode === "CONG_TAC") return "ADVANCE";
  return null;
}

export function linkSourceProblem(input: {
  status: string;
  sourceRequesterId: string;
  actorId: string;
  actorRoles: string[];
  target: LinkTarget | null;
  wanted: LinkTarget;
}) {
  if (input.target !== input.wanted) return "Đơn gốc không lập được loại đơn này";
  if (!["APPROVED", "COMPLETED"].includes(input.status)) return "Đơn gốc chưa được duyệt xong";
  const purchaser = input.wanted === "PAYMENT" && input.actorRoles.includes("purchaser");
  if (input.sourceRequesterId !== input.actorId && !purchaser) return "Chỉ người lập đơn gốc hoặc nhân viên mua hàng được lập đơn từ đơn này";
  return null;
}

export function linkCapProblem(input: { cap: Vnd | null; used: Vnd; requested: Vnd; sourceCode: string }) {
  if (input.cap == null) return null;
  const left = maxVnd(0n, input.cap - input.used);
  if (input.requested <= left) return null;
  return `Đơn gốc ${input.sourceCode} được duyệt ${formatVnd(input.cap)}, đã đề nghị hoặc đã chi ${formatVnd(input.used)}, chỉ còn ${formatVnd(left)}; đơn này đề nghị ${formatVnd(input.requested)}`;
}

export function defaultSettlementDue(tripEnd: string | null, today: string, maxDays: number) {
  const limit = addDays(today, maxDays);
  const wanted = tripEnd && /^\d{4}-\d{2}-\d{2}$/.test(tripEnd) ? addDays(tripEnd, 5) : limit;
  if (wanted <= today) return addDays(today, 1);
  return wanted > limit ? limit : wanted;
}

export function invoiceComparison(input: { invoiceTotal: Vnd; invoiceCount: number; proposed: Vnd | null; approved: Vnd | null }) {
  if (input.invoiceCount === 0) return null;
  const base = input.approved ?? input.proposed;
  if (base == null || input.invoiceTotal === base) return null;
  const label = input.approved != null ? "số được duyệt" : "tổng đề nghị";
  if (input.invoiceTotal > base) {
    return `Tổng hóa đơn ${formatVnd(input.invoiceTotal)} vượt ${label} ${formatVnd(base)} là ${formatVnd(input.invoiceTotal - base)}: chỉ được chi tối đa ${formatVnd(base)}; phần vượt cần phê duyệt bổ sung hoặc hóa đơn điều chỉnh của người bán`;
  }
  return `Tổng hóa đơn ${formatVnd(input.invoiceTotal)} thấp hơn ${label} ${formatVnd(base)}: chỉ được chi theo giá trị hóa đơn hợp lệ, thiếu ${formatVnd(base - input.invoiceTotal)}`;
}

export function voucherInvoiceProblem(input: { invoiceCount: number; invoiceTotal: Vnd; committedAfter: Vnd }) {
  if (input.invoiceCount === 0 || input.committedAfter <= input.invoiceTotal) return null;
  return `Tổng chi ${formatVnd(input.committedAfter)} sẽ vượt tổng hóa đơn hợp lệ ${formatVnd(input.invoiceTotal)} của đơn; mọi khoản chi phải có chứng từ hợp lệ theo Luật Kế toán 2015`;
}

export function isChartAccount(regime: AccountingRegime, account: string) {
  return Object.hasOwn(CHART_OF_ACCOUNTS[regime], account);
}

export function defaultPostings(input: {
  regime: AccountingRegime;
  kind: FinanceKind;
  payeeType: "EMPLOYEE" | "SUPPLIER" | "INDIVIDUAL";
  method: "CASH" | "TRANSFER";
  amount: Vnd;
  deductibleVat: Vnd;
  typeDebitAccount: string | null;
}): PostingLine[] {
  const credit = MONEY_ACCOUNT_BY_METHOD[input.method];
  const amount = input.amount.toString();
  let debit: string;
  if (input.kind === "ADVANCE" || input.kind === "SETTLEMENT") debit = "141";
  else if (input.payeeType === "SUPPLIER") debit = "331";
  else debit = input.typeDebitAccount && isChartAccount(input.regime, input.typeDebitAccount) ? input.typeDebitAccount : DEFAULT_EXPENSE_ACCOUNT[input.regime];
  const splitVat = debit !== "141" && debit !== "331" && input.deductibleVat > 0n && input.deductibleVat < input.amount;
  const debits: PostingLine[] = splitVat
    ? [
        { side: "DEBIT", account: debit, amount: (input.amount - input.deductibleVat).toString() },
        { side: "DEBIT", account: "1331", amount: input.deductibleVat.toString() },
      ]
    : [{ side: "DEBIT", account: debit, amount }];
  return [...debits, { side: "CREDIT", account: credit, amount }];
}

export function voucherVat(input: { committedBefore: Vnd; amount: Vnd; invoiceTotal: Vnd; deductibleVat: Vnd }) {
  return input.committedBefore === 0n && input.amount === input.invoiceTotal ? input.deductibleVat : 0n;
}

export function reversePostings(lines: PostingLine[]): PostingLine[] {
  return lines.map((l) => ({ ...l, side: l.side === "DEBIT" ? "CREDIT" : "DEBIT" }));
}

export function postingProblem(
  lines: PostingLine[],
  voucher: { regime: AccountingRegime; method: "CASH" | "TRANSFER"; kind: "PAYMENT" | "REVERSAL"; amount: Vnd },
) {
  if (lines.length < 2 || lines.length > 10) return "Định khoản cần từ 2 đến 10 dòng";
  const totals = { DEBIT: 0n, CREDIT: 0n };
  for (const line of lines) {
    if (!isChartAccount(voucher.regime, line.account)) return `Tài khoản ${line.account} không có trong danh mục tài khoản đang dùng (${voucher.regime})`;
    if (!/^\d{1,15}$/.test(line.amount) || BigInt(line.amount) <= 0n) return `Số tiền dòng ${line.account} phải là số nguyên dương`;
    totals[line.side] += BigInt(line.amount);
  }
  if (totals.DEBIT !== voucher.amount || totals.CREDIT !== voucher.amount) {
    return `Tổng Nợ ${formatVnd(totals.DEBIT)} và tổng Có ${formatVnd(totals.CREDIT)} phải cùng bằng số tiền phiếu ${formatVnd(voucher.amount)}`;
  }
  const moneySide = voucher.kind === "PAYMENT" ? "CREDIT" : "DEBIT";
  const moneyPrefix = MONEY_ACCOUNT_BY_METHOD[voucher.method].slice(0, 3);
  const isMoney = (account: string) => account.startsWith("111") || account.startsWith("112");
  for (const line of lines) {
    if (line.side === moneySide && !line.account.startsWith(moneyPrefix)) {
      return `Phiếu ${voucher.method === "CASH" ? "chi tiền mặt" : "ủy nhiệm chi"} phải ghi ${moneySide === "CREDIT" ? "Có" : "Nợ"} tài khoản ${moneyPrefix}x`;
    }
    if (line.side !== moneySide && isMoney(line.account)) return "Không ghi tài khoản tiền ở cả hai bên của phiếu chi";
  }
  return null;
}
