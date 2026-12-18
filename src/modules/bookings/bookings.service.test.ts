import assert from "node:assert/strict";
import test from "node:test";

import { addDays, bookingDays, bookingWindowError, parseWeekParam, vnStartOfDay, weekDays, weekStart } from "./bookings.service";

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
