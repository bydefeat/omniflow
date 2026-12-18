import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PDFDocument } from "@cantoo/pdf-lib";

import { demoSealPng } from "@/modules/signatures/signatures.sample";

import { ConversionError, convertToPdf } from "./convert.lib";

describe("convert.lib", () => {
  it("returns PDFs unchanged and rejects fake PDFs", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = await doc.save();
    assert.equal(await convertToPdf(bytes, "a.PDF"), bytes);
    await assert.rejects(convertToPdf(new Uint8Array([1, 2, 3]), "x.pdf"), ConversionError);
  });

  it("wraps an image into a single A4 page", async () => {
    const out = await convertToPdf(demoSealPng(), "dau.png");
    const doc = await PDFDocument.load(out);
    assert.equal(doc.getPageCount(), 1);
    assert.deepEqual(doc.getPage(0).getSize(), { width: 595.28, height: 841.89 });
  });

  it("reports a clear error when LibreOffice is missing or the type is unsupported", async () => {
    process.env.DEFEAT_SOFFICE_PATH = "omniflow-missing-soffice";
    await assert.rejects(convertToPdf(new Uint8Array([1]), "don.docx"), /chưa cài LibreOffice/);
    await assert.rejects(convertToPdf(new Uint8Array([1]), "x.exe"), /Chưa hỗ trợ/);
  });
});
