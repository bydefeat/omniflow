import assert from "node:assert/strict";
import test from "node:test";

import {
  archiveDeadline,
  archiveOverdue,
  formatRecordCode,
  retentionExpired,
  retentionExpiresOn,
  retentionYears,
  sheetRanges,
  sortByDocumentDate,
} from "./records.service";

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

test("thời hạn bảo quản tính từ 01/01 năm sau năm công việc kết thúc", () => {
  assert.equal(retentionYears("Vĩnh viễn"), null);
  assert.equal(retentionYears("10 năm"), 10);
  assert.throws(() => retentionYears("mười năm"));
  assert.equal(retentionExpiresOn("10 năm", new Date("2015-06-30T03:00:00Z")), "2026-01-01");
  assert.equal(retentionExpiresOn("5 năm", new Date("2020-12-31T18:00:00Z")), "2027-01-01");
  assert.equal(retentionExpiresOn("Vĩnh viễn", new Date("1990-01-01T00:00:00Z")), null);
});

test("hồ sơ hết hạn bảo quản; hồ sơ vĩnh viễn không bao giờ hết hạn", () => {
  const closed = new Date("2015-06-30T03:00:00Z");
  assert.equal(retentionExpired("10 năm", closed, "2025-12-31"), false);
  assert.equal(retentionExpired("10 năm", closed, "2026-01-01"), true);
  assert.equal(retentionExpired("70 năm", closed, "2026-12-18"), false);
  assert.equal(retentionExpired("Vĩnh viễn", new Date("1900-01-01T00:00:00Z"), "2999-01-01"), false);
  assert.equal(retentionExpired("5 năm", null, "2999-01-01"), false);
});

test("mã biên bản giao nhận và hồ sơ hủy", () => {
  assert.equal(formatRecordCode("GN", 2026, 3), "GN-2026-0003");
  assert.equal(formatRecordCode("HTL", 2026, 12), "HTL-2026-0012");
});
