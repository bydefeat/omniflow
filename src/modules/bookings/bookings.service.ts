import { APP_TIME_ZONE, formatDate } from "@/shared/libs/format.lib";

import { BOOKING_LIMITS, type ResourceKind, VEHICLE_ALERT_DAYS } from "./bookings.constant";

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

export function weekdayIndex(day: string) {
  return (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
}

export type Occurrence = { startsAt: Date; endsAt: Date };

export function seriesOccurrences(input: {
  startsAt: Date;
  endsAt: Date;
  frequency: "DAILY" | "WEEKLY";
  weekdays: number[];
  until: string;
}): { occurrences: Occurrence[]; error: string | null } {
  const first = vnDate(input.startsAt);
  const lastAllowed = addDays(first, BOOKING_LIMITS.series.maxDays);
  if (input.until < first) return { occurrences: [], error: "Ngày kết thúc lặp phải từ ngày bắt đầu trở đi" };
  if (input.until > lastAllowed) return { occurrences: [], error: `Lịch lặp kéo dài tối đa ${BOOKING_LIMITS.series.maxDays} ngày` };
  if (input.frequency === "WEEKLY" && input.weekdays.length === 0) return { occurrences: [], error: "Chọn ít nhất một thứ trong tuần" };
  const occurrences: Occurrence[] = [];
  for (let offset = 0, day = first; day <= input.until; offset++, day = addDays(first, offset)) {
    if (input.frequency === "WEEKLY" && !input.weekdays.includes(weekdayIndex(day))) continue;
    if (occurrences.length === BOOKING_LIMITS.series.maxOccurrences) {
      return { occurrences: [], error: `Lịch lặp tối đa ${BOOKING_LIMITS.series.maxOccurrences} buổi, hãy rút ngắn ngày kết thúc` };
    }
    const shift = offset * DAY_MS;
    occurrences.push({ startsAt: new Date(input.startsAt.getTime() + shift), endsAt: new Date(input.endsAt.getTime() + shift) });
  }
  if (occurrences.length === 0) return { occurrences, error: "Không có buổi nào khớp các thứ đã chọn" };
  return { occurrences, error: null };
}

export function gridBlock(startsAt: Date, endsAt: Date, day: string, fromHour: number, toHour: number) {
  const base = vnStartOfDay(day).getTime();
  const from = base + fromHour * 3_600_000;
  const to = base + toHour * 3_600_000;
  const start = Math.max(startsAt.getTime(), from);
  const end = Math.min(endsAt.getTime(), to);
  if (end <= start) return null;
  const span = to - from;
  return { top: ((start - from) / span) * 100, height: ((end - start) / span) * 100 };
}

export function tripLogError(input: {
  odometerStart: number;
  odometerEnd: number;
  actualStart: Date;
  actualEnd: Date;
  bookingStart: Date;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  if (input.odometerEnd < input.odometerStart) return "Số km khi về phải lớn hơn hoặc bằng số km khi đi";
  if (input.odometerEnd - input.odometerStart > BOOKING_LIMITS.trip.maxKm) {
    return `Quãng đường một chuyến vượt ${BOOKING_LIMITS.trip.maxKm.toLocaleString("vi-VN")} km, vui lòng kiểm tra lại số công-tơ-mét`;
  }
  if (input.actualEnd <= input.actualStart) return "Giờ về phải sau giờ đi";
  if (input.actualEnd.getTime() > now.getTime() + BOOKING_LIMITS.graceMinutes * 60_000) return "Chưa thể ghi giờ về ở tương lai";
  if (input.actualStart.getTime() < input.bookingStart.getTime() - DAY_MS) return "Giờ đi thực tế lệch quá 1 ngày so với lịch đặt";
  return null;
}

export function monthBounds(month: string) {
  const [year, m] = month.split("-").map(Number);
  const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
  return { from: vnStartOfDay(`${month}-01`), to: vnStartOfDay(`${next}-01`) };
}

export function parseMonthParam(value: unknown, now = new Date()) {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : vnDate(now).slice(0, 7);
}

const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function retimeOccurrence(day: string, startTime: string, endTime: string): Occurrence | null {
  if (!TIME_OF_DAY.test(startTime) || !TIME_OF_DAY.test(endTime) || endTime <= startTime) return null;
  return { startsAt: new Date(`${day}T${startTime}:00${VN_OFFSET}`), endsAt: new Date(`${day}T${endTime}:00${VN_OFFSET}`) };
}

export function inspectionBlocks(inspectionExpires: string | null, tripEnd: Date) {
  return inspectionExpires !== null && inspectionExpires < vnDate(tripEnd);
}

export type VehicleAlert = { level: "error" | "warning"; text: string };

export function vehicleAlerts(resource: { inspectionExpires: string | null; maintenanceDue: string | null }, today: string): VehicleAlert[] {
  const soon = addDays(today, VEHICLE_ALERT_DAYS);
  const alerts: VehicleAlert[] = [];
  const inspection = resource.inspectionExpires;
  if (inspection && inspection < today) alerts.push({ level: "error", text: `Hết hạn đăng kiểm từ ${formatDate(inspection)}` });
  else if (inspection && inspection <= soon) alerts.push({ level: "warning", text: `Đăng kiểm hết hạn ${formatDate(inspection)}` });
  const maintenance = resource.maintenanceDue;
  if (maintenance && maintenance < today) alerts.push({ level: "warning", text: `Quá hạn bảo dưỡng từ ${formatDate(maintenance)}` });
  else if (maintenance && maintenance <= soon) alerts.push({ level: "warning", text: `Đến hạn bảo dưỡng ${formatDate(maintenance)}` });
  return alerts;
}

export function fuelNormCheck(input: { km: number; fuelNorm: number | null; fuelCost: string; fuelPrice: number }) {
  if (input.fuelNorm === null || input.km <= 0 || input.fuelPrice <= 0) return null;
  const normLiters = (input.km * input.fuelNorm) / 100;
  const normCost = Math.round(normLiters * input.fuelPrice);
  return { normLiters, normCost, actualLiters: Number(input.fuelCost) / input.fuelPrice, over: Number(input.fuelCost) > normCost };
}
