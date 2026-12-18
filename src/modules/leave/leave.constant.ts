import type { FormField } from "@/modules/request-types/request-types.validation";

export const ANNUAL_LEAVE = "Nghỉ phép năm";

export const SICK_LEAVE = "Nghỉ ốm";

export const UNPAID_LEAVE = "Nghỉ việc riêng";

export const LEAVE_KINDS: { value: string; annual: boolean; maxDays: number | null }[] = [
  { value: ANNUAL_LEAVE, annual: true, maxDays: null },
  { value: SICK_LEAVE, annual: false, maxDays: null },
  { value: UNPAID_LEAVE, annual: false, maxDays: null },
  { value: "Nghỉ việc riêng có lương - bản thân kết hôn", annual: false, maxDays: 3 },
  { value: "Nghỉ việc riêng có lương - con kết hôn", annual: false, maxDays: 1 },
  { value: "Nghỉ việc riêng có lương - cha mẹ (hai bên), vợ/chồng, con chết", annual: false, maxDays: 3 },
];

export const LEAVE_FORM_KEYS = {
  kind: "leaveKind",
  dates: "leaveDates",
  handover: "handover",
  startHalf: "leaveStartHalf",
  endHalf: "leaveEndHalf",
} as const;

export const HALF_DAY = { morning: "Buổi sáng", afternoon: "Buổi chiều" } as const;

export const LEAVE_HALF_FIELDS: FormField[] = [
  { key: LEAVE_FORM_KEYS.startHalf, label: "Ngày đầu nghỉ từ", type: "select", required: false, options: [HALF_DAY.morning, HALF_DAY.afternoon] },
  { key: LEAVE_FORM_KEYS.endHalf, label: "Ngày cuối nghỉ đến hết", type: "select", required: false, options: [HALF_DAY.afternoon, HALF_DAY.morning] },
];

export const OVERTIME_FORM_KEYS = { date: "overtimeDate", from: "overtimeFrom", to: "overtimeTo" } as const;

export const BASE_ANNUAL_DAYS = 12;

export const SENIORITY_STEP_YEARS = 5;

export const MONTH_WORKING_DAYS = 22;

export const COUNTED_ABSENCE_MONTHS: Record<string, number> = { [UNPAID_LEAVE]: 1, [SICK_LEAVE]: 2 };

export const OVERTIME_LIMITS = {
  normalDailyHours: 8,
  workdayRatio: 0.5,
  restDayHours: 12,
  monthHours: 40,
  yearHours: 200,
} as const;
