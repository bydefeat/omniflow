import {
  BASE_ANNUAL_DAYS,
  LEAVE_FORM_KEYS,
  LEAVE_KINDS,
  OVERTIME_FORM_KEYS,
  OVERTIME_LIMITS,
  SENIORITY_STEP_YEARS,
} from "./leave.constant";

export type LeaveInput = { kind: string; from: string; to: string; handoverId: string | null };

export type OvertimeInput = { date: string; from: string; to: string };

export function readLeave(formData: Record<string, unknown>): LeaveInput | null {
  const kind = formData[LEAVE_FORM_KEYS.kind];
  const dates = formData[LEAVE_FORM_KEYS.dates];
  if (typeof kind !== "string" || !Array.isArray(dates) || dates.length !== 2) return null;
  const [from, to] = dates;
  if (typeof from !== "string" || typeof to !== "string") return null;
  const handover = formData[LEAVE_FORM_KEYS.handover];
  return { kind, from, to, handoverId: typeof handover === "string" && handover ? handover : null };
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

export function fullYearsBetween(from: string, to: string) {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0);
}

export function annualEntitlement(hiredOn: string | null, year: number) {
  if (!hiredOn) return BASE_ANNUAL_DAYS;
  const [hy, hm, hd] = hiredOn.split("-").map(Number);
  if (hy > year) return 0;
  const yearly = BASE_ANNUAL_DAYS + Math.floor(Math.max(0, fullYearsBetween(hiredOn, `${year}-12-31`)) / SENIORITY_STEP_YEARS);
  if (hy < year) return yearly;
  const months = 12 - hm + (hd <= 15 ? 1 : 0);
  return Math.round((yearly * months) / 12);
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

export function leaveProblem(input: { kind: string; from: string; to: string; workingDays: number; available: number }) {
  const kind = leaveKindOf(input.kind);
  if (input.from > input.to) return "Ngày kết thúc phải sau ngày bắt đầu";
  if (input.workingDays === 0) return "Khoảng thời gian nghỉ không có ngày làm việc nào (toàn ngày nghỉ cuối tuần hoặc ngày lễ)";
  if (kind.maxDays !== null && input.workingDays > kind.maxDays) {
    return `${kind.value} tối đa ${kind.maxDays} ngày làm việc theo Điều 115 Bộ luật Lao động; đơn đang xin ${input.workingDays} ngày`;
  }
  if (kind.annual && input.from.slice(0, 4) !== input.to.slice(0, 4)) {
    return "Nghỉ phép năm trải qua hai năm, vui lòng tách thành hai đơn theo từng năm";
  }
  if (kind.annual && input.workingDays > input.available) {
    return `Không đủ ngày phép năm: còn ${Math.max(0, input.available)} ngày có thể dùng, đơn cần ${input.workingDays} ngày làm việc`;
  }
  return null;
}

export function rangesOverlap(a: { from: string; to: string }, b: { from: string; to: string }) {
  return a.from <= b.to && b.from <= a.to;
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
