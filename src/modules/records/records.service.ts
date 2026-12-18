import { ARCHIVE_DEADLINE_MONTHS } from "./records.constant";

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
