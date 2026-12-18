import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canonicalVoucherContent, contentSeals, journalLines, ledgerSummary, voucherContentHash } from "./finance.journal";

const content = {
  code: "PC-2026-0001",
  amount: "1500000",
  payeeName: "Nguyễn Văn A",
  postings: [
    { side: "DEBIT" as const, account: "6422", amount: "1500000" },
    { side: "CREDIT" as const, account: "1111", amount: "1500000" },
  ],
  requestId: "req_1",
};

describe("voucher content hash", () => {
  it("is stable across amount formatting and key order", () => {
    const reordered = { requestId: "req_1", postings: content.postings.map((l) => ({ amount: `0${l.amount}`, account: l.account, side: l.side })), payeeName: content.payeeName, amount: "01500000", code: content.code };
    assert.equal(canonicalVoucherContent(reordered), canonicalVoucherContent(content));
    assert.match(voucherContentHash(content), /^[0-9a-f]{64}$/);
    assert.equal(voucherContentHash(reordered), voucherContentHash(content));
  });

  it("changes when any signed field changes", () => {
    const base = voucherContentHash(content);
    assert.notEqual(voucherContentHash({ ...content, amount: "1500001" }), base);
    assert.notEqual(voucherContentHash({ ...content, payeeName: "Nguyễn Văn B" }), base);
    assert.notEqual(voucherContentHash({ ...content, postings: [{ ...content.postings[0], account: "6427" }, content.postings[1]] }), base);
    const seals = contentSeals(base, [
      { slot: "KTT", hash: base },
      { slot: "GĐ", hash: "x".repeat(64) },
      { slot: "none", hash: null },
    ]);
    assert.deepEqual(seals.map((s) => [s.slot, s.intact]), [["KTT", true], ["GĐ", false]]);
  });
});

describe("ledger summary", () => {
  it("computes opening, period totals and closing for an account prefix", () => {
    const vouchers = [
      { id: "a", code: "PC-1", date: "2026-11-20", description: "chi", postings: content.postings },
      { id: "b", code: "PC-2", date: "2026-12-05", description: "chi", postings: [{ side: "DEBIT" as const, account: "1121", amount: "300" }, { side: "CREDIT" as const, account: "1111", amount: "300" }] },
      { id: "c", code: "PC-3", date: "2026-12-09", description: "hủy chi", postings: [{ side: "DEBIT" as const, account: "1111", amount: "1500000" }, { side: "CREDIT" as const, account: "6422", amount: "1500000" }] },
      { id: "d", code: "PC-4", date: "2027-01-02", description: "sau kỳ", postings: content.postings },
    ];
    const cash = ledgerSummary(journalLines(vouchers, "111"), "2026-12");
    assert.equal(cash.opening, -1500000n);
    assert.equal(cash.debit, 1500000n);
    assert.equal(cash.credit, 300n);
    assert.equal(cash.closing, -300n);
    assert.deepEqual(cash.lines.map((l) => l.code), ["PC-2", "PC-3"]);
    const all = ledgerSummary(journalLines(vouchers), "2026-12");
    assert.equal(all.opening, 0n);
    assert.equal(all.debit, all.credit);
  });
});
