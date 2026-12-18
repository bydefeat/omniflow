import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  defaultSettlementDue,
  invoiceComparison,
  linkCapProblem,
  linkSourceProblem,
  linkTargetOf,
  voucherInvoiceProblem,
} from "./finance.service";

describe("request links", () => {
  it("maps sources to the request they may produce", () => {
    assert.equal(linkTargetOf({ typeCode: "ASSET_BUY", kind: "PURCHASE" }), "PAYMENT");
    assert.equal(linkTargetOf({ typeCode: "CONG_TAC", kind: null }), "ADVANCE");
    assert.equal(linkTargetOf({ typeCode: "LEAVE", kind: null }), null);
    assert.equal(linkTargetOf({ typeCode: "PAYMENT", kind: "PAYMENT" }), null);
  });

  it("only links approved sources owned by the actor or a purchaser", () => {
    const base = { status: "APPROVED", sourceRequesterId: "a", actorId: "a", actorRoles: [], target: "PAYMENT" as const, wanted: "PAYMENT" as const };
    assert.equal(linkSourceProblem(base), null);
    assert.equal(linkSourceProblem({ ...base, status: "COMPLETED" }), null);
    assert.match(linkSourceProblem({ ...base, status: "IN_REVIEW" })!, /chưa được duyệt/);
    assert.match(linkSourceProblem({ ...base, actorId: "b" })!, /người lập đơn gốc/);
    assert.equal(linkSourceProblem({ ...base, actorId: "b", actorRoles: ["purchaser"] }), null);
    assert.match(linkSourceProblem({ ...base, wanted: "ADVANCE" })!, /không lập được/);
    assert.match(
      linkSourceProblem({ ...base, target: "ADVANCE", wanted: "ADVANCE", actorId: "b", actorRoles: ["purchaser"] })!,
      /người lập đơn gốc/,
    );
  });

  it("never lets linked requests exceed the approved amount", () => {
    assert.equal(linkCapProblem({ cap: 25_740_000n, used: 0n, requested: 25_740_000n, sourceCode: "X" }), null);
    assert.match(linkCapProblem({ cap: 25_740_000n, used: 0n, requested: 25_740_001n, sourceCode: "X" })!, /chỉ còn 25\.740\.000/);
    assert.match(linkCapProblem({ cap: 10n, used: 20n, requested: 1n, sourceCode: "X" })!, /chỉ còn 0/);
    assert.equal(linkCapProblem({ cap: null, used: 0n, requested: 99n, sourceCode: "X" }), null);
  });

  it("defaults the settlement due date within the allowed window", () => {
    assert.equal(defaultSettlementDue("2026-12-20", "2026-12-18", 30), "2026-12-25");
    assert.equal(defaultSettlementDue("2027-03-01", "2026-12-18", 30), "2027-01-17");
    assert.equal(defaultSettlementDue("2026-12-01", "2026-12-18", 30), "2026-12-19");
    assert.equal(defaultSettlementDue(null, "2026-12-18", 30), "2027-01-17");
  });
});

describe("supplier invoices and vouchers", () => {
  it("compares invoices with the approved amount first", () => {
    assert.equal(invoiceComparison({ invoiceTotal: 0n, invoiceCount: 0, proposed: 10n, approved: null }), null);
    assert.equal(invoiceComparison({ invoiceTotal: 25_740_000n, invoiceCount: 1, proposed: 26_400_000n, approved: 25_740_000n }), null);
    assert.match(
      invoiceComparison({ invoiceTotal: 35_200_000n, invoiceCount: 1, proposed: 26_400_000n, approved: 25_740_000n })!,
      /vượt số được duyệt 25\.740\.000 .* là 9\.460\.000/,
    );
    assert.match(invoiceComparison({ invoiceTotal: 5n, invoiceCount: 1, proposed: 10n, approved: null })!, /thấp hơn tổng đề nghị/);
  });

  it("blocks paying more than the invoices", () => {
    assert.equal(voucherInvoiceProblem({ invoiceCount: 0, invoiceTotal: 0n, committedAfter: 10n }), null);
    assert.equal(voucherInvoiceProblem({ invoiceCount: 1, invoiceTotal: 10n, committedAfter: 10n }), null);
    assert.match(voucherInvoiceProblem({ invoiceCount: 1, invoiceTotal: 10n, committedAfter: 11n })!, /vượt tổng hóa đơn/);
  });
});
