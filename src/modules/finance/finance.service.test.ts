import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_FINANCE_SETTINGS, ORGANIZATION } from "./finance.constant";
import {
  addDays,
  advanceDueDateProblem,
  advanceEligibilityProblem,
  budgetAvailability,
  authorizationProblem,
  checkInvoice,
  defaultPostings,
  postingProblem,
  reversePostings,
  type InvoiceDraft,
  invoiceTotalProblem,
  isValidTaxCode,
  maskAccount,
  normalizeInvoiceNumber,
  paymentStatusOf,
  pitWithholding,
  reductionProblem,
  reviewReservationTarget,
  segregationProblem,
  settle,
  splitPurchaseWarning,
  vatRateProblem,
  voucherCode,
  voucherMethodProblem,
  vnDate,
} from "./finance.service";

describe("isValidTaxCode", () => {
  it("checks the official check digit, branches and personal ids", () => {
    const cases: [string, boolean, boolean?][] = [
      ["0100112437", true],
      ["0100109106", true],
      ["0101248141", true],
      ["0100112438", false],
      ["0101248141-001", true],
      ["0101248141-000", false],
      ["0101248142-001", false],
      ["010124814", false],
      ["01012481410", false],
      ["079203012345", false],
      ["079203012345", true, true],
      ["abcdefghij", false],
      [ORGANIZATION.taxCode, true],
    ];
    for (const [code, valid, allowPersonal] of cases) {
      assert.equal(isValidTaxCode(code, { allowPersonal }), valid, code);
    }
  });
});

describe("checkInvoice", () => {
  const rules = {
    today: "2026-12-18",
    companyTaxCode: ORGANIZATION.taxCode,
    vatThreshold: 5_000_000n,
    citThreshold: 5_000_000n,
    blockCashAtThreshold: false,
  };
  const base: InvoiceDraft = {
    templateCode: "1",
    symbol: "C26TAA",
    number: "123",
    issueDate: "2026-12-01",
    sellerTaxCode: "0101248141",
    sellerName: "Công ty FPT",
    buyerTaxCode: ORGANIZATION.taxCode,
    subtotalAmount: 10_000_000n,
    taxAmount: 1_000_000n,
    paymentMethod: "NON_CASH",
    relation: "ORIGINAL",
    original: null,
  };
  const show = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? String(x) : x));

  it("accepts a correct deductible e-invoice", () => {
    assert.deepEqual(checkInvoice(base, rules), { errors: [], warnings: [], vatNonDeductible: false, citNonDeductible: false });
  });

  it("blocks malformed fields", () => {
    const cases: [Partial<InvoiceDraft>, RegExp][] = [
      [{ templateCode: "0" }, /mẫu số/],
      [{ symbol: "1C26TA" }, /6 ký tự/],
      [{ symbol: "c26taa" }, /6 ký tự/],
      [{ symbol: "C26ZAA" }, /6 ký tự/],
      [{ symbol: "C26TA1" }, /6 ký tự/],
      [{ issueDate: "2026-12-19" }, /sau ngày hôm nay/],
      [{ number: "000" }, /Số hóa đơn/],
      [{ number: "123456789" }, /Số hóa đơn/],
      [{ sellerTaxCode: "010124814" }, /Mã số thuế người bán/],
      [{ sellerName: "  " }, /tên người bán/],
      [{ buyerTaxCode: "12345" }, /người mua không hợp lệ/],
      [{ subtotalAmount: -1n }, /âm/],
      [{ subtotalAmount: 0n, taxAmount: 0n }, /khác 0/],
      [{ relation: "REPLACEMENT" }, /bị thay thế/],
      [{ relation: "REPLACEMENT", original: { templateCode: "1", symbol: "X", number: "1" } }, /hóa đơn gốc/],
      [{ original: { templateCode: "1", symbol: "C26TAA", number: "1" } }, /Hóa đơn gốc không ghi/],
    ];
    for (const [patch, pattern] of cases) {
      const result = checkInvoice({ ...base, ...patch }, rules);
      assert.match(result.errors.join(" | "), pattern, show(patch));
    }
  });

  it("allows negative adjustment invoices only", () => {
    const adjustment = {
      ...base,
      relation: "ADJUSTMENT" as const,
      original: { templateCode: "1", symbol: "C26TAA", number: "100" },
      subtotalAmount: -1_000_000n,
      taxAmount: -100_000n,
    };
    assert.deepEqual(checkInvoice(adjustment, rules).errors, []);
  });

  it("warns and flags non-deductible invoices instead of blocking", () => {
    const cases: [Partial<InvoiceDraft>, RegExp, boolean, boolean][] = [
      [{ symbol: "C25TAA" }, /khác năm lập/, false, false],
      [{ sellerTaxCode: "0101248142" }, /chữ số kiểm tra/i, false, false],
      [{ sellerTaxCode: "079203012345" }, /^$/, false, false],
      [{ buyerTaxCode: null }, /mã số thuế công ty/, true, true],
      [{ buyerTaxCode: "0100112437" }, /mã số thuế công ty/, true, true],
      [{ paymentMethod: "CASH" }, /không được khấu trừ.*\|.*chi phí được trừ/, true, true],
      [{ paymentMethod: "CASH", subtotalAmount: 4_000_000n, taxAmount: 400_000n }, /^$/, false, false],
    ];
    for (const [patch, pattern, vat, cit] of cases) {
      const result = checkInvoice({ ...base, ...patch }, rules);
      assert.deepEqual(result.errors, [], show(patch));
      assert.match(result.warnings.join(" | "), pattern, show(patch));
      assert.equal(result.vatNonDeductible, vat, show(patch));
      assert.equal(result.citNonDeductible, cit, show(patch));
    }
  });

  it("applies the non-cash threshold on the amount including VAT, and can block by policy", () => {
    const below = { ...base, subtotalAmount: 4_545_454n, taxAmount: 454_545n, paymentMethod: "CASH" as const };
    assert.equal(checkInvoice(below, rules).vatNonDeductible, false);
    const at = { ...below, taxAmount: 454_546n };
    assert.equal(checkInvoice(at, rules).vatNonDeductible, true);
    assert.match(checkInvoice(at, { ...rules, blockCashAtThreshold: true }).errors.join(), /Quy chế tài chính/);
  });

  it("warns about split purchases from the same seller on the same day", () => {
    assert.equal(splitPurchaseWarning(4_999_999n, 5_000_000n), null);
    assert.match(splitPurchaseWarning(5_000_000n, 5_000_000n) ?? "", /chia nhỏ/);
  });

  it("normalizes invoice numbers so leading zeros cannot bypass duplicate checks", () => {
    assert.equal(normalizeInvoiceNumber("00000123"), "123");
    assert.equal(normalizeInvoiceNumber("123"), "123");
    assert.equal(normalizeInvoiceNumber("0"), null);
    assert.equal(normalizeInvoiceNumber("12a"), null);
  });

  it("requires invoices to add up exactly to the request total", () => {
    assert.equal(invoiceTotalProblem([20_000_000n, 15_000_000n], 35_000_000n), null);
    assert.match(invoiceTotalProblem([20_000_000n, 14_999_999n], 35_000_000n) ?? "", /lệch -1 đ/);
    assert.match(invoiceTotalProblem([], 1n) ?? "", /ít nhất một hóa đơn/);
  });
});

describe("tax tables", () => {
  const table = DEFAULT_FINANCE_SETTINGS.vatRates;
  it("applies VAT rates by date", () => {
    const cases: [string, string, RegExp | null][] = [
      ["10", "2026-12-18", null],
      ["8", "2026-12-31", null],
      ["8", "2027-01-01", /không còn áp dụng.*2026-12-31/],
      ["8", "2025-06-30", null],
      ["8", "2023-03-01", /không còn áp dụng/],
      ["KCT", "2030-01-01", null],
      ["7", "2026-01-01", /không có trong bảng/],
    ];
    for (const [rate, date, expected] of cases) {
      const problem = vatRateProblem(rate, date, table);
      if (expected) assert.match(problem ?? "", expected, `${rate}@${date}`);
      else assert.equal(problem, null, `${rate}@${date}`);
    }
  });

  it("precomputes PIT withholding for casual individuals only", () => {
    const rule = { threshold: 5_000_000n, ratePercent: 10, validFrom: "2026-07-01", today: "2026-12-18" };
    assert.equal(pitWithholding("INDIVIDUAL", 5_000_000n, rule), 500_000n);
    assert.equal(pitWithholding("INDIVIDUAL", 4_999_999n, rule), null);
    assert.equal(pitWithholding("INDIVIDUAL", 5_000_005n, rule), 500_001n);
    assert.equal(pitWithholding("EMPLOYEE", 9_000_000n, rule), null);
    assert.equal(pitWithholding("SUPPLIER", 9_000_000n, rule), null);
    assert.equal(pitWithholding("INDIVIDUAL", 9_000_000n, { ...rule, today: "2026-06-30" }), null);
  });
});

describe("spending authorization", () => {
  const auth = { scope: "DIRECTOR" as const, maxAmount: 200_000_000n, validFrom: "2026-01-01", validTo: "2026-12-31", revoked: false };
  it("checks scope, period, limit and revocation", () => {
    const need = { scope: "DIRECTOR" as const, amount: 30_000_000n, on: "2026-12-18" };
    assert.equal(authorizationProblem(auth, need), null);
    assert.match(authorizationProblem(null, need) ?? "", /Không có/);
    assert.match(authorizationProblem({ ...auth, revoked: true }, need) ?? "", /thu hồi/);
    assert.match(authorizationProblem(auth, { ...need, scope: "CHIEF_ACCOUNTANT" }) ?? "", /phạm vi/);
    assert.match(authorizationProblem(auth, { ...need, on: "2027-01-01" }) ?? "", /hiệu lực/);
    assert.match(authorizationProblem(auth, { ...need, amount: 200_000_001n }) ?? "", /vượt hạn mức/);
    assert.equal(authorizationProblem(auth, { ...need, amount: 200_000_000n }), null);
  });

  it("masks account numbers", () => {
    assert.equal(maskAccount("1234"), "****1234");
    assert.equal(maskAccount(null), "—");
  });
});

describe("budget and settlement arithmetic", () => {
  it("computes reservation targets per kind", () => {
    const cases: [Parameters<typeof reviewReservationTarget>[0], bigint, bigint, bigint][] = [
      ["PAYMENT", 35_000_000n, 0n, 35_000_000n],
      ["PURCHASE", 80_000_000n, 0n, 80_000_000n],
      ["ADVANCE", 10_000_000n, 0n, 10_000_000n],
      ["SETTLEMENT", 12_000_000n, 10_000_000n, 2_000_000n],
      ["SETTLEMENT", 8_000_000n, 10_000_000n, 0n],
    ];
    for (const [kind, approved, advancePaid, expected] of cases) {
      assert.equal(reviewReservationTarget(kind, approved, advancePaid), expected);
    }
  });

  it("decides the settlement outcome", () => {
    assert.deepEqual(settle(12_000_000n, 10_000_000n), { difference: 2_000_000n, outcome: "PAY_EXTRA", payable: 2_000_000n });
    assert.deepEqual(settle(8_000_000n, 10_000_000n), { difference: -2_000_000n, outcome: "REFUND", payable: 0n });
    assert.deepEqual(settle(10_000_000n, 10_000_000n), { difference: 0n, outcome: "EVEN", payable: 0n });
  });

  it("derives payment status and refuses overpayment", () => {
    assert.equal(paymentStatusOf(30_000_000n, 0n), "UNPAID");
    assert.equal(paymentStatusOf(30_000_000n, 1n), "PARTIALLY_PAID");
    assert.equal(paymentStatusOf(30_000_000n, 30_000_000n), "PAID");
    assert.equal(paymentStatusOf(0n, 0n), "NOT_REQUIRED");
    assert.throws(() => paymentStatusOf(30_000_000n, 30_000_001n));
    assert.throws(() => paymentStatusOf(30_000_000n, -1n));
  });

  it("measures available budget", () => {
    const budget = { plan: 100_000_000n, reserved: 60_000_000n, consumed: 10_000_000n };
    assert.deepEqual(budgetAvailability(budget, 30_000_000n), { available: 30_000_000n, over: false, overBy: 0n });
    assert.deepEqual(budgetAvailability(budget, 35_000_000n), { available: 30_000_000n, over: true, overBy: 5_000_000n });
    assert.deepEqual(budgetAvailability(null, 1n), { available: 0n, over: true, overBy: 1n });
    assert.deepEqual(budgetAvailability(budget, -5_000_000n), { available: 30_000_000n, over: false, overBy: 0n });
    assert.deepEqual(
      budgetAvailability({ plan: 10n, reserved: 20n, consumed: 0n }, 5n),
      { available: -10n, over: true, overBy: 5n },
    );
  });
});

describe("advance rules", () => {
  it("validates the settlement due date", () => {
    assert.equal(advanceDueDateProblem("2027-01-10", "2026-12-18", 30), null);
    assert.match(advanceDueDateProblem(null, "2026-12-18", 30) ?? "", /Nhập hạn/);
    assert.match(advanceDueDateProblem("2026-12-18", "2026-12-18", 30) ?? "", /sau ngày hôm nay/);
    assert.match(advanceDueDateProblem("2027-01-18", "2026-12-18", 30) ?? "", /tối đa 30 ngày/);
    assert.equal(advanceDueDateProblem("2027-01-17", "2026-12-18", 30), null);
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  });

  it("limits outstanding and overdue advances", () => {
    const today = "2026-12-18";
    assert.equal(advanceEligibilityProblem({ openAdvances: [], inFlightAdvanceCodes: [], today, maxOpen: 1 }), null);
    assert.match(
      advanceEligibilityProblem({ openAdvances: [{ code: "REQ-1", dueDate: "2027-01-01" }], inFlightAdvanceCodes: [], today, maxOpen: 1 }) ?? "",
      /tối đa 1/,
    );
    assert.match(
      advanceEligibilityProblem({ openAdvances: [], inFlightAdvanceCodes: ["REQ-2"], today, maxOpen: 1 }) ?? "",
      /REQ-2/,
    );
    assert.match(
      advanceEligibilityProblem({ openAdvances: [{ code: "REQ-3", dueDate: "2026-12-17" }], inFlightAdvanceCodes: [], today, maxOpen: 5 }) ?? "",
      /quá hạn/,
    );
    assert.equal(
      advanceEligibilityProblem({ openAdvances: [{ code: "REQ-4", dueDate: "2026-12-18" }], inFlightAdvanceCodes: [], today, maxOpen: 2 }),
      null,
    );
  });
});

describe("approver reduction", () => {
  const current = { quantity: "2.00", unitPrice: 17_500_000n, vatRate: "KCT" as const };
  it("only allows strict decreases with a reason", () => {
    const cases: [{ quantity: string; unitPrice: bigint }, string, RegExp | null][] = [
      [{ quantity: "2", unitPrice: 15_000_000n }, "Giá thị trường thấp hơn", null],
      [{ quantity: "1", unitPrice: 17_500_000n }, "Chỉ cần 1 máy", null],
      [{ quantity: "0", unitPrice: 17_500_000n }, "Bỏ dòng này", null],
      [{ quantity: "2", unitPrice: 15_000_000n }, "  ", /lý do/],
      [{ quantity: "3", unitPrice: 10_000_000n }, "x", /không được tăng/],
      [{ quantity: "1", unitPrice: 18_000_000n }, "x", /không được tăng/],
      [{ quantity: "2", unitPrice: 17_500_000n }, "x", /nhỏ hơn/],
      [{ quantity: "-1", unitPrice: 1n }, "x", /âm|Số lượng/],
      [{ quantity: "1", unitPrice: -1n }, "x", /âm/],
    ];
    for (const [next, reason, expected] of cases) {
      let problem: string | null;
      try {
        problem = reductionProblem(current, next, reason);
      } catch (error) {
        problem = (error as Error).message;
      }
      if (expected) assert.match(problem ?? "", expected, `${next.quantity} × ${next.unitPrice}`);
      else assert.equal(problem, null, `${next.quantity} × ${next.unitPrice}`);
    }
  });
});

describe("payment controls", () => {
  it("forces bank transfer for large supplier payments", () => {
    const base = { method: "CASH" as const, payeeType: "SUPPLIER" as const, amount: 4_999_999n, invoiceTotals: [], nonCashThreshold: 5_000_000n };
    assert.equal(voucherMethodProblem(base), null);
    assert.match(voucherMethodProblem({ ...base, amount: 5_000_000n }) ?? "", /chuyển khoản/);
    assert.match(voucherMethodProblem({ ...base, amount: 1_000_000n, invoiceTotals: [6_000_000n] }) ?? "", /chuyển khoản/);
    assert.equal(voucherMethodProblem({ ...base, amount: 9_000_000n, method: "TRANSFER" }), null);
    assert.equal(voucherMethodProblem({ ...base, amount: 9_000_000n, payeeType: "EMPLOYEE" }), null);
  });

  it("separates requester, approvers, preparer, signers and cashier", () => {
    const base = { actorId: "acc", requesterId: "emp", approverIds: ["lead", "cfo"] };
    const cases: [Parameters<typeof segregationProblem>[0], RegExp | null][] = [
      [{ ...base, stage: "PREPARE" }, null],
      [{ ...base, stage: "PREPARE", actorId: "emp" }, /Người làm đơn/],
      [{ ...base, stage: "PREPARE", actorId: "cfo" }, /đã duyệt đơn/],
      [{ ...base, stage: "SIGN", actorId: "kt", preparedById: "acc" }, null],
      [{ ...base, stage: "SIGN", actorId: "acc", preparedById: "acc" }, /người lập/i],
      [{ ...base, stage: "SIGN", actorId: "kt", preparedById: "acc", signerIds: ["kt"] }, /một ô/],
      [{ ...base, stage: "CONFIRM", actorId: "tq", preparedById: "acc", signerIds: ["kt", "ceo"] }, null],
      [{ ...base, stage: "CONFIRM", actorId: "kt", preparedById: "acc", signerIds: ["kt", "ceo"] }, /Thủ quỹ/],
      [{ ...base, stage: "CONFIRM", actorId: "acc", preparedById: "acc" }, /người lập/i],
      [{ ...base, stage: "CONFIRM", actorId: "emp" }, /Người làm đơn/],
      [{ ...base, stage: "SETTLE", actorId: "emp" }, /Người làm đơn/],
    ];
    for (const [input, expected] of cases) {
      const problem = segregationProblem(input);
      if (expected) assert.match(problem ?? "", expected, JSON.stringify(input));
      else assert.equal(problem, null, JSON.stringify(input));
    }
  });

  it("formats voucher numbers per yearly register", () => {
    assert.equal(voucherCode("PC", 2026, 1), "PC-2026-0001");
    assert.equal(voucherCode("UNC", 2026, 12345), "UNC-2026-12345");
  });

  it("uses the Vietnam calendar day", () => {
    assert.equal(vnDate(new Date("2026-12-31T17:30:00Z")), "2027-01-01");
    assert.equal(vnDate(new Date("2026-12-31T16:59:00Z")), "2026-12-31");
  });
});

describe("định khoản phiếu chi", () => {
  const base = { regime: "TT99" as const, payeeType: "EMPLOYEE" as const, method: "CASH" as const, amount: 11_000_000n, deductibleVat: 0n, typeDebitAccount: null };

  it("tạm ứng: Nợ 141 / Có 1111", () => {
    assert.deepEqual(defaultPostings({ ...base, kind: "ADVANCE" }), [
      { side: "DEBIT", account: "141", amount: "11000000" },
      { side: "CREDIT", account: "1111", amount: "11000000" },
    ]);
  });

  it("trả nhà cung cấp bằng ủy nhiệm chi: Nợ 331 / Có 1121, không tách thuế", () => {
    const lines = defaultPostings({ ...base, kind: "PAYMENT", payeeType: "SUPPLIER", method: "TRANSFER", deductibleVat: 1_000_000n });
    assert.deepEqual(lines.map((l) => [l.side, l.account, l.amount]), [
      ["DEBIT", "331", "11000000"],
      ["CREDIT", "1121", "11000000"],
    ]);
  });

  it("chi phí có thuế được khấu trừ: tách Nợ 642 và Nợ 1331", () => {
    const lines = defaultPostings({ ...base, kind: "PAYMENT", deductibleVat: 1_000_000n });
    assert.deepEqual(lines.map((l) => [l.side, l.account, l.amount]), [
      ["DEBIT", "642", "10000000"],
      ["DEBIT", "1331", "1000000"],
      ["CREDIT", "1111", "11000000"],
    ]);
    assert.equal(postingProblem(lines, { regime: "TT99", method: "CASH", kind: "PAYMENT", amount: 11_000_000n }), null);
  });

  it("TT133 dùng 6422; tài khoản cấu hình theo loại đơn chỉ dùng khi có trong danh mục", () => {
    assert.equal(defaultPostings({ ...base, regime: "TT133", kind: "PAYMENT" })[0].account, "6422");
    assert.equal(defaultPostings({ ...base, kind: "PAYMENT", typeDebitAccount: "6427" })[0].account, "6427");
    assert.equal(defaultPostings({ ...base, regime: "TT133", kind: "PAYMENT", typeDebitAccount: "6427" })[0].account, "6422");
  });

  it("hoàn ứng chi bù: Nợ 141", () => {
    assert.equal(defaultPostings({ ...base, kind: "SETTLEMENT" })[0].account, "141");
  });

  it("chặn định khoản lệch, sai tài khoản, sai tài khoản tiền", () => {
    const v = { regime: "TT99" as const, method: "CASH" as const, kind: "PAYMENT" as const, amount: 1000n };
    assert.match(postingProblem([{ side: "DEBIT", account: "642", amount: "1000" }], v)!, /2 đến 10/);
    assert.match(postingProblem([{ side: "DEBIT", account: "999", amount: "1000" }, { side: "CREDIT", account: "1111", amount: "1000" }], v)!, /999/);
    assert.match(postingProblem([{ side: "DEBIT", account: "642", amount: "900" }, { side: "CREDIT", account: "1111", amount: "1000" }], v)!, /Tổng Nợ/);
    assert.match(postingProblem([{ side: "DEBIT", account: "642", amount: "1000" }, { side: "CREDIT", account: "1121", amount: "1000" }], v)!, /111x/);
    assert.match(postingProblem([{ side: "DEBIT", account: "1121", amount: "1000" }, { side: "CREDIT", account: "1111", amount: "1000" }], v)!, /cả hai bên/);
    assert.match(postingProblem([{ side: "DEBIT", account: "6428", amount: "1000" }, { side: "CREDIT", account: "1111", amount: "1000" }], { ...v, regime: "TT133" })!, /6428/);
    assert.match(postingProblem([{ side: "DEBIT", account: "642", amount: "0" }, { side: "CREDIT", account: "1111", amount: "0" }], { ...v, amount: 0n })!, /nguyên dương/);
  });

  it("phiếu hủy chi đảo bên Nợ/Có và ghi Nợ tài khoản tiền", () => {
    const lines = reversePostings(defaultPostings({ ...base, kind: "PAYMENT", payeeType: "SUPPLIER", method: "TRANSFER" }));
    assert.deepEqual(lines.map((l) => [l.side, l.account]), [["CREDIT", "331"], ["DEBIT", "1121"]]);
    assert.equal(postingProblem(lines, { regime: "TT99", method: "TRANSFER", kind: "REVERSAL", amount: 11_000_000n }), null);
  });
});
