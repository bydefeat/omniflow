import { APP_TIME_ZONE } from "@/shared/libs/format.lib";

import { BOOKING_LIMITS, type ResourceKind } from "./bookings.constant";

const DAY_MS = 24 * 60 * 60 * 1000;
const VN_OFFSET = "+07:00";

export function vnDate(value: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
}

export function vnStartOfDay(day: string) {
  return new Date(`${day}T00:00:00${VN_OFFSET}`);
}

export function addDays(day: string, days: number) {
  return vnDate(new Date(vnStartOfDay(day).getTime() + days * DAY_MS + 12 * 60 * 60 * 1000));
}

export function weekStart(day: string) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

export function weekDays(start: string) {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function parseWeekParam(value: unknown, now = new Date()) {
  const day = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : vnDate(now);
  return weekStart(day);
}

export function bookingWindowError(input: { kind: ResourceKind; startsAt: Date; endsAt: Date; now?: Date }) {
  const now = input.now ?? new Date();
  const hours = (input.endsAt.getTime() - input.startsAt.getTime()) / 3_600_000;
  if (hours <= 0) return "Giờ kết thúc phải sau giờ bắt đầu";
  if (input.startsAt.getTime() < now.getTime() - BOOKING_LIMITS.graceMinutes * 60_000) return "Không đặt lịch cho thời điểm đã qua";
  if (input.startsAt.getTime() > now.getTime() + BOOKING_LIMITS.horizonDays * DAY_MS) {
    return `Chỉ đặt trước tối đa ${BOOKING_LIMITS.horizonDays} ngày`;
  }
  const max = BOOKING_LIMITS[input.kind].maxHours;
  if (hours > max) return input.kind === "ROOM" ? `Mỗi lượt đặt phòng tối đa ${max} giờ` : `Mỗi lượt đặt xe tối đa ${max / 24} ngày`;
  return null;
}

export function bookingDays(startsAt: Date, endsAt: Date, days: string[]) {
  return days.filter((day) => {
    const from = vnStartOfDay(day).getTime();
    return startsAt.getTime() < from + DAY_MS && endsAt.getTime() > from;
  });
}
