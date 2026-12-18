import assert from "node:assert/strict";
import test from "node:test";

import {
  addDays,
  bookingDays,
  bookingWindowError,
  fuelNormCheck,
  gridBlock,
  inspectionBlocks,
  monthBounds,
  parseMonthParam,
  parseWeekParam,
  retimeOccurrence,
  seriesOccurrences,
  tripLogError,
  vehicleAlerts,
  vnStartOfDay,
  weekDays,
  weekStart,
} from "./bookings.service";

test("tuần bắt đầu từ thứ Hai theo giờ Việt Nam", () => {
  assert.equal(weekStart("2026-12-18"), "2026-12-14");
  assert.equal(weekStart("2026-12-14"), "2026-12-14");
  assert.equal(weekStart("2026-12-20"), "2026-12-14");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(weekDays("2026-12-14").slice(-1), ["2026-12-20"]);
  assert.equal(parseWeekParam("bad", new Date("2026-12-20T18:00:00Z")), "2026-12-21");
});

test("giới hạn khung giờ đặt", () => {
  const now = new Date("2026-12-18T01:00:00Z");
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
  assert.equal(bookingWindowError({ kind: "ROOM", startsAt: at(1), endsAt: at(3), now }), null);
  assert.match(bookingWindowError({ kind: "ROOM", startsAt: at(3), endsAt: at(1), now })!, /sau giờ bắt đầu/);
  assert.match(bookingWindowError({ kind: "ROOM", startsAt: at(-2), endsAt: at(1), now })!, /đã qua/);
  assert.match(bookingWindowError({ kind: "ROOM", startsAt: at(1), endsAt: at(14), now })!, /12 giờ/);
  assert.equal(bookingWindowError({ kind: "VEHICLE", startsAt: at(1), endsAt: at(48), now }), null);
  assert.match(bookingWindowError({ kind: "VEHICLE", startsAt: at(24 * 200), endsAt: at(24 * 200 + 2), now })!, /180 ngày/);
});

test("lịch kéo dài qua nhiều ngày hiện ở từng ngày", () => {
  const days = weekDays("2026-12-14");
  const start = new Date(vnStartOfDay("2026-12-15").getTime() + 20 * 3_600_000);
  const end = new Date(vnStartOfDay("2026-12-17").getTime() + 8 * 3_600_000);
  assert.deepEqual(bookingDays(start, end, days), ["2026-12-15", "2026-12-16", "2026-12-17"]);
  assert.deepEqual(bookingDays(start, vnStartOfDay("2026-12-16"), days), ["2026-12-15"]);
});

test("lịch lặp hằng tuần theo các thứ đã chọn", () => {
  const startsAt = new Date("2027-01-04T02:00:00Z");
  const endsAt = new Date("2027-01-04T03:30:00Z");
  const { occurrences, error } = seriesOccurrences({ startsAt, endsAt, frequency: "WEEKLY", weekdays: [0, 2], until: "2027-01-20" });
  assert.equal(error, null);
  assert.deepEqual(
    occurrences.map((o) => o.startsAt.toISOString()),
    ["2027-01-04", "2027-01-06", "2027-01-11", "2027-01-13", "2027-01-18", "2027-01-20"].map((d) => `${d}T02:00:00.000Z`),
  );
  assert.ok(occurrences.every((o) => o.endsAt.getTime() - o.startsAt.getTime() === 90 * 60_000));
});

test("lịch lặp hằng ngày, giới hạn số buổi và khoảng thời gian", () => {
  const startsAt = new Date("2027-01-04T01:00:00Z");
  const endsAt = new Date("2027-01-04T02:00:00Z");
  const daily = seriesOccurrences({ startsAt, endsAt, frequency: "DAILY", weekdays: [], until: "2027-01-10" });
  assert.equal(daily.occurrences.length, 7);
  assert.match(seriesOccurrences({ startsAt, endsAt, frequency: "DAILY", weekdays: [], until: "2027-02-10" }).error!, /tối đa 26 buổi/);
  assert.equal(seriesOccurrences({ startsAt, endsAt, frequency: "WEEKLY", weekdays: [0], until: "2027-06-28" }).occurrences.length, 26);
  assert.match(seriesOccurrences({ startsAt, endsAt, frequency: "WEEKLY", weekdays: [0], until: "2027-07-12" }).error!, /183 ngày/);
  assert.match(seriesOccurrences({ startsAt, endsAt, frequency: "WEEKLY", weekdays: [], until: "2027-01-10" }).error!, /ít nhất một thứ/);
  assert.match(seriesOccurrences({ startsAt, endsAt, frequency: "WEEKLY", weekdays: [5], until: "2027-01-05" }).error!, /Không có buổi/);
  assert.match(seriesOccurrences({ startsAt, endsAt, frequency: "DAILY", weekdays: [], until: "2027-01-03" }).error!, /từ ngày bắt đầu/);
});

test("vị trí khối lịch trên lưới giờ", () => {
  const day = "2026-12-18";
  const at = (h: number) => new Date(vnStartOfDay(day).getTime() + h * 3_600_000);
  assert.deepEqual(gridBlock(at(8), at(10), day, 6, 22), { top: 12.5, height: 12.5 });
  assert.deepEqual(gridBlock(at(-3), at(7), day, 6, 22), { top: 0, height: 6.25 });
  assert.deepEqual(gridBlock(at(21), at(30), day, 6, 22), { top: 93.75, height: 6.25 });
  assert.equal(gridBlock(at(1), at(5), day, 6, 22), null);
});

test("kiểm tra nhật trình xe", () => {
  const now = new Date("2026-12-18T10:00:00Z");
  const bookingStart = new Date("2026-12-18T01:00:00Z");
  const base = { odometerStart: 12000, odometerEnd: 12085, actualStart: new Date("2026-12-18T01:10:00Z"), actualEnd: new Date("2026-12-18T06:00:00Z"), bookingStart, now };
  assert.equal(tripLogError(base), null);
  assert.equal(tripLogError({ ...base, odometerEnd: 12000 }), null);
  assert.match(tripLogError({ ...base, odometerEnd: 11999 })!, /lớn hơn hoặc bằng/);
  assert.match(tripLogError({ ...base, odometerEnd: 18000 })!, /5\.000 km/);
  assert.match(tripLogError({ ...base, actualEnd: base.actualStart })!, /sau giờ đi/);
  assert.match(tripLogError({ ...base, actualEnd: new Date("2026-12-18T12:00:00Z") })!, /tương lai/);
  assert.match(tripLogError({ ...base, actualStart: new Date("2026-12-16T01:00:00Z") })!, /lệch quá 1 ngày/);
});

test("khoảng thời gian của tháng theo giờ Việt Nam", () => {
  assert.deepEqual(monthBounds("2026-12"), { from: new Date("2026-11-30T17:00:00Z"), to: new Date("2026-12-31T17:00:00Z") });
  assert.equal(parseMonthParam("2026-13", new Date("2026-12-31T18:00:00Z")), "2027-01");
  assert.equal(parseMonthParam("2026-02"), "2026-02");
});

test("sửa giờ các buổi sau giữ nguyên ngày, giờ theo múi Việt Nam", () => {
  const o = retimeOccurrence("2027-01-04", "14:30", "16:00");
  assert.equal(o?.startsAt.toISOString(), "2027-01-04T07:30:00.000Z");
  assert.equal(o?.endsAt.toISOString(), "2027-01-04T09:00:00.000Z");
  assert.equal(retimeOccurrence("2027-01-04", "16:00", "14:30"), null);
  assert.equal(retimeOccurrence("2027-01-04", "25:00", "26:00"), null);
});

test("hạn đăng kiểm chặn điều xe, cảnh báo đăng kiểm và bảo dưỡng", () => {
  const tripEnd = new Date("2027-01-10T10:00:00+07:00");
  assert.equal(inspectionBlocks(null, tripEnd), false);
  assert.equal(inspectionBlocks("2027-01-10", tripEnd), false);
  assert.equal(inspectionBlocks("2027-01-09", tripEnd), true);
  assert.deepEqual(vehicleAlerts({ inspectionExpires: null, maintenanceDue: null }, "2027-01-01"), []);
  assert.deepEqual(
    vehicleAlerts({ inspectionExpires: "2026-12-31", maintenanceDue: "2027-01-20" }, "2027-01-01").map((a) => a.level),
    ["error", "warning"],
  );
  assert.equal(vehicleAlerts({ inspectionExpires: "2027-01-31", maintenanceDue: "2027-06-01" }, "2027-01-01")[0].level, "warning");
  assert.equal(vehicleAlerts({ inspectionExpires: "2027-06-01", maintenanceDue: "2026-12-01" }, "2027-01-01")[0].text.startsWith("Quá hạn bảo dưỡng"), true);
});

test("so chi phí nhiên liệu với định mức", () => {
  assert.equal(fuelNormCheck({ km: 100, fuelNorm: null, fuelCost: "500000", fuelPrice: 20000 }), null);
  const within = fuelNormCheck({ km: 200, fuelNorm: 10, fuelCost: "400000", fuelPrice: 20000 });
  assert.equal(within?.normCost, 400000);
  assert.equal(within?.over, false);
  const over = fuelNormCheck({ km: 200, fuelNorm: 10, fuelCost: "500000", fuelPrice: 20000 });
  assert.equal(over?.over, true);
  assert.equal(over?.actualLiters, 25);
});
