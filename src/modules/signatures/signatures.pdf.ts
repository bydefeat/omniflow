import { createHash, webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import fontkit from "@cantoo/fontkit";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  type PDFFont,
  PDFHexString,
  PDFInvalidObject,
  PDFName,
  PDFNumber,
  PDFString,
} from "@cantoo/pdf-lib";
import { SignPdf } from "@signpdf/signpdf";
import { Signer } from "@signpdf/utils";
import * as asn1js from "asn1js";
import * as pkijs from "pkijs";

import { formatDateTime } from "@/shared/libs/format.lib";

import type { SignAppearance, SignatureSlot, SignMode, VerifiedSignature, VerifyResult } from "./signatures.contract";
import type { SigningProvider } from "./signatures.provider";

pkijs.setEngine("node", new pkijs.CryptoEngine({ name: "node", crypto: webcrypto as unknown as Crypto }));

const SIGNATURE_BYTES = 16384;
const OID = {
  data: "1.2.840.113549.1.7.1",
  contentType: "1.2.840.113549.1.9.3",
  messageDigest: "1.2.840.113549.1.9.4",
  signingCertificateV2: "1.2.840.113549.1.9.16.2.47",
  sha256: "2.16.840.1.101.3.4.2.1",
  sha256WithRsa: "1.2.840.113549.1.1.11",
  commonName: "2.5.4.3",
  organization: "2.5.4.10",
};
const TEXT_COLOR = "0.08 0.2 0.55 rg";

export const MODE_PREFIX: Record<SignMode, string> = { DIRECT: "", KT: "KT. ", TL: "TL. ", TUQ: "TUQ. " };

export type PdfAppearance =
  | { kind: "PERSON"; appearance: SignAppearance; note?: string }
  | { kind: "ORGANIZATION"; organizationName: string; signedAt: Date; sealPng?: Uint8Array };

export type PdfSignOptions = {
  slot: SignatureSlot;
  reason: string;
  signerName: string;
  signedAt: Date;
  appearance: PdfAppearance;
};

export type RevocationLookup = (serialNumber: string) => Promise<{ revokedAt: Date | null } | undefined>;

const sha256 = (data: Uint8Array) => new Uint8Array(createHash("sha256").update(data).digest());

let fontFiles: Promise<[Buffer, Buffer]> | undefined;
function loadFontFiles() {
  const dir = path.join(process.cwd(), "src", "shared", "assets", "fonts");
  fontFiles ??= Promise.all([readFile(path.join(dir, "Tinos-Regular.ttf")), readFile(path.join(dir, "Tinos-Bold.ttf"))]);
  return fontFiles;
}

function pdfText(value: string) {
  return /^[\x20-\x7e]*$/.test(value) ? PDFString.of(value) : PDFHexString.fromText(value);
}

export function vietnamIsoTime(date: Date) {
  return `${new Date(date.getTime() + 7 * 3_600_000).toISOString().slice(0, 19)}+07:00`;
}

function sha256AlgorithmId() {
  return new pkijs.AlgorithmIdentifier({ algorithmId: OID.sha256, algorithmParams: new asn1js.Null() });
}

export async function buildCadesSignature(provider: SigningProvider, content: Uint8Array) {
  const chainDer = await provider.certificateChain();
  const certificates = chainDer.map((der) => pkijs.Certificate.fromBER(new Uint8Array(der)));
  const signerCert = certificates[0];
  const essCertIdV2 = new asn1js.Sequence({
    value: [new asn1js.Sequence({ value: [new asn1js.Sequence({ value: [new asn1js.OctetString({ valueHex: sha256(chainDer[0]) })] })] })],
  });
  const signedAttrs = new pkijs.SignedAndUnsignedAttributes({
    type: 0,
    attributes: [
      new pkijs.Attribute({ type: OID.contentType, values: [new asn1js.ObjectIdentifier({ value: OID.data })] }),
      new pkijs.Attribute({ type: OID.messageDigest, values: [new asn1js.OctetString({ valueHex: sha256(content) })] }),
      new pkijs.Attribute({ type: OID.signingCertificateV2, values: [essCertIdV2] }),
    ],
  });
  const toSign = new Uint8Array(signedAttrs.toSchema().toBER());
  toSign[0] = 0x31;
  const signature = await provider.signDigest(sha256(toSign));
  const signerInfo = new pkijs.SignerInfo({
    version: 1,
    sid: new pkijs.IssuerAndSerialNumber({ issuer: signerCert.issuer, serialNumber: signerCert.serialNumber }),
    digestAlgorithm: sha256AlgorithmId(),
    signedAttrs,
    signatureAlgorithm: new pkijs.AlgorithmIdentifier({ algorithmId: OID.sha256WithRsa, algorithmParams: new asn1js.Null() }),
    signature: new asn1js.OctetString({ valueHex: signature }),
  });
  const signedData = new pkijs.SignedData({
    version: 1,
    digestAlgorithms: [sha256AlgorithmId()],
    encapContentInfo: new pkijs.EncapsulatedContentInfo({ eContentType: OID.data }),
    signerInfos: [signerInfo],
    certificates,
  });
  const contentInfo = new pkijs.ContentInfo({ contentType: pkijs.ContentInfo.SIGNED_DATA, content: signedData.toSchema(true) });
  return Buffer.from(contentInfo.toSchema().toBER(false));
}

class CadesSigner extends Signer {
  constructor(private readonly provider: SigningProvider) {
    super();
  }

  async sign(content: Buffer) {
    return buildCadesSignature(this.provider, content);
  }
}

function fitSize(font: PDFFont, text: string, size: number, maxWidth: number) {
  const width = font.widthOfTextAtSize(text, size);
  return width > maxWidth ? Math.max(4, (size * maxWidth) / width) : size;
}

function textOps(font: string, pdfFont: PDFFont, text: string, size: number, x: number, y: number, width: number) {
  const fitted = fitSize(pdfFont, text, size, width);
  const left = x + Math.max(0, (width - pdfFont.widthOfTextAtSize(text, fitted)) / 2);
  return `BT ${TEXT_COLOR} /${font} ${fitted.toFixed(2)} Tf ${left.toFixed(2)} ${y.toFixed(2)} Td ${pdfFont.encodeText(text).toString()} Tj ET\n`;
}

function imageOps(name: string, imageWidth: number, imageHeight: number, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / imageWidth, h / imageHeight);
  const dw = imageWidth * scale;
  const dh = imageHeight * scale;
  return `q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${(x + (w - dw) / 2).toFixed(2)} ${(y + (h - dh) / 2).toFixed(2)} cm /${name} Do Q\n`;
}

async function buildAppearance(doc: PDFDocument, width: number, height: number, spec: PdfAppearance) {
  doc.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await loadFontFiles();
  const regular = await doc.embedFont(regularBytes, { subset: true });
  const bold = await doc.embedFont(boldBytes, { subset: true });
  const fonts = { F1: regular, F2: bold };
  const xObjects: Record<string, ReturnType<PDFDocument["context"]["register"]>> = {};
  let ops = "";
  const pad = 2;

  if (spec.kind === "PERSON") {
    const a = spec.appearance;
    const size = Math.min(9, Math.max(5, height / 10));
    const gap = size * 1.3;
    const lines: [keyof typeof fonts, string][] = [
      ["F2", `${MODE_PREFIX[a.mode]}${a.title}`.trim()],
      ["F1", `Ký bởi: ${a.signerName}`],
      ...(spec.note ? [["F1", spec.note] as [keyof typeof fonts, string]] : []),
      ["F1", `Ngày ký: ${formatDateTime(a.signedAt)}`],
    ];
    const textHeight = lines.length * gap + pad;
    if (a.imagePng?.length) {
      const image = await doc.embedPng(a.imagePng);
      xObjects.Im1 = image.ref;
      ops += imageOps("Im1", image.width, image.height, pad, textHeight, width - 2 * pad, height - textHeight - pad);
    }
    lines.forEach(([font, text], i) => {
      ops += textOps(font, fonts[font], text, size, pad, textHeight - (i + 1) * gap + size * 0.3, width - 2 * pad);
    });
  } else if (spec.sealPng?.length) {
    const seal = await doc.embedPng(spec.sealPng);
    xObjects.Im1 = seal.ref;
    ops += imageOps("Im1", seal.width, seal.height, 0, 0, width, height);
  } else {
    const size = Math.min(8, Math.max(5, height / 8));
    const gap = size * 1.35;
    const lines: [keyof typeof fonts, string][] = [
      ["F2", spec.organizationName],
      ["F1", "Thời gian ký:"],
      ["F1", vietnamIsoTime(spec.signedAt)],
    ];
    const top = height / 2 + (lines.length * gap) / 2;
    lines.forEach(([font, text], i) => {
      ops += textOps(font, fonts[font], text, size, pad, top - (i + 1) * gap + size * 0.3, width - 2 * pad);
    });
  }

  return doc.context.register(
    doc.context.stream(ops, {
      Type: "XObject",
      Subtype: "Form",
      BBox: [0, 0, width, height],
      Resources: { Font: { F1: regular.ref, F2: bold.ref }, XObject: xObjects },
    }),
  );
}

function tooltip({ appearance, signerName, signedAt, reason }: PdfSignOptions) {
  const who = appearance.kind === "PERSON" ? `${signerName} (${appearance.appearance.title})` : appearance.organizationName;
  return `Ký số bởi ${who} lúc ${vietnamIsoTime(signedAt)}. Lý do: ${reason}`;
}

function fieldName(field: PDFDict) {
  return field.lookupMaybe(PDFName.of("T"), PDFString, PDFHexString)?.decodeText();
}

async function addSignaturePlaceholder(pdf: Uint8Array, options: PdfSignOptions) {
  const doc = await PDFDocument.load(pdf, { forIncrementalUpdate: true, updateMetadata: false });
  const { slot } = options;
  if (!Number.isInteger(slot.page) || slot.page < 0 || slot.page >= doc.getPageCount()) {
    throw new Error(`Signature slot page ${slot.page} is out of range`);
  }
  const [x, y, width, height] = slot.rect;
  if (!(width > 0 && height > 0)) throw new Error("Signature slot must have a positive size");
  const page = doc.getPage(slot.page);
  const acroForm = doc.catalog.getOrCreateAcroForm();
  let fields = acroForm.dict.lookupMaybe(PDFName.of("Fields"), PDFArray);
  if (fields?.asArray().some((_, i) => fieldName(fields!.lookup(i, PDFDict)) === slot.name)) {
    throw new Error(`Signature field ${slot.name} already exists`);
  }

  const appearance = await buildAppearance(doc, width, height, options.appearance);
  const byteRange = PDFArray.withContext(doc.context);
  byteRange.push(PDFNumber.of(0));
  for (let i = 0; i < 3; i++) byteRange.push(PDFName.of("**********"));
  const signatureDict = doc.context.obj({
    Type: "Sig",
    Filter: "Adobe.PPKLite",
    SubFilter: "ETSI.CAdES.detached",
    ByteRange: byteRange,
    Contents: PDFHexString.of("0".repeat(SIGNATURE_BYTES * 2)),
    Reason: pdfText(options.reason),
    Name: pdfText(options.signerName),
    M: PDFString.fromDate(options.signedAt),
    Prop_Build: { App: { Name: "OmniFlow" } },
  });
  const raw = new Uint8Array(signatureDict.sizeInBytes());
  signatureDict.copyBytesInto(raw, 0);
  const signatureRef = doc.context.register(PDFInvalidObject.of(raw));

  const widget = doc.context.register(
    doc.context.obj({
      Type: "Annot",
      Subtype: "Widget",
      FT: "Sig",
      Rect: [x, y, x + width, y + height],
      V: signatureRef,
      T: pdfText(slot.name),
      TU: pdfText(tooltip(options)),
      F: 132,
      P: page.ref,
      AP: { N: appearance },
    }),
  );
  let annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  if (!annots) {
    annots = doc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  annots.push(widget);
  acroForm.dict.set(PDFName.of("SigFlags"), PDFNumber.of(3));
  if (!fields) {
    fields = doc.context.obj([]);
    acroForm.dict.set(PDFName.of("Fields"), fields);
  }
  fields.push(widget);
  return doc.save({ useObjectStreams: false });
}

export async function signPdfBytes(pdf: Uint8Array, provider: SigningProvider, options: PdfSignOptions) {
  const withPlaceholder = await addSignaturePlaceholder(pdf, options);
  const signed = await new SignPdf().sign(Buffer.from(withPlaceholder), new CadesSigner(provider));
  return new Uint8Array(signed);
}

function attribute(cert: pkijs.Certificate, oid: string) {
  const value = cert.subject.typesAndValues.find((t) => t.type === oid)?.value.valueBlock as { value?: string } | undefined;
  return value?.value ?? null;
}

async function verifyCms(cms: pkijs.SignedData, data: Uint8Array, options: { trusted?: pkijs.Certificate; checkDate: Date }) {
  try {
    const result = await cms.verify({
      signer: 0,
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
      extendedMode: true,
      checkChain: Boolean(options.trusted),
      trustedCerts: options.trusted ? [options.trusted] : [],
      checkDate: options.checkDate,
    });
    return result.signatureVerified === true;
  } catch {
    return false;
  }
}

type SignatureField = { name: string; byteRange: number[]; signedAt: Date | null };

async function readSignatureFields(pdf: Uint8Array): Promise<SignatureField[]> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false, ignoreEncryption: true });
  const fields = doc.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict)?.lookupMaybe(PDFName.of("Fields"), PDFArray);
  const out: SignatureField[] = [];
  for (let i = 0; i < (fields?.size() ?? 0); i++) {
    const field = fields!.lookup(i, PDFDict);
    if (field.get(PDFName.of("FT")) !== PDFName.of("Sig")) continue;
    const value = field.lookupMaybe(PDFName.of("V"), PDFDict);
    const range = value?.lookupMaybe(PDFName.of("ByteRange"), PDFArray);
    if (!value || !range) continue;
    out.push({
      name: fieldName(field) ?? `Signature${i + 1}`,
      byteRange: range.asArray().map((_, j) => range.lookup(j, PDFNumber).asNumber()),
      signedAt: value.lookupMaybe(PDFName.of("M"), PDFString, PDFHexString)?.decodeDate() ?? null,
    });
  }
  return out;
}

export async function verifySignedPdf(pdf: Uint8Array, rootCaDer: Uint8Array, lookup: RevocationLookup): Promise<VerifyResult> {
  const problems: string[] = [];
  let fields: SignatureField[];
  try {
    fields = await readSignatureFields(pdf);
  } catch {
    return { valid: false, signatures: [], problems: ["Không đọc được tệp PDF"] };
  }
  if (!fields.length) return { valid: false, signatures: [], problems: ["Tệp không có chữ ký số"] };

  const trusted = pkijs.Certificate.fromBER(new Uint8Array(rootCaDer));
  const text = Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength).toString("latin1");
  const embeddedCount = [...text.matchAll(/\/ByteRange\s*\[\s*\d+\s+\d+\s+\d+\s+\d+\s*\]/g)].length;
  if (embeddedCount !== fields.length) problems.push("Số chữ ký trong tệp không khớp với danh sách trường chữ ký");

  const signatures: VerifiedSignature[] = [];
  for (const field of fields.sort((a, b) => a.byteRange[2] + a.byteRange[3] - (b.byteRange[2] + b.byteRange[3]))) {
    const [a, b, c, d] = field.byteRange;
    const result: VerifiedSignature = {
      fieldName: field.name,
      signerName: "",
      organization: null,
      signedAt: field.signedAt,
      certificateSerial: "",
      integrityValid: false,
      chainValid: false,
      revoked: false,
      coversWholeFile: c + d === pdf.length,
      revisionSha256: c + d <= pdf.length ? createHash("sha256").update(pdf.subarray(0, c + d)).digest("hex") : "",
    };
    signatures.push(result);
    const wellFormed =
      field.byteRange.length === 4 && a === 0 && b > 0 && c > b + 1 && c + d <= pdf.length && pdf[b] === 0x3c && pdf[c - 1] === 0x3e;
    const hex = wellFormed ? text.slice(b + 1, c - 1) : "";
    if (!wellFormed || !/^([0-9a-fA-F]{2})+$/.test(hex)) {
      problems.push(`${field.name}: vùng chữ ký không hợp lệ`);
      continue;
    }
    let cms: pkijs.SignedData;
    try {
      const asn = asn1js.fromBER(Buffer.from(hex, "hex"));
      cms = new pkijs.SignedData({ schema: new pkijs.ContentInfo({ schema: asn.result }).content });
    } catch {
      problems.push(`${field.name}: không đọc được dữ liệu chữ ký`);
      continue;
    }
    const sid = cms.signerInfos[0]?.sid;
    const signerCert = cms.certificates?.find(
      (cert): cert is pkijs.Certificate =>
        cert instanceof pkijs.Certificate &&
        sid instanceof pkijs.IssuerAndSerialNumber &&
        cert.serialNumber.isEqual(sid.serialNumber) &&
        cert.issuer.isEqual(sid.issuer),
    );
    if (signerCert) {
      result.signerName = attribute(signerCert, OID.commonName) ?? "";
      result.organization = attribute(signerCert, OID.organization);
      result.certificateSerial = Buffer.from(signerCert.serialNumber.valueBlock.valueHexView).toString("hex");
    }
    const signed = Buffer.concat([pdf.subarray(a, a + b), pdf.subarray(c, c + d)]);
    result.integrityValid = await verifyCms(cms, signed, { checkDate: field.signedAt ?? new Date() });
    result.chainValid = result.integrityValid && (await verifyCms(cms, signed, { trusted, checkDate: field.signedAt ?? new Date() }));
    if (!result.integrityValid) problems.push(`${field.name}: nội dung đã bị thay đổi sau khi ký`);
    else if (!result.chainValid) problems.push(`${field.name}: chứng thư không do Root CA của hệ thống cấp hoặc đã hết hạn`);
    if (result.chainValid) {
      const record = await lookup(result.certificateSerial);
      if (!record) problems.push(`${field.name}: chứng thư không có trong hệ thống`);
      else if (record.revokedAt && (!field.signedAt || record.revokedAt <= field.signedAt)) {
        result.revoked = true;
        problems.push(`${field.name}: chứng thư đã bị thu hồi trước thời điểm ký`);
      }
    }
  }
  if (!signatures.at(-1)?.coversWholeFile) problems.push("Tài liệu đã bị sửa đổi sau lần ký cuối");
  return { valid: problems.length === 0, signatures, problems };
}
