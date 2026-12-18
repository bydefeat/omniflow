import { ARCHIVE_DEADLINE_MONTHS, PERMANENT_RETENTION } from "./records.constant";

export function sheetRanges(pages: (number | null)[]) {
  let next = 1;
  let known = true;
  return pages.map((count) => {
    if (!known || !count) {
      known = false;
      return "";
    }
    const range = count === 1 ? String(next) : `${next}-${next + count - 1}`;
    next += count;
    return range;
  });
}

export function archiveDeadline(closedAt: Date) {
  const due = new Date(closedAt);
  due.setMonth(due.getMonth() + ARCHIVE_DEADLINE_MONTHS);
  return due;
}

export function archiveOverdue(closedAt: Date | null, now = new Date()) {
  return closedAt != null && archiveDeadline(closedAt) < now;
}

export function sortByDocumentDate<T extends { date: Date | string | null }>(rows: T[]) {
  const time = (value: Date | string | null) => (value == null ? Number.MAX_SAFE_INTEGER : new Date(value).getTime());
  return [...rows].sort((a, b) => time(a.date) - time(b.date));
}

export function retentionYears(retention: string) {
  if (retention === PERMANENT_RETENTION) return null;
  const match = /^(\d{1,3}) năm$/.exec(retention);
  if (!match) throw new RangeError(`Thời hạn bảo quản không hợp lệ: ${retention}`);
  return Number(match[1]);
}

export function vietnamYearOf(date: Date) {
  return new Date(date.getTime() + 7 * 3_600_000).getUTCFullYear();
}

export function retentionExpiresOn(retention: string, closedAt: Date) {
  const years = retentionYears(retention);
  if (years == null) return null;
  return `${vietnamYearOf(closedAt) + 1 + years}-01-01`;
}

export function retentionExpired(retention: string, closedAt: Date | null, today: string) {
  if (!closedAt) return false;
  const expires = retentionExpiresOn(retention, closedAt);
  return expires != null && expires <= today;
}

export function formatRecordCode(prefix: string, year: number, sequence: number) {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}
