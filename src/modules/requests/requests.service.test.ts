import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { diffRevisions, resolveAttachmentType } from "./requests.service";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...Buffer.from(p, "latin1")] : p)));

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ZIP = [0x50, 0x4b, 0x03, 0x04];

describe("resolveAttachmentType", () => {
  it("returns the canonical type when extension and content agree", () => {
    assert.equal(resolveAttachmentType(bytes("%PDF-1.7\n"), "hoa_don.PDF"), "application/pdf");
    assert.equal(resolveAttachmentType(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "a.png"), "image/png");
    assert.equal(resolveAttachmentType(bytes([0xff, 0xd8, 0xff, 0xe1]), "anh.jfif"), "image/jpeg");
    assert.equal(resolveAttachmentType(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "), "a.webp"), "image/webp");
    assert.equal(
      resolveAttachmentType(bytes(ZIP, "....word/document.xml"), "bao_gia.docx"),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    assert.equal(
      resolveAttachmentType(bytes(ZIP, "....xl/workbook.xml"), "bang_ke.xlsx"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  });

  it("accepts common real-world variants", () => {
    assert.equal(resolveAttachmentType(bytes("\r\n  %PDF-1.4"), "scan.pdf"), "application/pdf");
    assert.equal(resolveAttachmentType(bytes(OLE), "bang_ke.xls"), "application/vnd.ms-excel");
    assert.equal(resolveAttachmentType(bytes([0xef, 0xbb, 0xbf], "<html><table>"), "sao_ke.xls"), "application/vnd.ms-excel");
    assert.equal(resolveAttachmentType(bytes('<?xml version="1.0"?><Workbook>'), "erp.xls"), "application/vnd.ms-excel");
    assert.equal(resolveAttachmentType(bytes("{\\rtf1\\ansi"), "to_trinh.doc"), "application/msword");
    assert.equal(resolveAttachmentType(bytes(OLE), "to_trinh.doc"), "application/msword");
  });

  it("rejects content that does not match the extension", () => {
    assert.equal(resolveAttachmentType(bytes("<html><script>"), "hoa_don.pdf"), null);
    assert.equal(resolveAttachmentType(bytes("MZ\x90\x00"), "a.png"), null);
    assert.equal(resolveAttachmentType(bytes(ZIP, "evil/payload"), "a.docx"), null);
    assert.equal(resolveAttachmentType(bytes("<html>"), "a.doc"), null);
  });

  it("rejects unknown or missing extensions", () => {
    assert.equal(resolveAttachmentType(bytes("%PDF-1.7"), "hoa_don.exe"), null);
    assert.equal(resolveAttachmentType(bytes("%PDF-1.7"), "hoa_don"), null);
    assert.equal(resolveAttachmentType(bytes("<svg>"), "a.svg"), null);
  });
});

describe("diffRevisions", () => {
  const base = {
    title: "Mua laptop",
    reason: "Thay máy cũ",
    formData: { vendor: "ABC" },
    totalAmount: "20000000.00",
    items: [{ name: "Laptop", unit: "cái", quantity: "1.00", unitPrice: "20000000.00", amount: "20000000.00", sortOrder: 0 }],
    attachments: [{ id: "a1", fileName: "bao-gia.pdf" }],
  };
  const schema = [{ key: "vendor", label: "Nhà cung cấp", type: "text" as const, required: false }];

  it("không có thay đổi khi hai vòng giống nhau", () => {
    assert.deepEqual(diffRevisions(base, structuredClone(base), schema), []);
  });

  it("liệt kê thay đổi trường, hạng mục và tệp", () => {
    const next = {
      ...structuredClone(base),
      formData: { vendor: "XYZ" },
      totalAmount: "42000000.00",
      items: [
        { ...base.items[0], unitPrice: "21000000.00", quantity: "2.00", amount: "42000000.00", sortOrder: 5 },
        { name: "Chuột", unit: "cái", quantity: "1.00", unitPrice: "0.00", amount: "0.00", sortOrder: 1 },
      ],
      attachments: [{ id: "a2", fileName: "bao-gia-moi.pdf" }],
    };
    const labels = diffRevisions(base, next, schema).map((c) => `${c.section}|${c.label}|${c.before}|${c.after}`);
    assert.deepEqual(labels, [
      "Nội dung|Nhà cung cấp|ABC|XYZ",
      "Nội dung|Tổng tiền|20000000.00|42000000.00",
      "Hạng mục|Dòng 1 · Số lượng|1.00|2.00",
      "Hạng mục|Dòng 1 · Đơn giá|20000000.00|21000000.00",
      "Hạng mục|Dòng 1 · Thành tiền|20000000.00|42000000.00",
      "Hạng mục|Dòng 2|—|Chuột",
      "Tệp đính kèm|bao-gia.pdf|bao-gia.pdf|Đã gỡ",
      "Tệp đính kèm|bao-gia-moi.pdf|—|Thêm mới",
    ]);
  });
});
