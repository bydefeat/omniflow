import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type ConditionFacts, describeCondition, evaluateCondition, explainCondition } from "./request-types.service";
import { type Condition, conditionSchema } from "./request-types.validation";

const facts: ConditionFacts = {
  totalAmount: 80_000_000n,
  departmentCode: "PB_IT",
  urgency: "URGENT",
  form: { days: 5, supplier: "ACME", neededBy: "2026-12-31", money: "9007199254740993" },
};

describe("evaluateCondition", () => {
  const cases: [string, Condition | null, boolean][] = [
    ["không có điều kiện", null, true],
    ["tổng tiền >", { field: "totalAmount", op: ">", value: "50000000" }, true],
    ["tổng tiền <= ở biên", { field: "totalAmount", op: "<=", value: "80000000" }, true],
    ["tổng tiền <", { field: "totalAmount", op: "<", value: "80000000" }, false],
    ["phòng ban =", { field: "departmentCode", op: "=", value: "PB_IT" }, true],
    ["phòng ban in", { field: "departmentCode", op: "in", value: ["PB_KT", "PB_HC"] }, false],
    ["độ khẩn >= theo cấp", { field: "urgency", op: ">=", value: "URGENT" }, true],
    ["độ khẩn > theo cấp", { field: "urgency", op: ">", value: "URGENT" }, false],
    ["trường số", { field: "form.days", op: ">", value: "3" }, true],
    ["trường ngày so theo thứ tự", { field: "form.neededBy", op: "<", value: "2027-01-01" }, true],
    ["số lớn so bằng bigint", { field: "form.money", op: ">", value: "9007199254740992" }, true],
    ["trường thiếu chỉ đúng với !=", { field: "form.missing", op: "!=", value: "x" }, true],
    ["trường thiếu với =", { field: "form.missing", op: "=", value: "x" }, false],
    [
      "nhóm all",
      { all: [{ field: "totalAmount", op: ">", value: "1" }, { field: "departmentCode", op: "=", value: "PB_KT" }] },
      false,
    ],
    [
      "nhóm any lồng all",
      {
        any: [
          { field: "departmentCode", op: "=", value: "PB_KT" },
          { all: [{ field: "urgency", op: "=", value: "URGENT" }, { field: "form.supplier", op: "in", value: ["ACME"] }] },
        ],
      },
      true,
    ],
  ];
  for (const [name, condition, expected] of cases) {
    it(name, () => assert.equal(evaluateCondition(condition, facts), expected));
  }
});

describe("explain and describe", () => {
  it("explains a failed amount condition with the negated operator", () => {
    const result = explainCondition({ field: "totalAmount", op: ">", value: "100000000" }, facts);
    assert.deepEqual(result, { ok: false, text: "tổng tiền 80.000.000 đ ≤ 100.000.000 đ" });
  });
  it("describes groups for the admin diagram", () => {
    assert.equal(
      describeCondition(
        { any: [{ field: "urgency", op: "=", value: "FLASH" }, { field: "form.days", op: ">=", value: "3" }] },
        { days: "Số ngày" },
      ),
      'Độ khẩn = Hỏa tốc hoặc "Số ngày" ≥ 3',
    );
  });
});

describe("conditionSchema", () => {
  const cases: [string, unknown, boolean][] = [
    ["lá hợp lệ", { field: "totalAmount", op: ">", value: "50000000" }, true],
    ["tiền không phải số nguyên", { field: "totalAmount", op: ">", value: "5.5" }, false],
    ["in cần danh sách", { field: "departmentCode", op: "in", value: "PB_IT" }, false],
    ["phòng ban không so lớn hơn", { field: "departmentCode", op: ">", value: "A" }, false],
    ["trường lạ", { field: "salary", op: "=", value: "1" }, false],
    ["nhóm lồng", { all: [{ any: [{ field: "urgency", op: "=", value: "FLASH" }] }] }, true],
    ["độ khẩn lạ", { field: "urgency", op: "=", value: "SOON" }, false],
  ];
  for (const [name, value, ok] of cases) {
    it(name, () => assert.equal(conditionSchema.safeParse(value).success, ok));
  }
});
