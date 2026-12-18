import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  decisionContent,
  formatSymbol,
  generateVerifyCode,
  incomingSituation,
  initialsOf,
  numberLine,
  numericToVnd,
  padNumber,
  signerLines,
  symbolSuffix,
  titleForRoles,
  unitAbbreviation,
  vietnamToday,
} from "./documents.service";
import { withListPunctuation } from "./documents.template";

describe("documents numbering", () => {
  it("pads numbers below 10 and keeps larger ones", () => {
    assert.equal(padNumber(5), "05");
    assert.equal(padNumber(12), "12");
    assert.equal(padNumber(1234), "1234");
  });

  it("formats symbols per NĐ30 Phụ lục III", () => {
    assert.equal(formatSymbol(5, "TO_TRINH", "OMF", "KT"), "05/TTr-OMF");
    assert.equal(formatSymbol(12, "QUYET_DINH", "OMF", "KT"), "12/QĐ-OMF");
    assert.equal(formatSymbol(3, "GIAY_NGHI_PHEP", "OMF", "NS"), "03/GNP-OMF");
    assert.equal(formatSymbol(27, "CONG_VAN", "OMF", unitAbbreviation("PB_KT")), "27/OMF-KT");
    assert.throws(() => formatSymbol(0, "CONG_VAN", "OMF", "KT"));
    assert.throws(() => formatSymbol(1.5, "CONG_VAN", "OMF", "KT"));
  });

  it("leaves a blank number before issuance", () => {
    assert.equal(numberLine(null, symbolSuffix("THONG_BAO", "OMF", "KT")), "Số:        /TB-OMF");
    assert.equal(numberLine("08/TB-OMF", "TB-OMF"), "Số: 08/TB-OMF");
  });

  it("builds KT./TL./TUQ. signer lines", () => {
    assert.deepEqual(signerLines("DIRECT", null, "Tổng giám đốc"), ["TỔNG GIÁM ĐỐC"]);
    assert.deepEqual(signerLines("KT", "Tổng giám đốc", "Phó Tổng giám đốc"), ["KT. TỔNG GIÁM ĐỐC", "PHÓ TỔNG GIÁM ĐỐC"]);
    assert.deepEqual(signerLines("TUQ", "Tổng giám đốc", "Trưởng phòng"), ["TUQ. TỔNG GIÁM ĐỐC", "TRƯỞNG PHÒNG"]);
  });

  it("derives drafter initials without diacritics", () => {
    assert.equal(initialsOf("Đặng Thị Ánh"), "DTA");
    assert.equal(initialsOf("  Nguyễn  Văn   An "), "NVA");
  });

  it("generates unambiguous verify codes", () => {
    assert.match(generateVerifyCode(2026), /^OF-2026-[A-HJ-NP-Z2-9]{8}$/);
  });

  it("uses the Vietnam calendar day", () => {
    assert.equal(vietnamToday(new Date("2026-12-31T18:00:00Z")), "2027-01-01");
  });

  it("maps roles to signer titles", () => {
    assert.equal(titleForRoles("employee,ceo"), "Tổng giám đốc");
    assert.equal(titleForRoles("employee"), "Nhân viên");
  });
});

describe("incoming situation", () => {
  const today = "2026-06-10";
  it("classifies deadlines", () => {
    assert.equal(incomingSituation({ status: "PROCESSING", deadline: "2026-06-09", completedAt: null }, today), "OVERDUE");
    assert.equal(incomingSituation({ status: "PROCESSING", deadline: "2026-06-10", completedAt: null }, today), "IN_PROGRESS");
    assert.equal(incomingSituation({ status: "PROCESSING", deadline: null, completedAt: null }, today), "NO_DEADLINE");
    assert.equal(incomingSituation({ status: "DONE", deadline: "2026-06-05", completedAt: new Date("2026-06-05T17:30:00Z") }, today), "LATE");
    assert.equal(incomingSituation({ status: "DONE", deadline: "2026-06-05", completedAt: new Date("2026-06-05T16:30:00Z") }, today), "ON_TIME");
    assert.equal(incomingSituation({ status: "RECALLED", deadline: "2026-06-01", completedAt: null }, today), "CANCELLED");
  });
});

describe("document helpers", () => {
  it("reads Postgres numeric strings as whole đồng without floats", () => {
    assert.equal(numericToVnd("80000000.00"), 80_000_000n);
    assert.equal(numericToVnd("1234.50"), 1235n);
    assert.equal(numericToVnd("999999999999999.49"), 999_999_999_999_999n);
    assert.equal(numericToVnd(null), 0n);
  });

  it("punctuates recipient lists", () => {
    assert.deepEqual(withListPunctuation(["Như trên", "Lưu: VT.", " "]), ["Như trên;", "Lưu: VT."]);
  });
});

describe("decision content", () => {
  const base = {
    orgName: "Công ty Cổ phần OmniFlow",
    authority: "Tổng giám đốc Công ty Cổ phần OmniFlow",
    requestCode: "REQ-2026-0001",
    requestDate: "18/12/2026",
    requesterName: "Võ Hoàng Nam",
    position: "Nhân viên",
    departmentName: "Công nghệ thông tin",
    reason: "Thay máy hỏng",
    formData: {},
    vatTotal: 0n,
  };

  it("approves purchases with approved amounts in figures and words", () => {
    const { subject, content } = decisionContent({
      ...base,
      typeCode: "ASSET_BUY",
      title: "Mua laptop",
      items: [{ name: "Laptop", unit: "cái", quantity: "2.00", unitPrice: "12870000", amount: "25740000" }],
      total: 25_740_000n,
    });
    assert.equal(subject, "Về việc phê duyệt mua laptop");
    assert.equal(content.articles?.length, 3);
    assert.match(content.articles![0], /25\.740\.000 đồng \(bằng chữ: Hai mươi lăm triệu/);
    assert.match(content.articles![0], /Laptop: 2 cái × 12\.870\.000 đồng/);
    assert.match(content.articles![1], /biên bản nghiệm thu/);
    assert.match(content.articles![2], /hiệu lực kể từ ngày ký/);
    assert.match(content.bases![0], /Điều lệ/);
    assert.match(content.bases![2], /REQ-2026-0001 ngày 18\/12\/2026 của ông \(bà\) Võ Hoàng Nam/);
  });

  it("sends staff on business trips", () => {
    const { subject, content } = decisionContent({
      ...base,
      typeCode: "CONG_TAC",
      title: "Công tác Đà Nẵng",
      formData: { destination: "Đà Nẵng", purpose: "Triển khai hệ thống", tripDates: ["2026-12-20", "2026-12-22"], companions: "Hồ Minh Tú", estimatedCost: "6000000" },
      items: [],
      total: null,
    });
    assert.match(subject, /cử ông \(bà\) Võ Hoàng Nam đi công tác/);
    assert.match(content.articles![0], /cùng Hồ Minh Tú đi công tác tại Đà Nẵng từ ngày 20\/12\/2026 đến hết ngày 22\/12\/2026/);
    assert.match(content.articles![0], /6\.000\.000 đồng \(bằng chữ: Sáu triệu/);
  });

  it("approves recruitment plans", () => {
    const { content } = decisionContent({ ...base, typeCode: "RECRUIT", title: "Tuyển dev", formData: { position: "Lập trình viên", headcount: 2 }, items: [], total: null });
    assert.match(content.articles![0], /tuyển dụng 2 người cho vị trí Lập trình viên/);
  });
});
