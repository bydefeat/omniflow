const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const VN_OFFSET = 7 * HOUR;

export const WORK_HOURS = { start: 8, end: 17 } as const;

export type HolidaySet = ReadonlySet<string>;

export function vnDateOf(instant: Date) {
  return new Date(instant.getTime() + VN_OFFSET).toISOString().slice(0, 10);
}

export function vnMidnight(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - VN_OFFSET);
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function isWeekend(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

export function isWorkingDay(date: string, holidays: HolidaySet) {
  return !isWeekend(date) && !holidays.has(date);
}

export function countWorkingDays(from: string, to: string, holidays: HolidaySet) {
  let total = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (isWorkingDay(date, holidays)) total++;
  }
  return total;
}

export function addWorkingHours(from: Date, hours: number, holidays: HolidaySet) {
  let remaining = hours * HOUR;
  let local = from.getTime() + VN_OFFSET;
  for (let guard = 0; guard < 5000; guard++) {
    const day = Math.floor(local / DAY) * DAY;
    const open = day + WORK_HOURS.start * HOUR;
    const close = day + WORK_HOURS.end * HOUR;
    const nextOpen = day + DAY + WORK_HOURS.start * HOUR;
    if (!isWorkingDay(new Date(day).toISOString().slice(0, 10), holidays) || local >= close) {
      local = nextOpen;
      continue;
    }
    if (local < open) local = open;
    if (local + remaining <= close) return new Date(local + remaining - VN_OFFSET);
    remaining -= close - local;
    local = nextOpen;
  }
  throw new RangeError("Không tính được hạn xử lý trong giờ làm việc");
}
