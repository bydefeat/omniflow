import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  annualEntitlement,
  computeBalance,
  excludedMonths,
  formatDays,
  fullMonthsBetween,
  leaveDays,
  leavePeriodText,
  leaveProblem,
  overtimeHours,
  overtimeProblem,
  rangesOverlap,
  readLeave,
  shortenedLeave,
  shortenLeaveProblem,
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

  it("đếm đủ tháng theo ngày tháng", () => {
    assert.equal(fullMonthsBetween("2021-06-15", "2026-06-14"), 59);
    assert.equal(fullMonthsBetween("2021-06-15", "2026-06-15"), 60);
    assert.equal(fullMonthsBetween("2021-12-31", "2026-12-31"), 60);
  });

  it("nghỉ không lương trong giới hạn 1 tháng/năm vẫn tính là thời gian làm việc", () => {
    assert.deepEqual(excludedMonths([{ year: 2026, kind: "Nghỉ việc riêng", days: 22 }], 2026), { total: 0, inYear: 0 });
    assert.equal(annualEntitlement("2021-06-01", 2026, [{ year: 2026, kind: "Nghỉ việc riêng", days: 22 }]), 13);
  });

  it("phần nghỉ không lương vượt 1 tháng bị trừ khỏi thâm niên và số tháng hưởng phép", () => {
    const absences = [
      { year: 2025, kind: "Nghỉ việc riêng", days: 30 },
      { year: 2025, kind: "Nghỉ việc riêng", days: 14 },
    ];
    assert.deepEqual(excludedMonths(absences, 2025), { total: 1, inYear: 1 });
    assert.deepEqual(excludedMonths(absences, 2026), { total: 1, inYear: 0 });
    assert.equal(annualEntitlement("2021-12-31", 2026), 13);
    assert.equal(annualEntitlement("2021-12-31", 2026, absences), 12);
    assert.equal(annualEntitlement("2020-01-01", 2025, absences), 12);
    assert.equal(annualEntitlement("2020-01-01", 2025, [{ year: 2025, kind: "Nghỉ việc riêng", days: 22 + 66 }]), 10);
  });

  it("nghỉ ốm vượt 2 tháng/năm cũng không tính, loại nghỉ khác không ảnh hưởng", () => {
    assert.deepEqual(excludedMonths([{ year: 2026, kind: "Nghỉ ốm", days: 44 }], 2026).inYear, 0);
    assert.deepEqual(excludedMonths([{ year: 2026, kind: "Nghỉ ốm", days: 55 }], 2026).inYear, 0.5);
    assert.deepEqual(excludedMonths([{ year: 2026, kind: "Nghỉ phép năm", days: 80 }], 2026).inYear, 0);
    assert.deepEqual(excludedMonths([{ year: 2027, kind: "Nghỉ việc riêng", days: 80 }], 2026).total, 0);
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
  it("trùng theo nửa ngày", () => {
    const morning = { from: "2026-12-21", to: "2026-12-21", endsMorning: true };
    const afternoon = { from: "2026-12-21", to: "2026-12-22", startsAfternoon: true };
    assert.equal(rangesOverlap(morning, afternoon), false);
    assert.equal(rangesOverlap(afternoon, morning), false);
    assert.equal(rangesOverlap(morning, { from: "2026-12-21", to: "2026-12-21" }), true);
    assert.equal(rangesOverlap(afternoon, { from: "2026-12-19", to: "2026-12-21", endsMorning: true }), false);
    assert.equal(rangesOverlap(afternoon, { from: "2026-12-22", to: "2026-12-22", endsMorning: true }), true);
  });
  it("đọc dữ liệu biểu mẫu", () => {
    assert.deepEqual(readLeave({ leaveKind: "Nghỉ ốm", leaveDates: ["2026-12-21", "2026-12-22"], handover: "" }), {
      kind: "Nghỉ ốm",
      from: "2026-12-21",
      to: "2026-12-22",
      startsAfternoon: false,
      endsMorning: false,
      handoverId: null,
    });
    assert.deepEqual(
      readLeave({ leaveKind: "Nghỉ ốm", leaveDates: ["2026-12-21", "2026-12-22"], leaveStartHalf: "Buổi chiều", leaveEndHalf: "Buổi sáng" }),
      { kind: "Nghỉ ốm", from: "2026-12-21", to: "2026-12-22", startsAfternoon: true, endsMorning: true, handoverId: null },
    );
    assert.equal(readLeave({ leaveKind: "Nghỉ ốm", leaveDates: ["2026-12-21", "2026-12-22"], leaveStartHalf: "Buổi sáng" })?.startsAfternoon, false);
    assert.equal(readLeave({ title: "x" }), null);
  });
  it("nửa ngày: đếm 0,5 ngày ở ngày làm việc đầu hoặc cuối", () => {
    const none = new Set<string>();
    assert.equal(leaveDays({ from: "2026-12-21", to: "2026-12-23" }, none), 3);
    assert.equal(leaveDays({ from: "2026-12-21", to: "2026-12-23", startsAfternoon: true }, none), 2.5);
    assert.equal(leaveDays({ from: "2026-12-21", to: "2026-12-23", startsAfternoon: true, endsMorning: true }, none), 2);
    assert.equal(leaveDays({ from: "2026-12-21", to: "2026-12-21", endsMorning: true }, none), 0.5);
    assert.equal(leaveDays({ from: "2026-12-19", to: "2026-12-21", startsAfternoon: true }, none), 1);
    assert.equal(leaveDays({ from: "2026-12-21", to: "2026-12-21", startsAfternoon: true, endsMorning: true }, none), 0);
    assert.equal(leaveDays({ from: "2026-12-22", to: "2026-12-21" }, none), 0);
  });
  it("nửa ngày: kiểm tra giới hạn và số dư theo 0,5 ngày", () => {
    assert.equal(leaveProblem({ ...base, workingDays: 2.5, available: 2.5 }), null);
    assert.match(leaveProblem({ ...base, workingDays: 3, available: 2.5 })!, /còn 2,5 ngày/);
    assert.match(leaveProblem({ ...base, kind: "Nghỉ việc riêng có lương - bản thân kết hôn", workingDays: 3.5 })!, /đang xin 3,5 ngày/);
    assert.match(
      leaveProblem({ ...base, from: "2026-12-21", to: "2026-12-21", startsAfternoon: true, endsMorning: true, workingDays: 0 })!,
      /vừa bắt đầu từ buổi chiều/,
    );
  });
  it("ghi khoảng nghỉ cho giấy nghỉ phép", () => {
    assert.equal(formatDays(2.5), "2,5");
    assert.equal(leavePeriodText({ from: "2026-12-21", to: "2026-12-23" }), "từ ngày 21/12/2026 đến hết ngày 23/12/2026");
    assert.equal(
      leavePeriodText({ from: "2026-12-21", to: "2026-12-23", startsAfternoon: true, endsMorning: true }),
      "từ chiều ngày 21/12/2026 đến hết buổi sáng ngày 23/12/2026",
    );
    assert.equal(leavePeriodText({ from: "2026-12-21", to: "2026-12-21", endsMorning: true }), "buổi sáng ngày 21/12/2026");
    assert.equal(leavePeriodText({ from: "2026-12-21", to: "2026-12-21", startsAfternoon: true }), "buổi chiều ngày 21/12/2026");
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

describe("thâm niên tính từ mốc riêng", () => {
  it("cộng thời gian thử việc, học nghề trước ngày vào làm", () => {
    assert.equal(annualEntitlement("2022-01-01", 2026), 12);
    assert.equal(annualEntitlement("2022-01-01", 2026, [], "2021-06-01"), 13);
  });
  it("không ảnh hưởng tỷ lệ năm đầu theo ngày vào làm", () => {
    assert.equal(annualEntitlement("2026-07-10", 2026, [], "2016-01-01"), 7);
  });
});

describe("rút ngắn kỳ nghỉ", () => {
  const none = new Set<string>();
  const leave = { from: "2026-12-21", to: "2026-12-25", startsAfternoon: false, endsMorning: false };
  it("hoàn lại ngày làm việc bị bỏ", () => {
    const r = shortenedLeave(leave, "2026-12-23", none);
    assert.equal(r.days, 3);
    assert.equal(r.restored, 2);
    assert.equal(r.period.to, "2026-12-23");
  });
  it("tính đúng nửa ngày", () => {
    assert.equal(shortenedLeave({ ...leave, endsMorning: true }, "2026-12-23", none).restored, 1.5);
    assert.equal(shortenedLeave({ ...leave, startsAfternoon: true }, "2026-12-21", none).days, 0.5);
  });
  it("kiểm tra ngày kết thúc mới", () => {
    const base = { from: leave.from, to: leave.to, today: "2026-12-22" };
    assert.equal(shortenLeaveProblem({ ...base, newEnd: "2026-12-23" }), null);
    assert.match(shortenLeaveProblem({ ...base, newEnd: "2026-12-21" })!, /hôm nay/);
    assert.match(shortenLeaveProblem({ ...base, newEnd: "2026-12-25" })!, /trước ngày kết thúc/);
    assert.match(shortenLeaveProblem({ ...base, today: "2026-12-01", newEnd: "2026-12-20" })!, /ngày bắt đầu/);
  });
});
