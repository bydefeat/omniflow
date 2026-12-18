import { readFile } from "node:fs/promises";
import path from "node:path";

import fontkit from "@cantoo/fontkit";
import {
  PDFDocument,
  type PDFFont,
  PDFHexString,
  type PDFPage,
  type RGB,
  rgb,
  TextAlignment,
} from "@cantoo/pdf-lib";
import QRCode from "qrcode";

export const MM = 72 / 25.4;
export const mm = (value: number) => value * MM;

export const A4_PORTRAIT: [number, number] = [mm(210), mm(297)];
export const A4_LANDSCAPE: [number, number] = [mm(297), mm(210)];

export type Margins = { top: number; bottom: number; left: number; right: number };
export const ND30_MARGINS: Margins = { top: mm(20), bottom: mm(20), left: mm(30), right: mm(15) };
export const LANDSCAPE_MARGINS: Margins = { top: mm(15), bottom: mm(18), left: mm(15), right: mm(15) };

export type PdfSlot = { name: string; page: number; rect: [x: number, y: number, width: number, height: number] };

const FONT_FILES = {
  regular: "Tinos-Regular.ttf",
  bold: "Tinos-Bold.ttf",
  italic: "Tinos-Italic.ttf",
  boldItalic: "Tinos-BoldItalic.ttf",
} as const;

export type FontStyle = keyof typeof FONT_FILES;
export type PdfFonts = Record<FontStyle, PDFFont>;
export type Measure = { widthOfTextAtSize(text: string, size: number): number };

const FONT_STYLES = Object.keys(FONT_FILES) as FontStyle[];
const FONT_DIR = path.join(process.cwd(), "src", "shared", "assets", "fonts");
let fontBytes: Promise<Uint8Array[]> | undefined;

export async function embedFonts(doc: PDFDocument): Promise<PdfFonts> {
  doc.registerFontkit(fontkit);
  fontBytes ??= Promise.all(FONT_STYLES.map((style) => readFile(path.join(FONT_DIR, FONT_FILES[style]))));
  const bytes = await fontBytes;
  const fonts = await Promise.all(bytes.map((data) => doc.embedFont(data, { subset: true })));
  return Object.fromEntries(FONT_STYLES.map((style, i) => [style, fonts[i]])) as PdfFonts;
}

function splitLongWord(word: string, font: Measure, size: number, width: number) {
  if (font.widthOfTextAtSize(word, size) <= width) return [word];
  const parts: string[] = [];
  let current = "";
  for (const char of word) {
    if (current && font.widthOfTextAtSize(current + char, size) > width) {
      parts.push(current);
      current = char;
    } else current += char;
  }
  if (current) parts.push(current);
  return parts;
}

export function wrapWords(text: string, font: Measure, size: number, width: number, firstLineWidth = width) {
  const lines: string[][] = [];
  let line: string[] = [];
  const limit = () => (lines.length === 0 ? firstLineWidth : width);
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    for (const word of splitLongWord(raw, font, size, width)) {
      if (line.length && font.widthOfTextAtSize([...line, word].join(" "), size) > limit()) {
        lines.push(line);
        line = [word];
      } else line.push(word);
    }
  }
  if (line.length || lines.length === 0) lines.push(line);
  return lines;
}

export function wrapText(text: string, font: Measure, size: number, width: number) {
  return text.split("\n").flatMap((part) => wrapWords(part, font, size, width).map((words) => words.join(" ")));
}

export function justifiedGap(words: string[], font: Measure, size: number, width: number, last: boolean) {
  const space = font.widthOfTextAtSize(" ", size);
  if (last || words.length < 2) return space;
  const used = words.reduce((sum, w) => sum + font.widthOfTextAtSize(w, size), 0);
  return Math.max(space, (width - used) / (words.length - 1));
}

export type Segment = { text: string; style?: FontStyle };
export type Align = "left" | "center" | "right" | "justify";

export type ParagraphOptions = {
  style?: FontStyle;
  size?: number;
  indent?: number;
  align?: Align;
  leading?: number;
  spaceAfter?: number;
  x?: number;
  width?: number;
  color?: RGB;
};

export type TableColumn = { title: string; width: number; align?: "left" | "center" | "right" };

export type TableOptions = {
  size?: number;
  headerSize?: number;
  padding?: number;
  rowStyles?: (FontStyle | undefined)[];
};

const BLACK = rgb(0, 0, 0);
const GREY = rgb(0.35, 0.35, 0.35);

type WriterOptions = {
  title: string;
  size?: [number, number];
  margins?: Margins;
  numberPages?: boolean;
  firstPageReserve?: number;
};

export class PdfWriter {
  readonly pages: PDFPage[] = [];
  page!: PDFPage;
  y = 0;

  private constructor(
    readonly doc: PDFDocument,
    readonly fonts: PdfFonts,
    readonly pageSize: [number, number],
    readonly margins: Margins,
    private readonly numberPages: boolean,
    private readonly firstPageReserve: number,
  ) {
    this.addPage();
  }

  static async create(options: WriterOptions) {
    const doc = await PDFDocument.create();
    doc.setTitle(options.title, { showInWindowTitleBar: true });
    doc.setLanguage("vi-VN");
    doc.setProducer("OmniFlow");
    doc.setCreator("OmniFlow");
    const fonts = await embedFonts(doc);
    return new PdfWriter(
      doc,
      fonts,
      options.size ?? A4_PORTRAIT,
      options.margins ?? ND30_MARGINS,
      options.numberPages ?? true,
      options.firstPageReserve ?? 0,
    );
  }

  get left() {
    return this.margins.left;
  }

  get right() {
    return this.pageSize[0] - this.margins.right;
  }

  get width() {
    return this.right - this.left;
  }

  get top() {
    return this.pageSize[1] - this.margins.top;
  }

  get bottom() {
    return this.margins.bottom + (this.pages.length === 1 ? this.firstPageReserve : 0);
  }

  get pageIndex() {
    return this.pages.length - 1;
  }

  addPage() {
    this.page = this.doc.addPage(this.pageSize);
    this.pages.push(this.page);
    this.y = this.top;
  }

  ensureSpace(height: number) {
    if (this.y - height < this.bottom) this.addPage();
  }

  textWidth(text: string, style: FontStyle = "regular", size = 14) {
    return this.fonts[style].widthOfTextAtSize(text, size);
  }

  drawText(text: string, x: number, y: number, style: FontStyle = "regular", size = 14, color = BLACK) {
    if (text) this.page.drawText(text, { x, y, size, font: this.fonts[style], color });
  }

  centerText(text: string, cx: number, y: number, style: FontStyle = "regular", size = 14) {
    const w = this.textWidth(text, style, size);
    this.drawText(text, cx - w / 2, y, style, size);
    return w;
  }

  centerWrapped(text: string, cx: number, width: number, style: FontStyle, size: number, leading = size * 1.2) {
    const lines = wrapText(text, this.fonts[style], size, width);
    let widest = 0;
    for (const line of lines) {
      this.ensureSpace(leading);
      widest = Math.max(widest, this.centerText(line, cx, this.y - size, style, size));
      this.y -= leading;
    }
    return widest;
  }

  line(x1: number, y1: number, x2: number, y2: number, thickness = 0.6, color = BLACK) {
    this.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  }

  paragraph(content: string | Segment[], options: ParagraphOptions = {}) {
    const size = options.size ?? 14;
    const leading = options.leading ?? size * 1.25;
    const x0 = options.x ?? this.left;
    const width = options.width ?? this.right - x0;
    const indent = options.indent ?? 0;
    const align = options.align ?? "left";
    const baseStyle = options.style ?? "regular";
    const segments = typeof content === "string" ? [{ text: content }] : content;
    const words = segments.flatMap((s) =>
      s.text
        .split(/\s+/)
        .filter(Boolean)
        .map((text) => ({ text, style: s.style ?? baseStyle })),
    );
    const lines: (typeof words)[] = [];
    let current: typeof words = [];
    const widthOf = (list: typeof words) =>
      list.reduce(
        (sum, w, i) =>
          sum + this.fonts[w.style].widthOfTextAtSize(w.text, size) + (i > 0 ? this.fonts[w.style].widthOfTextAtSize(" ", size) : 0),
        0,
      );
    for (const word of words) {
      for (const piece of splitLongWord(word.text, this.fonts[word.style], size, width - indent)) {
        const next = [...current, { text: piece, style: word.style }];
        const limit = lines.length === 0 ? width - indent : width;
        if (current.length && widthOf(next) > limit) {
          lines.push(current);
          current = [{ text: piece, style: word.style }];
        } else current = next;
      }
    }
    if (current.length) lines.push(current);

    lines.forEach((lineWords, index) => {
      this.ensureSpace(leading);
      const baseline = this.y - size;
      const lineX = x0 + (index === 0 ? indent : 0);
      const avail = width - (index === 0 ? indent : 0);
      const used = lineWords.reduce((sum, w) => sum + this.fonts[w.style].widthOfTextAtSize(w.text, size), 0);
      const space = this.fonts[baseStyle].widthOfTextAtSize(" ", size);
      const last = index === lines.length - 1;
      const natural = used + space * (lineWords.length - 1);
      let gap = space;
      let x = lineX;
      if (align === "justify" && !last && lineWords.length > 1) gap = (avail - used) / (lineWords.length - 1);
      if (align === "center") x = lineX + (avail - natural) / 2;
      if (align === "right") x = lineX + avail - natural;
      for (const w of lineWords) {
        this.drawText(w.text, x, baseline, w.style, size, options.color ?? BLACK);
        x += this.fonts[w.style].widthOfTextAtSize(w.text, size) + gap;
      }
      this.y -= leading;
    });
    this.y -= options.spaceAfter ?? 0;
  }

  table(columns: TableColumn[], rows: string[][], options: TableOptions = {}) {
    const size = options.size ?? 12;
    const headerSize = options.headerSize ?? size;
    const padding = options.padding ?? 3;
    const leading = size * 1.2;
    const totalWidth = columns.reduce((s, c) => s + c.width, 0);
    const xs: number[] = [];
    columns.forEach((c, i) => xs.push((i === 0 ? this.left : xs[i - 1]) + c.width));
    const starts = [this.left, ...xs.slice(0, -1)];

    const layout = (cells: string[], style: FontStyle, sz: number) =>
      cells.map((cell, i) => wrapText(cell ?? "", this.fonts[style], sz, columns[i].width - padding * 2));

    const drawRow = (cells: string[], style: FontStyle, sz: number, header: boolean) => {
      const wrapped = layout(cells, style, sz);
      const lineCount = Math.max(1, ...wrapped.map((l) => l.length));
      const height = lineCount * sz * 1.2 + padding * 2;
      const top = this.y;
      wrapped.forEach((lines, i) => {
        const col = columns[i];
        lines.forEach((text, li) => {
          const baseline = top - padding - sz - li * sz * 1.2 + sz * 0.15;
          const w = this.textWidth(text, style, sz);
          const align = header ? "center" : (col.align ?? "left");
          const x =
            align === "center"
              ? starts[i] + (col.width - w) / 2
              : align === "right"
                ? starts[i] + col.width - padding - w
                : starts[i] + padding;
          this.drawText(text, x, baseline, style, sz);
        });
      });
      const bottom = top - height;
      this.line(this.left, top, this.left + totalWidth, top, 0.5);
      this.line(this.left, bottom, this.left + totalWidth, bottom, 0.5);
      [this.left, ...xs].forEach((x) => this.line(x, top, x, bottom, 0.5));
      this.y = bottom;
    };

    const header = columns.map((c) => c.title);
    const headerHeight = Math.max(...layout(header, "bold", headerSize).map((l) => l.length)) * headerSize * 1.2 + padding * 2;
    this.ensureSpace(headerHeight + leading * 2);
    drawRow(header, "bold", headerSize, true);
    rows.forEach((row, index) => {
      const style = options.rowStyles?.[index] ?? "regular";
      const lineCount = Math.max(1, ...layout(row, style, size).map((l) => l.length));
      const height = lineCount * leading + padding * 2;
      if (this.y - height < this.bottom) {
        this.addPage();
        drawRow(header, "bold", headerSize, true);
      }
      drawRow(row, style, size, false);
    });
  }

  addTextField(input: {
    name: string;
    value: string;
    x: number;
    y: number;
    width: number;
    height: number;
    style: FontStyle;
    size: number;
    align?: "left" | "center";
  }) {
    const field = this.doc.getForm().createTextField(input.name);
    field.setText(input.value);
    field.setAlignment(input.align === "left" ? TextAlignment.Left : TextAlignment.Center);
    field.addToPage(this.page, {
      x: input.x,
      y: input.y,
      width: input.width,
      height: input.height,
      font: this.fonts[input.style],
      borderWidth: 0,
      backgroundColor: undefined,
      borderColor: undefined,
    });
    field.setFontSize(input.size);
    field.enableReadOnly();
    field.updateAppearances(this.fonts[input.style]);
  }

  async save() {
    if (this.numberPages) {
      this.pages.forEach((page, index) => {
        if (index === 0) return;
        const label = String(index + 1);
        const w = this.fonts.regular.widthOfTextAtSize(label, 13);
        page.drawText(label, {
          x: (this.pageSize[0] - w) / 2,
          y: this.pageSize[1] - this.margins.top / 2 - 4,
          size: 13,
          font: this.fonts.regular,
        });
      });
    }
    return this.doc.save({ useObjectStreams: false });
  }
}

export function formatPlaceDate(place: string, date: Date | null, timeZone = "Asia/Ho_Chi_Minh") {
  if (!date) return `${place}, ngày      tháng      năm ${new Date().getFullYear()}`;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "numeric", year: "numeric" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const day = parts.day.padStart(2, "0");
  const month = Number(parts.month) <= 2 ? parts.month.padStart(2, "0") : String(Number(parts.month));
  return `${place}, ngày ${day} tháng ${month} năm ${parts.year}`;
}

export type Nd30HeaderInput = {
  parentOrg?: string | null;
  org: string;
  numberText: string;
  numberField?: string;
  excerpt?: string | null;
  placeDate: string;
  placeDateField?: string;
  urgency?: string | null;
  draftMark?: boolean;
  leftWidth?: number;
};

export function drawNd30Header(w: PdfWriter, input: Nd30HeaderInput) {
  const leftWidth = input.leftWidth ?? mm(72);
  const leftCx = w.left + leftWidth / 2;
  const rightCx = w.left + leftWidth + (w.width - leftWidth) / 2;
  const rightWidth = w.width - leftWidth;
  const top = w.y;

  if (input.draftMark) {
    const label = "DỰ THẢO";
    const lw = w.textWidth(label, "bold", 11);
    const y = w.pageSize[1] - w.margins.top / 2 - 4;
    w.page.drawRectangle({ x: w.left - 2, y: y - 3, width: lw + 8, height: 15, borderColor: rgb(0.8, 0, 0), borderWidth: 0.8 });
    w.drawText(label, w.left + 2, y, "bold", 11, rgb(0.8, 0, 0));
  }

  let ly = top - 12;
  const leftLines: { text: string; style: FontStyle }[] = [
    ...(input.parentOrg ? wrapText(input.parentOrg.toUpperCase(), w.fonts.regular, 12, leftWidth - 6).map((text) => ({ text, style: "regular" as const })) : []),
    ...wrapText(input.org.toUpperCase(), w.fonts.bold, 12, leftWidth - 6).map((text) => ({ text, style: "bold" as const })),
  ];
  let orgWidth = 0;
  for (const line of leftLines) {
    const width = w.centerText(line.text, leftCx, ly, line.style, 12);
    if (line.style === "bold") orgWidth = Math.max(orgWidth, width);
    ly -= 14;
  }
  const orgRuleY = ly + 14 - 6;
  const orgRule = Math.max(orgWidth / 3, Math.min(orgWidth / 2, mm(30)));
  w.line(leftCx - orgRule / 2, orgRuleY, leftCx + orgRule / 2, orgRuleY);

  let ry = top - 12;
  w.centerText("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", rightCx, ry, "bold", 12);
  ry -= 15;
  const mottoWidth = w.centerText("Độc lập - Tự do - Hạnh phúc", rightCx, ry, "bold", 13);
  ry -= 4;
  w.line(rightCx - mottoWidth / 2, ry, rightCx + mottoWidth / 2, ry);

  const numberY = Math.min(orgRuleY, ry) - 22;
  if (input.numberField) {
    w.addTextField({
      name: input.numberField,
      value: input.numberText,
      x: w.left,
      y: numberY - 5,
      width: leftWidth,
      height: 18,
      style: "regular",
      size: 13,
    });
  } else w.centerText(input.numberText, leftCx, numberY, "regular", 13);

  if (input.placeDateField) {
    w.addTextField({
      name: input.placeDateField,
      value: input.placeDate,
      x: w.left + leftWidth,
      y: numberY - 5,
      width: rightWidth,
      height: 18,
      style: "italic",
      size: 13,
    });
  } else w.centerText(input.placeDate, rightCx, numberY, "italic", 13);

  let bottom = numberY - 6;
  if (input.excerpt) {
    let ey = numberY - 18;
    for (const line of wrapText(input.excerpt, w.fonts.regular, 12, leftWidth - 6)) {
      w.centerText(line, leftCx, ey, "regular", 12);
      ey -= 14;
    }
    bottom = ey + 8;
  }
  if (input.urgency) {
    const label = input.urgency.toUpperCase();
    const width = Math.max(w.textWidth(label, "bold", 12) + 10, mm(20));
    const boxTop = bottom - 6;
    w.page.drawRectangle({
      x: leftCx - width / 2,
      y: boxTop - mm(8),
      width,
      height: mm(8),
      borderColor: rgb(0.9, 0, 0),
      borderWidth: 1,
    });
    w.drawText(label, leftCx - w.textWidth(label, "bold", 12) / 2, boxTop - mm(8) + 6.5, "bold", 12, rgb(0.9, 0, 0));
    bottom = boxTop - mm(8);
  }
  w.y = bottom - 10;
  return { leftCx, rightCx, leftWidth };
}

export function drawTitleBlock(w: PdfWriter, title: string, subject?: string | null) {
  const cx = w.left + w.width / 2;
  w.y -= 8;
  w.centerWrapped(title.toUpperCase(), cx, w.width, "bold", 14, 17);
  let widest = 0;
  if (subject) widest = w.centerWrapped(subject, cx, w.width - mm(20), "bold", 14, 17);
  const rule = Math.max(mm(25), Math.min(widest / 2, widest / 3 + mm(10)));
  const ruleY = w.y - 2;
  w.line(cx - rule / 2, ruleY, cx + rule / 2, ruleY);
  w.y -= 16;
}

export type SignerBlockInput = {
  cx: number;
  lines: string[];
  name: string;
  slotName: string;
  sealSlotName?: string;
  gap?: number;
  slotWidth?: number;
};

export function drawSignerBlock(w: PdfWriter, input: SignerBlockInput) {
  const gap = input.gap ?? mm(30);
  const slotWidth = input.slotWidth ?? mm(50);
  let y = w.y;
  for (const line of input.lines) {
    w.centerText(line.toUpperCase(), input.cx, y - 13, "bold", 13);
    y -= 16;
  }
  const slotTop = y - 2;
  const nameBaseline = slotTop - gap;
  w.centerText(input.name, input.cx, nameBaseline, "bold", 14);
  const slotBottom = nameBaseline + 16;
  const slot: PdfSlot = {
    name: input.slotName,
    page: w.pageIndex,
    rect: [input.cx - slotWidth / 2, slotBottom, slotWidth, slotTop - slotBottom],
  };
  const slots = [slot];
  if (input.sealSlotName) {
    const seal = mm(34);
    const sx = slot.rect[0] + slotWidth / 3 - seal;
    const sy = slotBottom + (slotTop - slotBottom) / 2 - seal / 2;
    slots.push({ name: input.sealSlotName, page: w.pageIndex, rect: [sx, sy, seal, seal] });
  }
  return { slots, bottom: nameBaseline - 6 };
}

export function signerBlockHeight(lineCount: number, gap = mm(30)) {
  return lineCount * 16 + 2 + gap + 10;
}

export function drawContactBlock(w: PdfWriter, lines: string[]) {
  if (lines.length === 0) return;
  const page = w.pages[0];
  const font = w.fonts.regular;
  const size = 11;
  const ruleY = w.margins.bottom + lines.length * 13 + 4;
  page.drawLine({ start: { x: w.left, y: ruleY }, end: { x: w.right, y: ruleY }, thickness: 0.6, color: BLACK });
  lines.forEach((text, i) => {
    page.drawText(text, { x: w.left, y: ruleY - 13 * (i + 1) + 2, size, font, color: BLACK });
  });
}

export function contactReserve(lineCount: number) {
  return lineCount === 0 ? 0 : lineCount * 13 + 14;
}

export function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const cell = size / count;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) {
        page.drawRectangle({ x: x + col * cell, y: y + size - (row + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: BLACK });
      }
    }
  }
}

export function drawVerifyFooter(w: PdfWriter, verify: { code: string; url: string }) {
  const qrSize = mm(13);
  w.pages.forEach((page) => {
    const x = w.pageSize[0] - w.margins.right - qrSize;
    const y = mm(4);
    drawQr(page, verify.url, x, y, qrSize);
    const font = w.fonts.italic;
    const label = `Mã tra cứu: ${verify.code}`;
    const hint = `Quét mã QR hoặc truy cập ${verify.url} để xác minh văn bản`;
    page.drawText(label, { x: x - font.widthOfTextAtSize(label, 8) - 4, y: y + qrSize - 9, size: 8, font, color: GREY });
    page.drawText(hint, { x: x - font.widthOfTextAtSize(hint, 7) - 4, y: y + qrSize - 19, size: 7, font, color: GREY });
  });
}

export async function fillTextFields(pdf: Uint8Array, values: Record<string, string>, style: Record<string, FontStyle> = {}) {
  const doc = await PDFDocument.load(pdf, { forIncrementalUpdate: true });
  const fonts = await embedFonts(doc);
  const form = doc.getForm();
  for (const [name, value] of Object.entries(values)) {
    const field = form.getTextField(name);
    field.setText(value);
    field.updateAppearances(fonts[style[name] ?? "regular"]);
  }
  return doc.save({ useObjectStreams: false });
}

export async function stampPrintMark(pdf: Uint8Array, text: string) {
  const doc = await PDFDocument.load(pdf, { forIncrementalUpdate: true });
  doc.registerFontkit(fontkit);
  fontBytes ??= Promise.all(FONT_STYLES.map((style) => readFile(path.join(FONT_DIR, FONT_FILES[style]))));
  const font = await doc.embedFont((await fontBytes)[FONT_STYLES.indexOf("italic")], { subset: true });
  const size = 7;
  const width = font.widthOfTextAtSize(text, size) + 4;
  const height = size + 4;
  const encoded = font.encodeText(text).toString();
  for (const page of doc.getPages()) {
    const x = mm(15);
    const y = mm(4);
    const appearance = doc.context.register(
      doc.context.stream(`BT 0.35 0.35 0.35 rg /F1 ${size} Tf 2 3 Td ${encoded} Tj ET`, {
        Type: "XObject",
        Subtype: "Form",
        BBox: [0, 0, width, height],
        Resources: { Font: { F1: font.ref } },
      }),
    );
    const annotation = doc.context.register(
      doc.context.obj({
        Type: "Annot",
        Subtype: "FreeText",
        Rect: [x, y, x + width, y + height],
        Contents: PDFHexString.fromText(text),
        DA: PDFHexString.fromText(`/F1 ${size} Tf 0.35 g`),
        F: 4,
        P: page.ref,
        AP: { N: appearance },
      }),
    );
    page.node.addAnnot(annotation);
  }
  return doc.save({ useObjectStreams: false });
}

export function drawSignatureGrid(w: PdfWriter, parties: { label: string; name: string }[], size = 13) {
  const columns = 2;
  const rowHeight = mm(38);
  for (let i = 0; i < parties.length; i += columns) {
    w.ensureSpace(rowHeight);
    const top = w.y;
    for (const [j, party] of parties.slice(i, i + columns).entries()) {
      const cx = w.left + (w.width * (2 * j + 1)) / (2 * columns);
      w.centerText(party.label.toUpperCase(), cx, top - size, "bold", size);
      w.centerText("(Ký, ghi rõ họ tên)", cx, top - size - 15, "italic", size - 1);
      w.centerText(party.name, cx, top - rowHeight + mm(6), "bold", size);
    }
    w.y = top - rowHeight;
  }
}
