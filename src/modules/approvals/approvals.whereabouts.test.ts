import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { incomingReminderStage, shiftDate } from "@/modules/documents/documents.service";
import { formatDuration } from "@/shared/libs/format.lib";

import { buildWhereabouts, type RequestState, type WaitingRow } from "./approvals.whereabouts";

const base: RequestState = {
  id: "r1",
  status: "IN_REVIEW",
  paymentStatus: null,
  requesterName: "Võ Hoàng Nam",
  updatedSeconds: 3_600,
  completedSeconds: null,
  document: null,
};

const waiting = (over: Partial<WaitingRow>): WaitingRow => ({
  requestId: "r1",
  stepName: "Kế toán kiểm tra",
  approverId: "u1",
  approverName: "Ngô Thị Lan",
  approverRole: null,
  waitingSeconds: 97_200,
  dueAt: new Date("2026-12-20T10:00:00Z"),
  overdue: false,
  ...over,
});

describe("buildWhereabouts", () => {
  it("lists every holder of the active step with acting delegates, oldest wait and earliest deadline", () => {
    const result = buildWhereabouts(
      base,
      [
        waiting({}),
        waiting({ approverId: "u2", approverName: "Bùi Văn Khánh", waitingSeconds: 3_600, dueAt: new Date("2026-12-19T10:00:00Z"), overdue: true }),
        waiting({ requestId: "other", approverName: "Người khác" }),
      ],
      [{ delegatorId: "u2", delegateName: "Đặng Thu Trang" }],
    );
    assert.deepEqual(result, {
      stage: "Kế toán kiểm tra",
      holders: ["Ngô Thị Lan", "Bùi Văn Khánh (ủy quyền: Đặng Thu Trang)"],
      waitingSeconds: 97_200,
      dueAt: new Date("2026-12-19T10:00:00Z"),
      overdue: true,
    });
  });

  it("falls back to the role label when a legacy approval has no named approver", () => {
    const result = buildWhereabouts(base, [waiting({ approverId: null, approverName: null, approverRole: "chief_accountant" })], []);
    assert.deepEqual(result?.holders, ["Kế toán trưởng"]);
  });

  it("points a returned request back to the requester", () => {
    const result = buildWhereabouts({ ...base, status: "RETURNED" }, [], []);
    assert.equal(result?.stage, "Chờ người đề xuất bổ sung");
    assert.deepEqual(result?.holders, ["Võ Hoàng Nam"]);
  });

  it("follows an approved request to its output document signer, then to payment", () => {
    const document = { status: "SIGNING" as const, updatedSeconds: 60, drafterName: "Nam", reviewerName: null, signerName: "Trần Minh Quân" };
    const signing = buildWhereabouts({ ...base, status: "APPROVED", document }, [], []);
    assert.equal(signing?.stage, "Chờ ký ban hành");
    assert.deepEqual(signing?.holders, ["Trần Minh Quân"]);
    const clerk = buildWhereabouts({ ...base, status: "APPROVED", document: { ...document, status: "SIGNED" } }, [], []);
    assert.deepEqual(clerk?.holders, ["Văn thư"]);
    const paying = buildWhereabouts(
      { ...base, status: "APPROVED", paymentStatus: "UNPAID", completedSeconds: 120, document: { ...document, status: "ISSUED" } },
      [],
      [],
    );
    assert.equal(paying?.stage, "Chờ chi tiền");
    assert.equal(paying?.waitingSeconds, 120);
    assert.equal(buildWhereabouts({ ...base, status: "COMPLETED" }, [], []), null);
  });
});

describe("formatDuration", () => {
  it("shows days and hours, hours and minutes, or minutes", () => {
    assert.equal(formatDuration(97_200), "1 ngày 3 giờ");
    assert.equal(formatDuration(172_800), "2 ngày");
    assert.equal(formatDuration(5_400), "1 giờ 30 phút");
    assert.equal(formatDuration(3_600), "1 giờ");
    assert.equal(formatDuration(59), "0 phút");
    assert.equal(formatDuration(-10), "0 phút");
  });
});

describe("incomingReminderStage", () => {
  it("reminds within the lead window and after the deadline, not before", () => {
    assert.equal(shiftDate("2026-12-30", 3), "2027-01-02");
    assert.equal(incomingReminderStage("2026-12-20", "2026-12-18", 2), "DUE_SOON");
    assert.equal(incomingReminderStage("2026-12-18", "2026-12-18", 2), "DUE_SOON");
    assert.equal(incomingReminderStage("2026-12-21", "2026-12-18", 2), null);
    assert.equal(incomingReminderStage("2026-12-17", "2026-12-18", 2), "OVERDUE");
    assert.equal(incomingReminderStage(null, "2026-12-18", 2), null);
  });
});
