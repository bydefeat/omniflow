import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatVnd, lineAmount, parseVnd, readVnd, sumVnd, vatAmount } from "./money.lib";

describe("money.lib", () => {
  it("parses whole-dong amounts and rejects fractions or garbage", () => {
    assert.equal(parseVnd("12.500.000"), 12_500_000n);
    assert.equal(parseVnd(" 12500000 đ"), 12_500_000n);
    assert.equal(parseVnd(42), 42n);
    assert.throws(() => parseVnd(1.5));
    assert.throws(() => parseVnd("1,5"));
    assert.throws(() => parseVnd("abc"));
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
});
