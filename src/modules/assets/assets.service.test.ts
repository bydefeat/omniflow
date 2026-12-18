import assert from "node:assert/strict";
import test from "node:test";

import { classifyAsset, formatAssetCode, formatHandoverCode, nextSequence, unitsAvailable } from "./assets.service";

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
