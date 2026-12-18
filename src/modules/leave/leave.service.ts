import { formatDate } from "@/shared/libs/format.lib";
import { countWorkingDays, type HolidaySet, isWorkingDay } from "@/shared/libs/work-calendar.lib";

import {
  BASE_ANNUAL_DAYS,
  COUNTED_ABSENCE_MONTHS,
  HALF_DAY,
  LEAVE_FORM_KEYS,
  LEAVE_KINDS,
  MONTH_WORKING_DAYS,
  OVERTIME_FORM_KEYS,
  OVERTIME_LIMITS,
  SENIORITY_STEP_YEARS,
} from "./leave.constant";

export type LeavePeriod = { from: string; to: string; startsAfternoon?: boolean; endsMorning?: boolean };

export type LeaveInput = LeavePeriod & { kind: string; startsAfternoon: boolean; endsMorning: boolean; handoverId: string | null };

export type OvertimeInput = { date: string; from: string; to: string };

export function readLeave(formData: Record<string, unknown>): LeaveInput | null {
  const kind = formData[LEAVE_FORM_KEYS.kind];
  const dates = formData[LEAVE_FORM_KEYS.dates];
  if (typeof kind !== "string" || !Array.isArray(dates) || dates.length !== 2) return null;
  const [from, to] = dates;
  if (typeof from !== "string" || typeof to !== "string") return null;
  const handover = formData[LEAVE_FORM_KEYS.handover];
  return {
    kind,
    from,
    to,
    startsAfternoon: formData[LEAVE_FORM_KEYS.startHalf] === HALF_DAY.afternoon,
    endsMorning: formData[LEAVE_FORM_KEYS.endHalf] === HALF_DAY.morning,
    handoverId: typeof handover === "string" && handover ? handover : null,
  };
}

export function leaveDays(leave: LeavePeriod, holidays: HolidaySet) {
  if (leave.from > leave.to) return 0;
  const half = (flag: boolean | undefined, date: string) => (flag && isWorkingDay(date, holidays) ? 0.5 : 0);
  const days = countWorkingDays(leave.from, leave.to, holidays) - half(leave.startsAfternoon, leave.from) - half(leave.endsMorning, leave.to);
  return Math.max(0, days);
}

export function formatDays(days: number) {
  return String(days).replace(".", ",");
}

export function leavePeriodText(leave: LeavePeriod) {
  const from = formatDate(leave.from);
  const to = formatDate(leave.to);
  if (leave.from === leave.to && (leave.startsAfternoon || leave.endsMorning)) {
    return `buổi ${leave.startsAfternoon ? "chiều" : "sáng"} ngày ${from}`;
  }
  return `từ ${leave.startsAfternoon ? "chiều " : ""}ngày ${from} đến hết ${leave.endsMorning ? "buổi sáng " : ""}ngày ${to}`;
}

export function readOvertime(formData: Record<string, unknown>): OvertimeInput | null {
  const date = formData[OVERTIME_FORM_KEYS.date];
  const from = formData[OVERTIME_FORM_KEYS.from];
  const to = formData[OVERTIME_FORM_KEYS.to];
  if (typeof date !== "string" || typeof from !== "string" || typeof to !== "string") return null;
  return { date, from, to };
}

export function leaveKindOf(kind: string) {
  return LEAVE_KINDS.find((k) => k.value === kind) ?? { value: kind, annual: false, maxDays: null };
}

export function fullMonthsBetween(from: string, to: string) {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return (ty - fy) * 12 + tm - fm - (td < fd ? 1 : 0);
}

export type Absence = { year: number; kind: string; days: number };

export function excludedMonths(absences: Absence[], year: number) {
  const totals = new Map<string, number>();
  for (const a of absences) {
    if (a.year > year || !(a.kind in COUNTED_ABSENCE_MONTHS)) continue;
    const key = `${a.year}|${a.kind}`;
    totals.set(key, (totals.get(key) ?? 0) + a.days);
  }
  let total = 0;
  let inYear = 0;
  for (const [key, days] of totals) {
    const [y, kind] = key.split("|");
    const excess = Math.max(0, days - COUNTED_ABSENCE_MONTHS[kind] * MONTH_WORKING_DAYS) / MONTH_WORKING_DAYS;
    total += excess;
    if (Number(y) === year) inYear += excess;
  }
  return { total, inYear };
}

export function annualEntitlement(hiredOn: string | null, year: number, absences: Absence[] = [], seniorityFrom: string | null = null) {
  const excluded = excludedMonths(absences, year);
  const [hy, hm, hd] = hiredOn ? hiredOn.split("-").map(Number) : [0, 1, 1];
  if (hy > year) return 0;
  const tenureStart = seniorityFrom ?? hiredOn;
  const tenureMonths = tenureStart ? fullMonthsBetween(tenureStart, `${year}-12-31`) - excluded.total : 0;
  const yearly = BASE_ANNUAL_DAYS + Math.floor(Math.max(0, Math.floor(tenureMonths / 12)) / SENIORITY_STEP_YEARS);
  const months = hy < year ? 12 : 12 - hm + (hd <= 15 ? 1 : 0);
  return Math.round((yearly * Math.max(0, months - excluded.inYear)) / 12);
}

export function shortenLeaveProblem(input: { from: string; to: string; newEnd: string; today: string }) {
  if (input.newEnd < input.from) return "Ngày kết thúc mới không được trước ngày bắt đầu nghỉ";
  if (input.newEnd < input.today) return "Ngày kết thúc mới không được trước hôm nay";
  if (input.newEnd >= input.to) return "Ngày kết thúc mới phải trước ngày kết thúc hiện tại";
  return null;
}

export function shortenedLeave<T extends LeavePeriod>(leave: T, newEnd: string, holidays: HolidaySet) {
  const next = { ...leave, to: newEnd, endsMorning: false };
  return { period: next, days: leaveDays(next, holidays), restored: leaveDays(leave, holidays) - leaveDays(next, holidays) };
}

export type Balance = {
  year: number;
  entitled: number;
  carried: number;
  adjustment: number;
  used: number;
  pending: number;
  remaining: number;
  available: number;
};

export function computeBalance(input: Omit<Balance, "remaining" | "available">): Balance {
  const remaining = input.entitled + input.carried + input.adjustment - input.used;
  return { ...input, remaining, available: remaining - input.pending };
}

export function leaveProblem(input: LeavePeriod & { kind: string; workingDays: number; available: number }) {
  const kind = leaveKindOf(input.kind);
  if (input.from > input.to) return "Ngày kết thúc phải sau ngày bắt đầu";
  if (input.from === input.to && input.startsAfternoon && input.endsMorning) {
    return "Nghỉ trong một ngày thì không thể vừa bắt đầu từ buổi chiều vừa kết thúc hết buổi sáng";
  }
  if (input.workingDays === 0) return "Khoảng thời gian nghỉ không có ngày làm việc nào (toàn ngày nghỉ cuối tuần hoặc ngày lễ)";
  if (kind.maxDays !== null && input.workingDays > kind.maxDays) {
    return `${kind.value} tối đa ${kind.maxDays} ngày làm việc theo Điều 115 Bộ luật Lao động; đơn đang xin ${formatDays(input.workingDays)} ngày`;
  }
  if (kind.annual && input.from.slice(0, 4) !== input.to.slice(0, 4)) {
    return "Nghỉ phép năm trải qua hai năm, vui lòng tách thành hai đơn theo từng năm";
  }
  if (kind.annual && input.workingDays > input.available) {
    return `Không đủ ngày phép năm: còn ${formatDays(Math.max(0, input.available))} ngày có thể dùng, đơn cần ${formatDays(input.workingDays)} ngày làm việc`;
  }
  return null;
}

function halfSlots(p: LeavePeriod) {
  return { start: `${p.from}${p.startsAfternoon ? "b" : "a"}`, end: `${p.to}${p.endsMorning ? "a" : "b"}` };
}

export function rangesOverlap(a: LeavePeriod, b: LeavePeriod) {
  const x = halfSlots(a);
  const y = halfSlots(b);
  return x.start <= y.end && y.start <= x.end;
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function overtimeHours(from: string, to: string) {
  const a = TIME.exec(from);
  const b = TIME.exec(to);
  if (!a || !b) return NaN;
  const minutes = Number(b[1]) * 60 + Number(b[2]) - (Number(a[1]) * 60 + Number(a[2]));
  return minutes > 0 ? minutes / 60 : NaN;
}

export function overtimeProblem(input: { hours: number; restDay: boolean; sameDay: number; month: number; year: number }) {
  const { hours } = input;
  if (!Number.isFinite(hours)) return "Giờ kết thúc làm thêm phải sau giờ bắt đầu (trong cùng một ngày)";
  const dayCap = input.restDay ? OVERTIME_LIMITS.restDayHours : OVERTIME_LIMITS.normalDailyHours * OVERTIME_LIMITS.workdayRatio;
  if (input.sameDay + hours > dayCap) {
    return input.restDay
      ? `Làm thêm vào ngày nghỉ, ngày lễ không quá ${dayCap} giờ/ngày (đã có ${input.sameDay} giờ, đơn này ${hours} giờ)`
      : `Làm thêm ngày thường không quá ${dayCap} giờ/ngày, tức 50% giờ làm việc bình thường (đã có ${input.sameDay} giờ, đơn này ${hours} giờ)`;
  }
  if (input.month + hours > OVERTIME_LIMITS.monthHours) {
    return `Vượt trần ${OVERTIME_LIMITS.monthHours} giờ làm thêm/tháng (đã có ${input.month} giờ, đơn này ${hours} giờ)`;
  }
  if (input.year + hours > OVERTIME_LIMITS.yearHours) {
    return `Vượt trần ${OVERTIME_LIMITS.yearHours} giờ làm thêm/năm (đã có ${input.year} giờ, đơn này ${hours} giờ)`;
  }
  return null;
}
