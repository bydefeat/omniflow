import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  annualEntitlement,
  computeBalance,
  fullYearsBetween,
  leaveProblem,
  overtimeHours,
  overtimeProblem,
  rangesOverlap,
  readLeave,
} from "./leave.service";

describe("ngày phép năm", () => {
  it("12 ngày cho người làm đủ năm, chưa đủ 5 năm", () => {
    assert.equal(annualEntitlement("2023-03-01", 2026), 12);
    assert.equal(annualEntitlement(null, 2026), 12);
  });

  it("cộng 1 ngày cho mỗi đủ 5 năm làm việc tính đến 31/12", () => {
    assert.equal(annualEntitlement("2021-12-31", 2026), 13);
    assert.equal(annualEntitlement("2022-01-01", 2026), 12);
    assert.equal(annualEntitlement("2016-06-01", 2026), 14);
  });

  it("vào làm trong năm thì tính theo tỷ lệ số tháng", () => {
    assert.equal(annualEntitlement("2026-07-10", 2026), 6);
    assert.equal(annualEntitlement("2026-07-20", 2026), 5);
    assert.equal(annualEntitlement("2026-01-02", 2026), 12);
    assert.equal(annualEntitlement("2027-01-05", 2026), 0);
  });

  it("đếm đủ năm theo ngày tháng", () => {
    assert.equal(fullYearsBetween("2021-06-15", "2026-06-14"), 4);
    assert.equal(fullYearsBetween("2021-06-15", "2026-06-15"), 5);
  });

  it("số dư trừ ngày đã duyệt, khả dụng trừ thêm ngày đang chờ", () => {
    const balance = computeBalance({ year: 2026, entitled: 12, carried: 2, adjustment: -1, used: 4, pending: 3 });
    assert.equal(balance.remaining, 9);
    assert.equal(balance.available, 6);
  });
});

describe("kiểm tra đơn nghỉ", () => {
  const base = { kind: "Nghỉ phép năm", from: "2026-12-21", to: "2026-12-23", workingDays: 3, available: 5 };
  it("hợp lệ khi đủ phép", () => assert.equal(leaveProblem(base), null));
  it("chặn khi vượt số dư", () => assert.match(leaveProblem({ ...base, available: 2 })!, /Không đủ ngày phép năm: còn 2/));
  it("nghỉ ốm không trừ phép năm", () => assert.equal(leaveProblem({ ...base, kind: "Nghỉ ốm", available: 0 }), null));
  it("nghỉ kết hôn tối đa 3 ngày", () =>
    assert.match(leaveProblem({ ...base, kind: "Nghỉ việc riêng có lương - bản thân kết hôn", workingDays: 4, available: 0 })!, /tối đa 3/));
  it("con kết hôn tối đa 1 ngày", () =>
    assert.match(leaveProblem({ ...base, kind: "Nghỉ việc riêng có lương - con kết hôn", workingDays: 2 })!, /tối đa 1/));
  it("không có ngày làm việc", () => assert.match(leaveProblem({ ...base, workingDays: 0 })!, /không có ngày làm việc/));
  it("phép năm qua hai năm phải tách đơn", () =>
    assert.match(leaveProblem({ ...base, from: "2026-12-30", to: "2027-01-04" })!, /tách/));
  it("trùng khoảng ngày", () => {
    assert.equal(rangesOverlap({ from: "2026-12-21", to: "2026-12-23" }, { from: "2026-12-23", to: "2026-12-25" }), true);
    assert.equal(rangesOverlap({ from: "2026-12-21", to: "2026-12-22" }, { from: "2026-12-23", to: "2026-12-25" }), false);
  });
  it("đọc dữ liệu biểu mẫu", () => {
    assert.deepEqual(readLeave({ leaveKind: "Nghỉ ốm", leaveDates: ["2026-12-21", "2026-12-22"], handover: "" }), {
      kind: "Nghỉ ốm",
      from: "2026-12-21",
      to: "2026-12-22",
      handoverId: null,
    });
    assert.equal(readLeave({ title: "x" }), null);
  });
});

describe("làm thêm giờ", () => {
  it("tính số giờ", () => {
    assert.equal(overtimeHours("17:30", "20:00"), 2.5);
    assert.ok(Number.isNaN(overtimeHours("20:00", "17:00")));
    assert.ok(Number.isNaN(overtimeHours("25:00", "26:00")));
  });
  const ok = { hours: 3, restDay: false, sameDay: 0, month: 0, year: 0 };
  it("hợp lệ", () => assert.equal(overtimeProblem(ok), null));
  it("ngày thường tối đa 4 giờ", () => {
    assert.match(overtimeProblem({ ...ok, hours: 4.5 })!, /50%/);
    assert.match(overtimeProblem({ ...ok, sameDay: 2 })!, /4 giờ\/ngày/);
  });
  it("ngày nghỉ tối đa 12 giờ", () => {
    assert.equal(overtimeProblem({ ...ok, hours: 8, restDay: true }), null);
    assert.match(overtimeProblem({ ...ok, hours: 12.5, restDay: true })!, /12 giờ/);
  });
  it("trần 40 giờ/tháng", () => assert.match(overtimeProblem({ ...ok, month: 38 })!, /40 giờ/));
  it("trần 200 giờ/năm", () => assert.match(overtimeProblem({ ...ok, year: 198 })!, /200 giờ/));
  it("giờ không hợp lệ", () => assert.match(overtimeProblem({ ...ok, hours: NaN })!, /sau giờ bắt đầu/));
});
