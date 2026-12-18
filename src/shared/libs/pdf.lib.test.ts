import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatPlaceDate, justifiedGap, wrapText, wrapWords } from "./pdf.lib";

const mono = { widthOfTextAtSize: (text: string, size: number) => text.length * size };

describe("pdf.lib layout", () => {
  it("wraps words to the available width", () => {
    assert.deepEqual(wrapText("aa bb cc dd", mono, 1, 5), ["aa bb", "cc dd"]);
    assert.deepEqual(wrapText("one\ntwo", mono, 1, 10), ["one", "two"]);
    assert.deepEqual(wrapText("", mono, 1, 10), [""]);
  });

  it("honours a narrower first line and splits overlong words", () => {
    assert.deepEqual(wrapWords("aa bb cc", mono, 1, 5, 2), [["aa"], ["bb", "cc"]]);
    assert.deepEqual(wrapText("abcdefgh", mono, 1, 3), ["abc", "def", "gh"]);
  });

  it("stretches gaps for justified lines except the last", () => {
    assert.equal(justifiedGap(["aa", "bb", "cc"], mono, 1, 10, false), 2);
    assert.equal(justifiedGap(["aa", "bb"], mono, 1, 10, true), 1);
    assert.equal(justifiedGap(["aa"], mono, 1, 10, false), 1);
  });

  it("formats NĐ30 place and date with zero-padded day and Jan/Feb months", () => {
    assert.equal(formatPlaceDate("Hà Nội", new Date("2026-02-04T03:00:00Z")), "Hà Nội, ngày 04 tháng 02 năm 2026");
    assert.equal(formatPlaceDate("Hà Nội", new Date("2026-11-20T03:00:00Z")), "Hà Nội, ngày 20 tháng 11 năm 2026");
    assert.equal(formatPlaceDate("Hà Nội", new Date("2026-03-31T18:00:00Z")), "Hà Nội, ngày 01 tháng 4 năm 2026");
  });
});
