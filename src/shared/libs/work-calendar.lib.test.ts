import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { addWorkingHours, countWorkingDays, isWorkingDay, vnDateOf, vnMidnight } from "./work-calendar.lib";

const tet = new Set(["2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19", "2026-02-20"]);
const vn = (local: string) => new Date(`${local}+07:00`);

describe("lịch làm việc", () => {
  it("ngày VN của một thời điểm UTC", () => {
    assert.equal(vnDateOf(new Date("2026-12-31T17:30:00Z")), "2027-01-01");
    assert.equal(vnMidnight("2027-01-01").toISOString(), "2026-12-31T17:00:00.000Z");
  });

  it("đếm ngày làm việc bỏ cuối tuần và ngày lễ", () => {
    assert.equal(countWorkingDays("2026-12-21", "2026-12-27", new Set()), 5);
    assert.equal(countWorkingDays("2026-02-13", "2026-02-24", tet), 3);
    assert.equal(countWorkingDays("2026-12-19", "2026-12-20", new Set()), 0);
    assert.equal(isWorkingDay("2026-02-17", tet), false);
  });

  it("24 giờ làm việc giao chiều thứ Sáu đến hạn sáng thứ Tư", () => {
    assert.equal(addWorkingHours(vn("2026-12-18T14:00:00"), 24, new Set()).toISOString(), vn("2026-12-23T11:00:00").toISOString());
  });

  it("ngày lễ đẩy hạn thêm một ngày", () => {
    assert.equal(
      addWorkingHours(vn("2026-12-18T14:00:00"), 24, new Set(["2026-12-21"])).toISOString(),
      vn("2026-12-24T11:00:00").toISOString(),
    );
  });

  it("giao ngoài giờ thì bắt đầu tính từ 8 giờ ngày làm việc kế tiếp", () => {
    assert.equal(addWorkingHours(vn("2026-12-19T10:00:00"), 2, new Set()).toISOString(), vn("2026-12-21T10:00:00").toISOString());
    assert.equal(addWorkingHours(vn("2026-12-21T06:30:00"), 1, new Set()).toISOString(), vn("2026-12-21T09:00:00").toISOString());
    assert.equal(addWorkingHours(vn("2026-12-21T17:00:00"), 1, new Set()).toISOString(), vn("2026-12-22T09:00:00").toISOString());
  });

  it("hết đúng 17 giờ thì hạn là 17 giờ cùng ngày", () => {
    assert.equal(addWorkingHours(vn("2026-12-21T08:00:00"), 9, new Set()).toISOString(), vn("2026-12-21T17:00:00").toISOString());
  });

  it("vượt kỳ nghỉ Tết", () => {
    assert.equal(addWorkingHours(vn("2026-02-13T16:00:00"), 2, tet).toISOString(), vn("2026-02-23T09:00:00").toISOString());
  });
});
