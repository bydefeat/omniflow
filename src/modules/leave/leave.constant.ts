export const ANNUAL_LEAVE = "Nghỉ phép năm";

export const LEAVE_KINDS: { value: string; annual: boolean; maxDays: number | null }[] = [
  { value: ANNUAL_LEAVE, annual: true, maxDays: null },
  { value: "Nghỉ ốm", annual: false, maxDays: null },
  { value: "Nghỉ việc riêng", annual: false, maxDays: null },
  { value: "Nghỉ việc riêng có lương - bản thân kết hôn", annual: false, maxDays: 3 },
  { value: "Nghỉ việc riêng có lương - con kết hôn", annual: false, maxDays: 1 },
  { value: "Nghỉ việc riêng có lương - cha mẹ (hai bên), vợ/chồng, con chết", annual: false, maxDays: 3 },
];

export const LEAVE_FORM_KEYS = { kind: "leaveKind", dates: "leaveDates", handover: "handover" } as const;

export const OVERTIME_FORM_KEYS = { date: "overtimeDate", from: "overtimeFrom", to: "overtimeTo" } as const;

export const BASE_ANNUAL_DAYS = 12;

export const SENIORITY_STEP_YEARS = 5;

export const OVERTIME_LIMITS = {
  normalDailyHours: 8,
  workdayRatio: 0.5,
  restDayHours: 12,
  monthHours: 40,
  yearHours: 200,
} as const;
