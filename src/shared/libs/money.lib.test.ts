import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  compareQuantity,
  computeLine,
  computeTotals,
  formatVnd,
  isPositiveQuantity,
  lineAmount,
  normalizeQuantity,
  parseVnd,
  readVnd,
  readVndOnVoucher,
  sumVnd,
  vatAmount,
} from "./money.lib";

describe("money.lib", () => {
  it("parses whole-dong amounts and rejects fractions or garbage", () => {
    assert.equal(parseVnd("12.500.000"), 12_500_000n);
    assert.equal(parseVnd(" 12500000 đ"), 12_500_000n);
    assert.equal(parseVnd(42), 42n);
    assert.throws(() => parseVnd(1.5));
    assert.throws(() => parseVnd("1,5"));
    assert.throws(() => parseVnd("abc"));
    assert.equal(parseVnd("20000000.00"), 20_000_000n);
    assert.equal(parseVnd("1.000"), 1000n);
    assert.throws(() => parseVnd("1500000.5"));
    assert.throws(() => parseVnd("1000000000000000000"));
  });

  it("multiplies decimal quantities without floating point and rounds half up", () => {
    assert.equal(lineAmount("3", 1_000_000n), 3_000_000n);
    assert.equal(lineAmount("1.5", 33_333n), 50_000n);
    assert.equal(lineAmount("0.01", 50n), 1n);
    assert.equal(lineAmount("0.01", 49n), 0n);
    assert.equal(lineAmount(0.1, 3n), 0n);
    assert.throws(() => lineAmount("1.234", 10n));
    assert.throws(() => lineAmount("1", -1n));
  });

  it("computes VAT per line rounded half up", () => {
    assert.equal(vatAmount(1_000_000n, "10"), 100_000n);
    assert.equal(vatAmount(12_345n, "8"), 988n);
    assert.equal(vatAmount(10n, "5"), 1n);
    assert.equal(vatAmount(1_000_000n, "KCT"), 0n);
    assert.equal(vatAmount(1_000_000n, "0"), 0n);
  });

  it("sums exactly beyond the safe JavaScript integer range", () => {
    assert.equal(sumVnd([9_007_199_254_740_993n, 1n]), 9_007_199_254_740_994n);
  });

  it("formats with dot separators", () => {
    assert.equal(formatVnd(12_500_000n), "12.500.000 đ");
    assert.equal(formatVnd("0"), "0 đ");
    assert.equal(formatVnd(-1500n), "-1.500 đ");
    assert.equal(formatVnd(null), "—");
  });

  it("reads amounts in Vietnamese words", () => {
    const cases: [bigint, string][] = [
      [0n, "Không đồng"],
      [5n, "Năm đồng"],
      [10n, "Mười đồng"],
      [15n, "Mười lăm đồng"],
      [21n, "Hai mươi mốt đồng"],
      [24n, "Hai mươi bốn đồng"],
      [25n, "Hai mươi lăm đồng"],
      [105n, "Một trăm linh năm đồng"],
      [110n, "Một trăm mười đồng"],
      [1_001n, "Một nghìn không trăm linh một đồng"],
      [1_000_000n, "Một triệu đồng"],
      [12_500_000n, "Mười hai triệu năm trăm nghìn đồng"],
      [1_000_000_001n, "Một tỷ không trăm linh một đồng"],
      [2_050_000_000n, "Hai tỷ không trăm năm mươi triệu đồng"],
      [1_000_000_000_000n, "Một nghìn tỷ đồng"],
      [-35_000n, "Âm ba mươi lăm nghìn đồng"],
    ];
    for (const [value, words] of cases) assert.equal(readVnd(value), words);
  });

  it("appends chẵn on vouchers only for whole thousands", () => {
    assert.equal(readVndOnVoucher(12_500_000n), "Mười hai triệu năm trăm nghìn đồng chẵn");
    assert.equal(readVndOnVoucher(12_500_500n), "Mười hai triệu năm trăm nghìn năm trăm đồng");
    assert.equal(readVndOnVoucher(0n), "Không đồng");
  });

  it("normalizes and compares quantities exactly", () => {
    const cases: [string | number, string][] = [
      ["1", "1.00"],
      ["01.5", "1.50"],
      ["2,25", "2.25"],
      [0.1, "0.10"],
      ["99999999.99", "99999999.99"],
    ];
    for (const [input, expected] of cases) assert.equal(normalizeQuantity(input), expected);
    for (const bad of ["", "-1", "1.234", "1e3", "123456789", "abc"]) assert.throws(() => normalizeQuantity(bad));
    assert.equal(compareQuantity("1.5", "1.50"), 0);
    assert.equal(compareQuantity("1.49", "1.5"), -1);
    assert.equal(compareQuantity("2", "1.99"), 1);
    assert.equal(isPositiveQuantity("0.00"), false);
    assert.equal(isPositiveQuantity("0.01"), true);
    assert.equal(isPositiveQuantity("x"), false);
  });

  it("computes line pre-tax, VAT and total, and request totals", () => {
    const cases: [string, bigint, "0" | "5" | "8" | "10" | "KCT", bigint, bigint][] = [
      ["2", 15_000_000n, "10", 30_000_000n, 3_000_000n],
      ["1.5", 33_333n, "8", 50_000n, 4_000n],
      ["3", 12_345n, "8", 37_035n, 2_963n],
      ["1", 5_000_000n, "KCT", 5_000_000n, 0n],
      ["1", 999n, "5", 999n, 50n],
      ["0.01", 49n, "10", 0n, 0n],
    ];
    for (const [quantity, unitPrice, vatRate, amount, tax] of cases) {
      assert.deepEqual(computeLine({ quantity, unitPrice, vatRate }), { amount, taxAmount: tax, totalAmount: amount + tax });
    }
    const totals = computeTotals([
      computeLine({ quantity: "2", unitPrice: 15_000_000n, vatRate: "10" }),
      computeLine({ quantity: "1", unitPrice: 2_000_000n, vatRate: "KCT" }),
    ]);
    assert.deepEqual(totals, { amount: 32_000_000n, taxAmount: 3_000_000n, totalAmount: 35_000_000n });
  });
});
