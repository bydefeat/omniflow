import { readFile } from "node:fs/promises";
import path from "node:path";

import fontkit from "@cantoo/fontkit";
import { PDFDocument, type PDFFont } from "@cantoo/pdf-lib";

import { formatDateTime } from "@/shared/libs/format.lib";

export type AuditReportInput = {
  envelopeId: string;
  title: string;
  createdBy: string;
  completedAt: Date;
  finalSha256: string;
  versions: { version: number; sha256: string; sourceFileName: string | null; sourceSha256: string | null; createdAt: Date }[];
  signatures: {
    signerName: string;
    title: string;
    kind: string;
    mode: string;
    certificateSerial: string;
    authorizationNumber: string | null;
    onBehalfOf: string | null;
    sha256Before: string;
    sha256After: string;
    ipAddress: string | null;
    userAgent: string | null;
    consent: string | null;
    signedAt: Date;
  }[];
  events: { at: Date; actor: string; action: string; note: string | null }[];
};

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 50;

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/(\s+)/)) {
      const next = line + word;
      if (line && font.widthOfTextAtSize(next, size) > width) {
        lines.push(line.trimEnd());
        line = word.trimStart();
        while (font.widthOfTextAtSize(line, size) > width) {
          let cut = line.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut--;
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      } else line = next;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export async function renderAuditReport(input: AuditReportInput) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Chứng nhận hoàn tất trình ký - ${input.title}`);
  const dir = path.join(process.cwd(), "src", "shared", "assets", "fonts");
  const regular = await doc.embedFont(await readFile(path.join(dir, "Tinos-Regular.ttf")), { subset: true });
  const bold = await doc.embedFont(await readFile(path.join(dir, "Tinos-Bold.ttf")), { subset: true });
  const width = A4[0] - 2 * MARGIN;
  let page = doc.addPage(A4);
  let y = A4[1] - MARGIN;

  const write = (text: string, options: { size?: number; font?: PDFFont; indent?: number; gap?: number } = {}) => {
    const size = options.size ?? 10;
    const font = options.font ?? regular;
    for (const line of wrap(text, font, size, width - (options.indent ?? 0))) {
      if (y < MARGIN + size) {
        page = doc.addPage(A4);
        y = A4[1] - MARGIN;
      }
      page.drawText(line, { x: MARGIN + (options.indent ?? 0), y, size, font });
      y -= size * 1.4;
    }
    y -= options.gap ?? 0;
  };

  write("CHỨNG NHẬN HOÀN TẤT TRÌNH KÝ", { size: 15, font: bold, gap: 6 });
  write(`Tài liệu: ${input.title}`, { font: bold });
  write(`Mã hồ sơ trình ký: ${input.envelopeId}`);
  write(`Người trình: ${input.createdBy}`);
  write(`Hoàn tất lúc: ${formatDateTime(input.completedAt)} (giờ Việt Nam)`);
  write(`SHA-256 bản PDF cuối cùng đã ký: ${input.finalSha256}`, { gap: 6 });
  write(
    "Tài liệu này là phụ lục đi kèm, không thay đổi tệp PDF đã ký. Đối chiếu SHA-256 của tệp PDF với giá trị trên để biết tệp không bị thay đổi sau lần ký cuối.",
    { size: 9, gap: 8 },
  );

  write("1. Các phiên bản", { size: 12, font: bold, gap: 2 });
  for (const v of input.versions) {
    write(
      `Phiên bản ${v.version} - ${formatDateTime(v.createdAt)} - SHA-256 ${v.sha256}${
        v.sourceFileName ? `\nTệp gốc: ${v.sourceFileName} (SHA-256 ${v.sourceSha256})` : ""
      }`,
      { size: 9, indent: 10, gap: 2 },
    );
  }

  write("2. Chữ ký số và trách nhiệm người ký", { size: 12, font: bold, gap: 2 });
  for (const [i, s] of input.signatures.entries()) {
    write(`${i + 1}. ${s.signerName} - ${s.title} (${s.kind === "ORGANIZATION" ? "ký số tổ chức" : s.mode})`, {
      size: 10,
      font: bold,
      indent: 10,
    });
    write(
      [
        `Thời gian ký: ${formatDateTime(s.signedAt)}; serial chứng thư: ${s.certificateSerial}`,
        s.onBehalfOf ? `Ký thay/ủy quyền cho: ${s.onBehalfOf}${s.authorizationNumber ? `, văn bản ủy quyền số ${s.authorizationNumber}` : ""}` : "",
        `SHA-256 trước khi ký: ${s.sha256Before}`,
        `SHA-256 sau khi ký: ${s.sha256After}`,
        `Địa chỉ IP: ${s.ipAddress ?? "không ghi nhận"}; trình duyệt: ${s.userAgent ?? "không ghi nhận"}`,
        s.consent ? `Cam kết: "${s.consent}"` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      { size: 9, indent: 20, gap: 4 },
    );
  }

  write("3. Nhật ký xử lý", { size: 12, font: bold, gap: 2 });
  for (const e of input.events) {
    write(`${formatDateTime(e.at)} - ${e.actor}: ${e.action}${e.note ? ` (${e.note})` : ""}`, { size: 9, indent: 10 });
  }
  return doc.save({ useObjectStreams: false });
}
