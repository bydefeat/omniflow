import { readFile } from "node:fs/promises";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";

import fontkit from "@cantoo/fontkit";
import { PDFDocument, rgb } from "@cantoo/pdf-lib";

import type { SignatureSlot } from "./signatures.contract";

function chunk(type: string, data: Buffer) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, crc]);
}

function encodePng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number]) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

export function demoSignaturePng(variant = 1) {
  const width = 360;
  const height = 140;
  const curve = (x: number) =>
    height / 2 + Math.sin(x / (18 + variant * 4)) * 30 * Math.cos(x / (70 + variant * 9)) + (x - width / 2) * 0.08 * variant;
  return encodePng(width, height, (x, y) => {
    const distance = Math.abs(y - curve(x));
    const alpha = x > 20 && x < width - 20 ? Math.max(0, Math.min(1, 2.6 - distance)) : 0;
    return [16, 40, 140, Math.round(alpha * 255)];
  });
}

export function demoSealPng() {
  const size = 300;
  const c = size / 2;
  return encodePng(size, size, (x, y) => {
    const r = Math.hypot(x - c, y - c);
    const ring = (r > 138 && r < 147) || (r > 96 && r < 101);
    return [200, 16, 32, ring || r < 24 ? 230 : 0];
  });
}

export async function renderSamplePdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const dir = path.join(process.cwd(), "src", "shared", "assets", "fonts");
  const regular = await doc.embedFont(await readFile(path.join(dir, "Tinos-Regular.ttf")), { subset: true });
  const bold = await doc.embedFont(await readFile(path.join(dir, "Tinos-Bold.ttf")), { subset: true });
  const page = doc.addPage([595.28, 841.89]);
  const center = (text: string, y: number, size: number, font = bold) =>
    page.drawText(text, { x: (595.28 - font.widthOfTextAtSize(text, size)) / 2, y, size, font });

  center("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", 780, 12);
  center("Độc lập - Tự do - Hạnh phúc", 764, 13);
  center("PHIẾU TRÌNH KÝ (MẪU KIỂM THỬ KÝ SỐ)", 700, 14);
  const body = [
    "Văn bản mẫu dùng để kiểm thử chữ ký số PAdES của OmniFlow.",
    "Hai ô chữ ký cá nhân và một ô chữ ký số tổ chức đã được chừa sẵn bên dưới.",
    "Mọi thay đổi nội dung sau khi ký sẽ làm chữ ký mất hiệu lực.",
  ];
  body.forEach((line, i) => page.drawText(line, { x: 85, y: 650 - i * 20, size: 13, font: regular }));

  const slots: SignatureSlot[] = [
    { name: "Sig_NguoiTrinh", page: 0, rect: [70, 380, 200, 110] },
    { name: "Sig_NguoiDuyet", page: 0, rect: [330, 380, 200, 110] },
    { name: "Sig_ToChuc", page: 0, rect: [300, 388, 95, 95] },
  ];
  page.drawText("NGƯỜI TRÌNH", { x: 125, y: 505, size: 12, font: bold });
  page.drawText("GIÁM ĐỐC", { x: 400, y: 505, size: 12, font: bold });
  page.drawRectangle({ x: 70, y: 380, width: 200, height: 110, borderColor: rgb(0.85, 0.85, 0.85), borderWidth: 0.5 });
  page.drawRectangle({ x: 330, y: 380, width: 200, height: 110, borderColor: rgb(0.85, 0.85, 0.85), borderWidth: 0.5 });
  return { pdf: await doc.save({ useObjectStreams: false }), slots };
}
