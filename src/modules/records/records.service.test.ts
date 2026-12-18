import assert from "node:assert/strict";
import test from "node:test";

import { archiveDeadline, archiveOverdue, sheetRanges, sortByDocumentDate } from "./records.service";

test("đánh số tờ liên tục trong hồ sơ", () => {
  assert.deepEqual(sheetRanges([2, 1, 3]), ["1-2", "3", "4-6"]);
  assert.deepEqual(sheetRanges([2, null, 3]), ["1-2", "", ""]);
  assert.deepEqual(sheetRanges([]), []);
});

test("thời hạn nộp lưu 01 năm kể từ khi kết thúc công việc", () => {
  const closed = new Date("2025-12-01T03:00:00Z");
  assert.equal(archiveDeadline(closed).toISOString(), "2026-12-01T03:00:00.000Z");
  assert.equal(archiveOverdue(closed, new Date("2026-11-30T00:00:00Z")), false);
  assert.equal(archiveOverdue(closed, new Date("2026-12-18T00:00:00Z")), true);
  assert.equal(archiveOverdue(null), false);
});

test("sắp xếp văn bản theo thời gian, văn bản chưa có ngày xếp cuối", () => {
  const rows = [{ id: "c", date: null }, { id: "b", date: "2026-03-01" }, { id: "a", date: new Date("2026-01-05") }];
  assert.deepEqual(sortByDocumentDate(rows).map((r) => r.id), ["a", "b", "c"]);
});
