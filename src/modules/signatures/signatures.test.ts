import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { PDFDocument } from "@cantoo/pdf-lib";

import {
  createRootCa,
  decryptPrivateKey,
  encryptPrivateKey,
  issueCertificate,
  pemToDer,
  WrongSecretError,
} from "./signatures.crypto";
import { type RevocationLookup, signPdfBytes, verifySignedPdf } from "./signatures.pdf";
import { InternalCaProvider } from "./signatures.provider";
import { demoSealPng, demoSignaturePng, renderSamplePdf } from "./signatures.sample";

const ca = createRootCa("OmniFlow Root CA", "OmniFlow");
const rootDer = pemToDer(ca.certificatePem);
const people = [
  issueCertificate(ca, { commonName: "Phạm Đức Anh", organization: "OmniFlow", organizationalUnit: "IT", email: "a@omniflow.local" }),
  issueCertificate(ca, { commonName: "Trần Minh Quân", organization: "OmniFlow", organizationalUnit: "Ban GĐ", email: "b@omniflow.local" }),
];
const organization = issueCertificate(ca, { commonName: "Công ty Cổ phần OmniFlow", organization: "Công ty Cổ phần OmniFlow" });
const all = [...people, organization];
const revocations = new Map<string, Date | null>(all.map((p) => [p.certificate.serialNumber, null]));
const lookup: RevocationLookup = async (serial) => (revocations.has(serial) ? { revokedAt: revocations.get(serial)! } : undefined);

const provider = (issued: (typeof all)[number]) =>
  new InternalCaProvider(issued.privateKey, [pemToDer(issued.certificate.certificatePem), rootDer]);

let signed: Uint8Array;

describe("signatures crypto", () => {
  it("round-trips the private key with the right PIN and rejects a wrong PIN or binding", () => {
    const envelope = encryptPrivateKey(people[0].privateKey, "123456", "serial-1");
    const key = decryptPrivateKey(envelope, "123456", "serial-1");
    assert.deepEqual(
      key.export({ type: "pkcs8", format: "der" }),
      people[0].privateKey.export({ type: "pkcs8", format: "der" }),
    );
    assert.throws(() => decryptPrivateKey(envelope, "654321", "serial-1"), WrongSecretError);
    assert.throws(() => decryptPrivateKey(envelope, "123456", "serial-2"), WrongSecretError);
  });
});

describe("signatures pdf", () => {
  before(async () => {
    const { pdf, slots } = await renderSamplePdf();
    const signedAt = new Date();
    let current = pdf;
    for (const [i, person] of people.entries()) {
      current = await signPdfBytes(current, provider(person), {
        slot: slots[i],
        reason: "Phê duyệt",
        signerName: person.certificate.subject,
        signedAt,
        appearance: {
          kind: "PERSON",
          appearance: { signerName: `Người ${i}`, title: "Giám đốc", mode: i ? "KT" : "DIRECT", signedAt, imagePng: demoSignaturePng(i + 1) },
        },
      });
    }
    signed = await signPdfBytes(current, provider(organization), {
      slot: slots[2],
      reason: "Ký số tổ chức",
      signerName: "Công ty Cổ phần OmniFlow",
      signedAt,
      appearance: { kind: "ORGANIZATION", organizationName: "Công ty Cổ phần OmniFlow", signedAt, sealPng: demoSealPng() },
    });
  });

  it("verifies two personal signatures and the organization signature", async () => {
    const result = await verifySignedPdf(signed, rootDer, lookup);
    assert.deepEqual(result.problems, []);
    assert.equal(result.valid, true);
    assert.deepEqual(
      result.signatures.map((s) => [s.fieldName, s.signerName, s.integrityValid, s.chainValid, s.coversWholeFile]),
      [
        ["Sig_NguoiTrinh", "Phạm Đức Anh", true, true, false],
        ["Sig_NguoiDuyet", "Trần Minh Quân", true, true, false],
        ["Sig_ToChuc", "Công ty Cổ phần OmniFlow", true, true, true],
      ],
    );
  });

  it("flags a single changed byte", async () => {
    const tampered = new Uint8Array(signed);
    const at = Buffer.from(tampered).indexOf("Tinos");
    tampered[at] ^= 1;
    const result = await verifySignedPdf(tampered, rootDer, lookup);
    assert.equal(result.valid, false);
    assert.ok(result.signatures.some((s) => !s.integrityValid));
  });

  it("flags an unsigned incremental update appended after the last signature", async () => {
    const doc = await PDFDocument.load(signed, { forIncrementalUpdate: true });
    doc.getPage(0).drawText("SUA SO TIEN", { x: 100, y: 300, size: 20 });
    const appended = await doc.save({ useObjectStreams: false });
    const result = await verifySignedPdf(appended, rootDer, lookup);
    assert.equal(result.valid, false);
    assert.ok(result.problems.includes("Tài liệu đã bị sửa đổi sau lần ký cuối"));
  });

  it("flags a certificate revoked before signing but keeps signatures made before revocation", async () => {
    const serial = people[1].certificate.serialNumber;
    revocations.set(serial, new Date(Date.now() - 3_600_000));
    const revoked = await verifySignedPdf(signed, rootDer, lookup);
    assert.equal(revoked.valid, false);
    assert.equal(revoked.signatures[1].revoked, true);
    revocations.set(serial, new Date(Date.now() + 3_600_000));
    const later = await verifySignedPdf(signed, rootDer, lookup);
    assert.equal(later.valid, true);
    revocations.set(serial, null);
  });

  it("rejects signatures that do not chain to the trusted root", async () => {
    const rogue = createRootCa("Rogue CA", "Rogue");
    const result = await verifySignedPdf(signed, pemToDer(rogue.certificatePem), lookup);
    assert.equal(result.valid, false);
    assert.ok(result.signatures.every((s) => s.integrityValid && !s.chainValid));
  });

  it("refuses a duplicate field name", async () => {
    const { slots } = await renderSamplePdf();
    await assert.rejects(
      signPdfBytes(signed, provider(people[0]), {
        slot: slots[0],
        reason: "x",
        signerName: "x",
        signedAt: new Date(),
        appearance: { kind: "ORGANIZATION", organizationName: "x", signedAt: new Date() },
      }),
      /already exists/,
    );
  });
});
