import assert from "node:assert/strict";
import test from "node:test";

import {
  chargeMonths,
  classifyAsset,
  countDiscrepancy,
  depreciationFor,
  depreciationSchedule,
  formatAssetCode,
  formatHandoverCode,
  isPeriod,
  nextSequence,
  periodCharge,
  periodFromIndex,
  periodIndex,
  residualAt,
  unitsAvailable,
} from "./assets.service";

test("phân loại TSCĐ theo ngưỡng 30 triệu và 1 năm", () => {
  assert.equal(classifyAsset(30_000_000n, 12), "FIXED_ASSET");
  assert.equal(classifyAsset(29_999_999n, 60), "TOOL");
  assert.equal(classifyAsset(80_000_000n, 11), "TOOL");
});

test("mã tài sản và biên bản", () => {
  assert.equal(formatAssetCode("FIXED_ASSET", 2026, 7), "TS-2026-0007");
  assert.equal(formatAssetCode("TOOL", 2026, 12), "CC-2026-0012");
  assert.equal(formatHandoverCode(2026, 3), "BG-2026-0003");
  assert.equal(nextSequence([]), 1);
  assert.equal(nextSequence(["TS-2026-0009", "TS-2026-0010"]), 11);
});

test("số lượng còn được ghi tăng theo số lượng được duyệt", () => {
  assert.equal(unitsAvailable({ quantity: "5.00", approvedQuantity: "3.00" }, 1), 2);
  assert.equal(unitsAvailable({ quantity: "2.00", approvedQuantity: null }, 2), 0);
  assert.equal(unitsAvailable({ quantity: "1.50", approvedQuantity: null }, 0), 1);
});

const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);

test("kỳ khấu hao dạng YYYY-MM", () => {
  assert.equal(isPeriod("2026-01"), true);
  assert.equal(isPeriod("2026-13"), false);
  assert.equal(isPeriod("2026-1"), false);
  assert.equal(periodFromIndex(periodIndex("2026-12") + 1), "2027-01");
  assert.equal(periodFromIndex(periodIndex("2026-01-31") - 1), "2025-12");
});

test("đường thẳng: mức trích tháng = nguyên giá / số tháng, phần dư dồn vào tháng cuối", () => {
  const asset = { cost: 32_500_000n, months: 36, startDate: "2026-01-15" };
  const rows = depreciationSchedule(asset);
  assert.equal(rows.length, 36);
  assert.equal(rows[0].period, "2026-01");
  assert.equal(rows[0].amount, 902_777n);
  assert.equal(rows[34].amount, 902_777n);
  assert.equal(rows[35].period, "2028-12");
  assert.equal(rows[35].amount, 32_500_000n - 902_777n * 35n);
  assert.equal(sum(rows.map((r) => r.amount)), 32_500_000n);
  assert.equal(rows[35].accumulated, 32_500_000n);
  assert.equal(rows[35].remaining, 0n);
  for (const [i, row] of rows.entries()) {
    assert.equal(row.accumulated, sum(rows.slice(0, i + 1).map((r) => r.amount)));
    assert.equal(row.remaining, asset.cost - row.accumulated);
  }
});

test("tổng trích luôn bằng đúng nguyên giá với nhiều nguyên giá và số tháng", () => {
  for (const cost of [0n, 1n, 35n, 999_999n, 30_000_000n, 48_000_001n, 123_456_789_012n]) {
    for (const months of [1, 7, 12, 13, 36, 60, 97, 600]) {
      const rows = depreciationSchedule({ cost, months, startDate: "2025-03-01" });
      assert.equal(rows.length, months);
      assert.equal(sum(rows.map((r) => r.amount)), cost, `${cost}/${months}`);
      assert.ok(rows.every((r) => r.amount >= 0n && r.remaining >= 0n));
    }
  }
});

test("chưa đến tháng đưa vào sử dụng thì chưa trích, hết thời gian thì dừng", () => {
  const asset = { cost: 60_000_000n, months: 60, startDate: "2026-05-20" };
  assert.deepEqual(depreciationFor(asset, "2026-04"), { amount: 0n, accumulated: 0n, remaining: 60_000_000n });
  assert.equal(depreciationFor(asset, "2026-05").amount, 1_000_000n);
  assert.equal(depreciationFor(asset, "2031-04").amount, 1_000_000n);
  assert.deepEqual(depreciationFor(asset, "2031-05"), { amount: 0n, accumulated: 60_000_000n, remaining: 0n });
  assert.equal(depreciationFor(asset, "2040-01").amount, 0n);
});

test("thanh lý giữa kỳ: thôi trích từ tháng thanh lý, giá trị còn lại đúng", () => {
  const asset = { cost: 48_000_000n, months: 60, startDate: "2025-01-10", disposedDate: "2026-07-15" };
  assert.equal(depreciationFor(asset, "2026-06").amount, 800_000n);
  assert.equal(depreciationFor(asset, "2026-07").amount, 0n);
  assert.equal(depreciationFor(asset, "2027-01").amount, 0n);
  const rows = depreciationSchedule(asset);
  assert.equal(rows.length, 18);
  assert.equal(rows.at(-1)!.period, "2026-06");
  assert.equal(sum(rows.map((r) => r.amount)), 18n * 800_000n);
  assert.equal(residualAt(asset, "2026-07-15"), 48_000_000n - 18n * 800_000n);
  assert.equal(residualAt(asset, "2026-07-15") + rows.at(-1)!.accumulated, asset.cost);
});

test("thanh lý ngay tháng đưa vào sử dụng thì không trích, thanh lý sau khi hết khấu hao thì giá trị còn lại 0", () => {
  assert.equal(depreciationSchedule({ cost: 50_000_000n, months: 24, startDate: "2026-03-01", disposedDate: "2026-03-30" }).length, 0);
  assert.equal(residualAt({ cost: 50_000_000n, months: 24, startDate: "2026-03-01" }, "2026-03-30"), 50_000_000n);
  assert.equal(residualAt({ cost: 50_000_001n, months: 24, startDate: "2020-03-01" }, "2026-03-30"), 0n);
});

test("thanh lý vào tháng cuối: phần dư làm tròn không bị mất mà nằm trong giá trị còn lại", () => {
  const asset = { cost: 1_000_000n, months: 3, startDate: "2026-01-01" };
  assert.equal(residualAt(asset, "2026-03-05"), 1_000_000n - 333_333n * 2n);
  assert.equal(depreciationFor(asset, "2026-03").amount, 333_334n);
});

test("công cụ dụng cụ phân bổ tối đa 36 tháng, TSCĐ theo đúng thời gian sử dụng", () => {
  assert.equal(chargeMonths("TOOL", 96), 36);
  assert.equal(chargeMonths("TOOL", 24), 24);
  assert.equal(chargeMonths("FIXED_ASSET", 96), 96);
});

test("chênh lệch kiểm kê", () => {
  assert.equal(countDiscrepancy({ result: "FOUND", bookStatus: "IN_USE" }), null);
  assert.equal(countDiscrepancy({ result: "DAMAGED", bookStatus: "BROKEN" }), null);
  assert.equal(countDiscrepancy({ result: "MISSING", bookStatus: "IN_STOCK" }), "Thiếu so với sổ sách");
  assert.equal(countDiscrepancy({ result: "DAMAGED", bookStatus: "IN_USE" }), "Hư hỏng, sổ sách ghi đang dùng");
  assert.equal(countDiscrepancy({ result: "FOUND", bookStatus: "BROKEN" }), "Sổ sách ghi hỏng, thực tế dùng tốt");
  assert.equal(countDiscrepancy({ result: null, bookStatus: "IN_USE" }), null);
});

test("trích kỳ: chưa có kỳ khóa sổ thì chỉ trích tháng này, tài sản ghi muộn được trích bù từ kỳ khóa sổ đầu tiên", () => {
  const asset = { cost: 1_200_000n, months: 12, startDate: "2026-01-10" };
  assert.equal(periodCharge(asset, "2026-06", { sum: 0n, firstPeriod: null }).amount, 100_000n);
  assert.equal(periodCharge(asset, "2026-06", { sum: 0n, firstPeriod: "2026-01" }).amount, 600_000n);
  assert.equal(periodCharge(asset, "2026-06", { sum: 500_000n, firstPeriod: "2026-01" }).amount, 100_000n);
  assert.equal(periodCharge(asset, "2026-06", { sum: 0n, firstPeriod: "2026-04" }).amount, 300_000n);
  const old = { cost: 1_200_000n, months: 12, startDate: "2025-01-10" };
  assert.equal(periodCharge(old, "2026-06", { sum: 0n, firstPeriod: null }).amount, 0n);
  let posted = 0n;
  for (let i = 0; i < 12; i++) {
    const period = periodFromIndex(periodIndex("2026-01") + i);
    if (i === 3) continue;
    posted += periodCharge(asset, period, { sum: posted, firstPeriod: "2026-01" }).amount;
  }
  assert.equal(posted, 1_200_000n);
});
