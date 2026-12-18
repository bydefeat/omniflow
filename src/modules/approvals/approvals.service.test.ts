import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { StepAssignee } from "@/modules/request-types/request-types.validation";
import type { RouteUser } from "@/modules/requests/requests.schema";

import {
  amountFromNumeric,
  buildRoute,
  canonicalJson,
  computeDueAt,
  decideAct,
  draftItemsTotal,
  evaluateStep,
  planResume,
  type RouteContext,
  type RouteFacts,
  type RouteStepInput,
  type Vote,
} from "./approvals.service";

const u = (id: string): RouteUser => ({ id, name: id.toUpperCase() });
const requester = u("nv");
const lead = u("tp");
const acc1 = u("kt1");
const acc2 = u("kt2");
const cfo = u("cfo");
const ceo = u("ceo");

function step(
  stepOrder: number,
  name: string,
  users: RouteUser[],
  patch: Partial<RouteStepInput> = {},
  assignee: StepAssignee = { kind: "ROLE", role: "x", userId: null, required: false },
): RouteStepInput {
  return {
    stepOrder,
    name,
    mode: users.length > 1 ? "ANY" : "ONE",
    quorum: null,
    assignees: [assignee],
    condition: null,
    returnTarget: "REQUESTER",
    resumeFrom: "RETURNING_STEP",
    requiresSignature: false,
    signerTitle: null,
    slaHours: null,
    escalateAfterHours: null,
    resolved: [{ ...assignee, users }],
    ...patch,
  };
}

const facts = (patch: Partial<RouteFacts> = {}): RouteFacts => ({
  totalAmount: 0n,
  departmentCode: "PB_IT",
  urgency: "NORMAL",
  form: {},
  overBudget: false,
  ...patch,
});

const context = (patch: Partial<RouteContext> = {}): RouteContext => ({
  requester: { id: requester.id, name: requester.name, manager: lead },
  formLabels: { supplier: "Nhà cung cấp" },
  allowOverBudget: false,
  ceo: [ceo],
  limits: { enabled: false, byUser: {}, ladder: [] },
  ...patch,
});

const limits: RouteContext["limits"] = {
  enabled: true,
  byUser: {
    tp: { maxAmount: 20_000_000n, source: "Trưởng phòng" },
    cfo: { maxAmount: 200_000_000n, source: "Giám đốc tài chính" },
    ceo: { maxAmount: null, source: "Tổng giám đốc" },
  },
  ladder: [
    {
      role: "ceo",
      label: "Tổng giám đốc",
      maxAmount: null,
      assignee: { kind: "ROLE", role: "ceo", userId: null, required: false },
      users: [ceo],
    },
    {
      role: "cfo",
      label: "Giám đốc tài chính",
      maxAmount: 200_000_000n,
      assignee: { kind: "ROLE", role: "cfo", userId: null, required: false },
      users: [cfo],
    },
  ],
};

const purchaseSteps = [
  step(1, "Trưởng phòng duyệt", [lead]),
  step(2, "Kế toán kiểm tra", [acc1, acc2]),
  step(3, "CFO duyệt", [cfo]),
  step(4, "CEO duyệt", [ceo], { condition: { field: "totalAmount", op: ">", value: "50000000" } }),
];

describe("buildRoute", () => {
  const cases: {
    name: string;
    steps: RouteStepInput[];
    facts: RouteFacts;
    context?: Partial<RouteContext>;
    applies: [string, boolean][];
    reasons?: Record<string, RegExp>;
    problems?: RegExp[];
  }[] = [
    {
      name: "80 triệu đi đủ 4 bước, có lý do áp dụng bước CEO",
      steps: purchaseSteps,
      facts: facts({ totalAmount: 80_000_000n }),
      applies: [
        ["Trưởng phòng duyệt", true],
        ["Kế toán kiểm tra", true],
        ["CFO duyệt", true],
        ["CEO duyệt", true],
      ],
      reasons: { "CEO duyệt": /Áp dụng vì tổng tiền 80\.000\.000 đ > 50\.000\.000 đ/ },
    },
    {
      name: "20 triệu bỏ qua bước CEO kèm lý do",
      steps: purchaseSteps,
      facts: facts({ totalAmount: 20_000_000n }),
      applies: [
        ["Trưởng phòng duyệt", true],
        ["Kế toán kiểm tra", true],
        ["CFO duyệt", true],
        ["CEO duyệt", false],
      ],
      reasons: { "CEO duyệt": /^Bỏ qua: tổng tiền 20\.000\.000 đ ≤ 50\.000\.000 đ$/ },
    },
    {
      name: "người làm đơn là người duyệt duy nhất thì chuyển lên quản lý",
      steps: [step(1, "Kế toán kiểm tra", [requester])],
      facts: facts(),
      applies: [["Kế toán kiểm tra", true]],
      reasons: { "Kế toán kiểm tra": /chuyển lên quản lý trực tiếp TP/ },
    },
    {
      name: "người duyệt duy nhất chưa có quản lý thì chuyển lên Tổng giám đốc",
      steps: [step(1, "Hành chính duyệt điều xe", [requester])],
      facts: facts(),
      context: { requester: { id: requester.id, name: requester.name, manager: null } },
      applies: [["Hành chính duyệt điều xe", true]],
      reasons: { "Hành chính duyệt điều xe": /chuyển lên Tổng giám đốc CEO/ },
    },
    {
      name: "người làm đơn nằm trong nhóm thì bị loại khỏi nhóm",
      steps: [step(1, "Kế toán kiểm tra", [requester, acc1])],
      facts: facts(),
      applies: [["Kế toán kiểm tra", true]],
    },
    {
      name: "hai bước liền nhau cùng một người thì bỏ qua bước sau",
      steps: [step(1, "Quản lý duyệt", [ceo]), step(2, "CEO duyệt", [ceo])],
      facts: facts(),
      applies: [
        ["Quản lý duyệt", true],
        ["CEO duyệt", false],
      ],
      reasons: { "CEO duyệt": /CEO đã duyệt ở bước trước/ },
    },
    {
      name: "bước có điều kiện bị bỏ qua không chặn việc bỏ qua người trùng",
      steps: [
        step(1, "Quản lý duyệt", [ceo]),
        step(2, "Kế toán", [acc1], { condition: { field: "urgency", op: "=", value: "FLASH" } }),
        step(3, "CEO duyệt", [ceo]),
      ],
      facts: facts(),
      applies: [
        ["Quản lý duyệt", true],
        ["Kế toán", false],
        ["CEO duyệt", false],
      ],
    },
    {
      name: "35 triệu vượt hạn mức trưởng phòng thì thêm CFO (không thêm CEO)",
      steps: [step(1, "Trưởng phòng duyệt", [lead]), step(2, "Kế toán kiểm tra", [acc1, acc2])],
      facts: facts({ totalAmount: 35_000_000n }),
      context: { limits },
      applies: [
        ["Trưởng phòng duyệt", true],
        ["Kế toán kiểm tra", true],
        ["Giám đốc tài chính duyệt (vượt hạn mức)", true],
      ],
      reasons: { "Giám đốc tài chính duyệt (vượt hạn mức)": /vượt hạn mức của Trưởng phòng \(20\.000\.000 đ\)/ },
    },
    {
      name: "500 triệu thêm CFO rồi CEO",
      steps: [step(1, "Trưởng phòng duyệt", [lead])],
      facts: facts({ totalAmount: 500_000_000n }),
      context: { limits },
      applies: [
        ["Trưởng phòng duyệt", true],
        ["Giám đốc tài chính duyệt (vượt hạn mức)", true],
        ["Tổng giám đốc duyệt (vượt hạn mức)", true],
      ],
    },
    {
      name: "15 triệu trong hạn mức thì không thêm bước",
      steps: [step(1, "Trưởng phòng duyệt", [lead])],
      facts: facts({ totalAmount: 15_000_000n }),
      context: { limits },
      applies: [["Trưởng phòng duyệt", true]],
    },
    {
      name: "vượt ngân sách và loại đơn cho phép thì thêm bước CEO",
      steps: [step(1, "Trưởng phòng duyệt", [lead])],
      facts: facts({ overBudget: true }),
      context: { allowOverBudget: true },
      applies: [
        ["Trưởng phòng duyệt", true],
        ["Tổng giám đốc duyệt vượt ngân sách", true],
      ],
      reasons: { "Tổng giám đốc duyệt vượt ngân sách": /vượt ngân sách/ },
    },
    {
      name: "vượt ngân sách mà loại đơn không cho phép thì báo lỗi",
      steps: [step(1, "Trưởng phòng duyệt", [lead])],
      facts: facts({ overBudget: true }),
      applies: [["Trưởng phòng duyệt", true]],
      problems: [/không cho phép trình vượt ngân sách/],
    },
    {
      name: "chưa có quản lý thì báo lỗi cấu hình",
      steps: [step(1, "Quản lý duyệt", [], {}, { kind: "MANAGER", role: null, userId: null, required: false })],
      facts: facts(),
      context: { requester: { id: requester.id, name: requester.name, manager: null } },
      applies: [["Quản lý duyệt", true]],
      problems: [/chưa được gán quản lý trực tiếp/],
    },
    {
      name: "biểu quyết thiếu người thì báo lỗi",
      steps: [step(1, "Hội đồng", [lead, cfo], { mode: "QUORUM", quorum: 3 })],
      facts: facts(),
      applies: [["Hội đồng", true]],
      problems: [/cần 3 phiếu/],
    },
    {
      name: "điều kiện theo trường biểu mẫu và nhóm any",
      steps: [
        step(1, "Pháp chế", [acc1], {
          condition: {
            any: [
              { field: "form.supplier", op: "=", value: "Nước ngoài" },
              { field: "departmentCode", op: "in", value: ["PB_KT"] },
            ],
          },
        }),
      ],
      facts: facts({ form: { supplier: "Trong nước" } }),
      applies: [["Pháp chế", false]],
      reasons: { "Pháp chế": /"Nhà cung cấp" Trong nước ≠ Nước ngoài và phòng ban PB_IT không thuộc PB_KT/ },
      problems: [/Không có bước duyệt nào áp dụng/],
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const route = buildRoute(c.steps, c.facts, context(c.context));
      assert.deepEqual(
        route.steps.map((s) => [s.name, s.applies]),
        c.applies,
      );
      for (const [name, pattern] of Object.entries(c.reasons ?? {})) {
        assert.match(route.steps.find((s) => s.name === name)?.reason ?? "", pattern);
      }
      if (c.problems) c.problems.forEach((p, i) => assert.match(route.problems[i] ?? "", p));
      else assert.deepEqual(route.problems, []);
    });
  }

  it("self-approval keeps only the manager as candidate", () => {
    const route = buildRoute([step(1, "Kế toán", [requester, acc1]), step(2, "Kế toán 2", [requester])], facts(), context());
    assert.deepEqual(route.steps[0].candidates, [acc1]);
    assert.deepEqual(route.steps[1].candidates, [lead]);
    assert.equal(route.steps[1].mode, "ONE");
  });
});

describe("evaluateStep", () => {
  const v = (result: string, required = false): Vote => ({ result, required });
  const cases: [string, Parameters<typeof evaluateStep>[0], number | null, Vote[], string][] = [
    ["ONE: đồng ý", "ONE", null, [v("APPROVED")], "APPROVED"],
    ["ONE: từ chối", "ONE", null, [v("REJECTED")], "REJECTED"],
    ["ANY: một người đồng ý là đạt", "ANY", null, [v("APPROVED"), v("WAITING")], "APPROVED"],
    ["ANY: chưa ai xử lý", "ANY", null, [v("WAITING"), v("WAITING")], "PENDING"],
    ["ALL: còn người chưa duyệt", "ALL", null, [v("APPROVED"), v("WAITING")], "PENDING"],
    ["ALL: tất cả đồng ý", "ALL", null, [v("APPROVED"), v("APPROVED"), v("APPROVED")], "APPROVED"],
    ["ALL: một người từ chối", "ALL", null, [v("APPROVED"), v("REJECTED"), v("WAITING")], "REJECTED"],
    ["QUORUM 2/3 đạt", "QUORUM", 2, [v("APPROVED"), v("APPROVED"), v("WAITING")], "APPROVED"],
    ["QUORUM 2/3 mới 1 phiếu", "QUORUM", 2, [v("APPROVED"), v("WAITING"), v("WAITING")], "PENDING"],
    ["QUORUM 2/3 một từ chối vẫn còn cơ hội", "QUORUM", 2, [v("APPROVED"), v("REJECTED"), v("WAITING")], "PENDING"],
    ["QUORUM 2/3 hai từ chối thì không thể đạt", "QUORUM", 2, [v("REJECTED"), v("REJECTED"), v("WAITING")], "REJECTED"],
    ["QUORUM người bắt buộc chưa duyệt", "QUORUM", 2, [v("APPROVED"), v("APPROVED"), v("WAITING", true)], "PENDING"],
    ["QUORUM người bắt buộc từ chối", "QUORUM", 2, [v("APPROVED"), v("APPROVED"), v("REJECTED", true)], "REJECTED"],
    ["Trả lại thắng mọi phiếu", "ALL", null, [v("APPROVED"), v("RETURNED")], "RETURNED"],
    ["Lượt đã leo thang không tính", "ONE", null, [v("ESCALATED"), v("WAITING")], "PENDING"],
    ["Lượt bị hủy không tính", "ALL", null, [v("CANCELLED"), v("APPROVED")], "APPROVED"],
  ];
  for (const [name, mode, quorum, votes, expected] of cases) {
    it(name, () => assert.equal(evaluateStep(mode, quorum, votes), expected));
  }
});

describe("decideAct", () => {
  const assignment = { result: "WAITING", approverId: "tp", requesterId: "nv" };
  it("lets the assignee act", () => assert.deepEqual(decideAct(assignment, "tp", []), { allowed: true, onBehalfOfId: null }));
  it("lets a delegate act on behalf", () =>
    assert.deepEqual(decideAct(assignment, "pp", ["tp"]), { allowed: true, onBehalfOfId: "tp" }));
  it("blocks the requester", () => assert.deepEqual(decideAct(assignment, "nv", ["tp"]), { allowed: false, reason: "OWN_REQUEST" }));
  it("blocks strangers", () => assert.deepEqual(decideAct(assignment, "x", []), { allowed: false, reason: "NOT_ASSIGNED" }));
  it("blocks decided rows", () =>
    assert.deepEqual(decideAct({ ...assignment, result: "APPROVED" }, "tp", []), { allowed: false, reason: "NOT_WAITING" }));
});

describe("planResume", () => {
  const route = buildRoute(purchaseSteps, facts({ totalAmount: 80_000_000n }), context()).steps;
  it("carries approved steps before the returning step", () =>
    assert.deepEqual(
      planResume(route, new Set([1, 2]), 3).map((d) => d.carry),
      [true, true, false, false],
    ));
  it("restarts everything from the first step", () =>
    assert.deepEqual(
      planResume(route, new Set([1, 2]), null).map((d) => d.carry),
      [false, false, false, false],
    ));
  it("stops carrying at a step that now applies but was never approved", () =>
    assert.deepEqual(
      planResume(route, new Set([1, 3]), 4).map((d) => d.carry),
      [true, false, false, false],
    ));
});

describe("money helpers", () => {
  it("reads numeric columns half-up", () => {
    assert.equal(amountFromNumeric("80000000.00"), 80_000_000n);
    assert.equal(amountFromNumeric("10.50"), 11n);
    assert.equal(amountFromNumeric(null), 0n);
  });
  it("sums draft items without floating point", () => {
    assert.equal(draftItemsTotal([{ quantity: "2.5", unitPrice: 1_000_001 }, { quantity: 1, unitPrice: 3 }]), 2_500_006n);
    assert.equal(draftItemsTotal([{ quantity: 1, unitPrice: 50_000_000, vatRate: "10" }]), 55_000_000n);
    assert.equal(draftItemsTotal([{ quantity: "0.5", unitPrice: 5, vatRate: "KCT" }, { quantity: "0.5", unitPrice: 5 }]), 6n);
  });
  it("canonical JSON sorts keys", () => assert.equal(canonicalJson({ b: 1, a: { d: 2n, c: [1] } }), '{"a":{"c":[1],"d":"2"},"b":1}'));
  it("computes due time from SLA hours", () =>
    assert.equal(computeDueAt(new Date("2026-01-01T00:00:00Z"), 24, new Set(["2026-01-01"])).toISOString(), "2026-01-06T07:00:00.000Z"));
});
