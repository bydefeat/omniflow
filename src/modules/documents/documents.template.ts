import { formatDays } from "@/modules/leave/leave.service";
import { formatVnd, readVnd } from "@/shared/libs/money.lib";
import {
  A4_LANDSCAPE,
  contactReserve,
  drawContactBlock,
  drawNd30Header,
  drawSignerBlock,
  drawTitleBlock,
  drawVerifyFooter,
  LANDSCAPE_MARGINS,
  mm,
  type PdfSlot,
  PdfWriter,
  signerBlockHeight,
  wrapText,
} from "@/shared/libs/pdf.lib";

import { DOCUMENT_KIND_META, type DocumentKind, URGENCY_META, type Urgency } from "./documents.constant";
import type { DocumentContent } from "./documents.schema";

export const NUMBER_FIELD = "so_ky_hieu";
export const DATE_FIELD = "ngay_ban_hanh";
export const SIGNER_SLOT = "signer";
export const ORGANIZATION_SLOT = "organization";
export const REQUESTER_SLOT = "requester";

export type OrgInfo = {
  parentName: string | null;
  name: string;
  abbreviation: string;
  place: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
};

export type OutgoingRenderInput = {
  kind: DocumentKind;
  org: OrgInfo;
  subject: string;
  urgency: Urgency;
  recipients: string[];
  content: DocumentContent;
  receivers: string[];
  archiveLine: string;
  drafterMark: string | null;
  signerLines: string[];
  signerName: string;
  numberText: string;
  placeDate: string;
  verify: { code: string; url: string };
  draft: boolean;
};

export type RenderResult = { bytes: Uint8Array; slots: PdfSlot[] };

const BODY = { size: 14, leading: 18, indent: mm(12.7), spaceAfter: 6 } as const;

function contactLines(org: OrgInfo) {
  const first = [org.address && `Địa chỉ: ${org.address}`, org.phone && `Điện thoại: ${org.phone}`].filter(Boolean).join("; ");
  const second = [org.email && `Email: ${org.email}`, org.website && `Website: ${org.website}`].filter(Boolean).join("; ");
  return [first, second].filter(Boolean);
}

export function withListPunctuation(items: string[]) {
  return items
    .map((item) => item.trim().replace(/[;.,]+$/, ""))
    .filter(Boolean)
    .map((item, i, all) => `${item}${i === all.length - 1 ? "." : ";"}`);
}

function drawRecipients(w: PdfWriter, recipients: string[]) {
  const list = recipients.map((r) => r.trim()).filter(Boolean);
  if (list.length === 0) return;
  w.y -= 4;
  if (list.length === 1) {
    w.paragraph(`Kính gửi: ${list[0].replace(/[.;]+$/, "")}.`, { align: "center", size: 14, leading: 18 });
  } else {
    const label = "Kính gửi:";
    const x0 = w.left + w.width * 0.2;
    const lw = w.textWidth(label, "regular", 14);
    w.drawText(label, x0, w.y - 14, "regular", 14);
    for (const item of withListPunctuation(list)) {
      w.paragraph(`- ${item}`, { x: x0 + lw + 6, size: 14, leading: 18 });
    }
  }
  w.y -= 8;
}

function drawBody(w: PdfWriter, content: DocumentContent) {
  for (const base of withListPunctuation(content.bases ?? [])) {
    w.paragraph(base, { style: "italic", align: "justify", indent: BODY.indent, size: BODY.size, leading: BODY.leading, spaceAfter: BODY.spaceAfter });
  }
  for (const text of content.paragraphs ?? []) {
    if (!text.trim()) continue;
    w.paragraph(text.trim(), { align: "justify", indent: BODY.indent, size: BODY.size, leading: BODY.leading, spaceAfter: BODY.spaceAfter });
  }
}

function drawDecision(w: PdfWriter, content: DocumentContent) {
  const cx = w.left + w.width / 2;
  if (content.authority) {
    w.centerWrapped(content.authority.toUpperCase(), cx, w.width, "bold", 14, 18);
    w.y -= 6;
  }
  for (const base of withListPunctuation(content.bases ?? [])) {
    w.paragraph(base, { style: "italic", align: "justify", indent: BODY.indent, size: BODY.size, leading: BODY.leading, spaceAfter: BODY.spaceAfter });
  }
  w.y -= 4;
  w.centerWrapped("QUYẾT ĐỊNH:", cx, w.width, "bold", 14, 18);
  w.y -= 6;
  (content.articles ?? []).forEach((article, i) => {
    w.paragraph(
      [
        { text: `Điều ${i + 1}.`, style: "bold" },
        { text: article.trim() },
      ],
      { align: "justify", indent: BODY.indent, size: BODY.size, leading: BODY.leading, spaceAfter: BODY.spaceAfter },
    );
  });
}

function labelled(w: PdfWriter, label: string, value: string, compact = false) {
  w.paragraph([{ text: label, style: "bold" }, { text: value || "—" }], {
    align: "justify",
    indent: compact ? 0 : BODY.indent,
    size: compact ? 13 : BODY.size,
    leading: compact ? 16 : BODY.leading,
    spaceAfter: compact ? 1 : 3,
  });
}

function drawLeave(w: PdfWriter, content: DocumentContent, org: OrgInfo) {
  const leave = content.leave;
  if (!leave) return;
  if (leave.requestDate) {
    w.paragraph(
      `Xét Đơn đề nghị nghỉ phép${leave.requestCode ? ` số ${leave.requestCode}` : ""} ngày ${leave.requestDate} của ông (bà) ${leave.applicantName},`,
      { align: "justify", indent: BODY.indent, size: BODY.size, leading: BODY.leading, spaceAfter: BODY.spaceAfter },
    );
  }
  w.paragraph(`${org.name} cấp cho:`, { align: "justify", indent: BODY.indent, size: BODY.size, leading: BODY.leading, spaceAfter: 3 });
  labelled(w, "Ông (bà):", leave.applicantName);
  labelled(w, "Chức vụ:", leave.position);
  labelled(w, "Đơn vị công tác:", leave.department);
  labelled(
    w,
    "Được nghỉ:",
    `${leave.leaveKind} ${leave.period ?? `từ ngày ${leave.from} đến hết ngày ${leave.to}`}${leave.days ? ` (${formatDays(leave.days)} ngày làm việc)` : ""}.`,
  );
  if (leave.place) labelled(w, "Nơi nghỉ phép:", leave.place);
  if (leave.handover) labelled(w, "Người nhận bàn giao công việc:", leave.handover);
  w.y -= BODY.spaceAfter;
}

function drawReceivers(w: PdfWriter, x: number, width: number, receivers: string[], archiveLine: string, drafterMark: string | null) {
  let y = w.y;
  w.drawText("Nơi nhận:", x, y - 12, "boldItalic", 12);
  y -= 15;
  const items = [...receivers.map((r) => r.trim().replace(/[;.]+$/, "")).filter(Boolean).map((r) => `- ${r};`), `- ${archiveLine}.`];
  for (const item of items) {
    for (const line of wrapText(item, w.fonts.regular, 11, width)) {
      w.drawText(line, x, y - 11, "regular", 11);
      y -= 13;
    }
  }
  if (drafterMark) {
    w.drawText(drafterMark, x, y - 11, "regular", 11);
    y -= 13;
  }
  return y;
}

function receiversHeight(w: PdfWriter, width: number, receivers: string[]) {
  const lines = [...receivers, "Lưu"].reduce((sum, r) => sum + wrapText(`- ${r};`, w.fonts.regular, 11, width).length, 0);
  return 15 + (lines + 1) * 13;
}

function drawSignatureFooter(w: PdfWriter, input: OutgoingRenderInput, rightCx: number) {
  const leftWidth = mm(78);
  const height = Math.max(signerBlockHeight(input.signerLines.length), receiversHeight(w, leftWidth, input.receivers));
  w.y -= 6;
  w.ensureSpace(height);
  const top = w.y;
  const receiversBottom = drawReceivers(w, w.left, leftWidth, input.receivers, input.archiveLine, input.drafterMark);
  w.y = top;
  const { slots, bottom } = drawSignerBlock(w, {
    cx: rightCx,
    lines: input.signerLines,
    name: input.signerName,
    slotName: SIGNER_SLOT,
    sealSlotName: ORGANIZATION_SLOT,
  });
  w.y = Math.min(bottom, receiversBottom);
  return slots;
}

function itemColumns(w: PdfWriter, withVat: boolean) {
  const fixed = withVat
    ? [mm(10), 0, mm(13), mm(10), mm(23), mm(25), mm(13), mm(21)]
    : [mm(10), 0, mm(15), mm(15), mm(30), mm(32)];
  fixed[1] = w.width - fixed.reduce((a, b) => a + b, 0);
  const titles = withVat
    ? ["STT", "Nội dung", "ĐVT", "SL", "Đơn giá", "Thành tiền", "Thuế suất", "Tiền thuế"]
    : ["STT", "Nội dung", "ĐVT", "Số lượng", "Đơn giá", "Thành tiền"];
  const aligns = withVat
    ? (["center", "left", "center", "right", "right", "right", "center", "right"] as const)
    : (["center", "left", "center", "right", "right", "right"] as const);
  return titles.map((title, i) => ({ title, width: fixed[i], align: aligns[i] }));
}

const plainVnd = (value: string | null | undefined) => (value ? formatVnd(value).replace(/\s?đ$/, "") : "");
const formatQuantity = (value: string) => value.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1").replace(".", ",");

function drawPayment(w: PdfWriter, content: DocumentContent) {
  const payment = content.payment;
  if (!payment) return;
  labelled(w, "Họ và tên người đề nghị:", payment.requesterName, true);
  labelled(w, "Bộ phận:", payment.department, true);
  if (payment.requestCode) labelled(w, "Mã đơn đề nghị:", payment.requestCode, true);
  labelled(w, "Nội dung thanh toán:", payment.purpose, true);
  for (const [label, value] of payment.info) labelled(w, `${label}:`, value, true);
  w.y -= 6;

  if (payment.items.length > 0) {
    const withVat = payment.items.some((item) => item.vatRate != null);
    const columns = itemColumns(w, withVat);
    const rows = payment.items.map((item, i) => {
      const base = [String(i + 1), item.name, item.unit, formatQuantity(item.quantity), plainVnd(item.unitPrice), plainVnd(item.amount)];
      return withVat ? [...base, item.vatRate == null ? "" : item.vatRate === "KCT" ? "KCT" : `${item.vatRate}%`, plainVnd(item.vatAmount)] : base;
    });
    const span = (label: string, value: string) => {
      const row = columns.map(() => "");
      row[1] = label;
      row[5] = value;
      return row;
    };
    const totals = withVat
      ? [span("Cộng tiền hàng", plainVnd(payment.subtotal)), span("Tiền thuế GTGT", plainVnd(payment.vatTotal)), span("Tổng cộng thanh toán", plainVnd(payment.total))]
      : [span("Tổng cộng", plainVnd(payment.total))];
    w.table(columns, [...rows, ...totals], {
      size: 11,
      headerSize: 11,
      rowStyles: [...rows.map(() => undefined), ...totals.map(() => "bold" as const)],
    });
    w.drawText("Đơn vị tính: đồng", w.right - w.textWidth("Đơn vị tính: đồng", "italic", 10), w.y - 11, "italic", 10);
    w.y -= 16;
  }

  w.paragraph(
    [
      { text: "Tổng số tiền đề nghị thanh toán:", style: "bold" },
      { text: `${formatVnd(payment.total)}.` },
    ],
    { size: 13, leading: 16, spaceAfter: 1 },
  );
  w.paragraph(
    [
      { text: "Viết bằng chữ:", style: "bold" },
      { text: `${readVnd(payment.total)}.`, style: "italic" },
    ],
    { size: 13, leading: 16, spaceAfter: 1 },
  );
  w.paragraph(
    [
      { text: "Chứng từ kèm theo:", style: "bold" },
      {
        text:
          payment.attachments.length > 0
            ? `${String(payment.attachments.length).padStart(2, "0")} chứng từ gốc (${payment.attachments.join("; ")}).`
            : "không có.",
      },
    ],
    { size: 13, leading: 16, spaceAfter: 2 },
  );
}

function drawApprovalTable(w: PdfWriter, input: OutgoingRenderInput) {
  const payment = input.content.payment!;
  const columns = [
    { slotName: REQUESTER_SLOT, title: "Người đề nghị", name: payment.requesterName, decidedAt: null, note: null },
    ...payment.approvals,
  ];
  const width = w.width / columns.length;
  const size = columns.length > 4 ? 10 : 11;
  const slotHeight = mm(20);
  const titleLines = Math.max(...columns.map((c) => wrapText(c.title.toUpperCase(), w.fonts.bold, size, width - 6).length));
  const height = titleLines * (size + 2) + 12 + slotHeight + 16 + 20;
  w.y -= 6;
  w.ensureSpace(height);
  const top = w.y;
  const slots: PdfSlot[] = [];
  columns.forEach((column, i) => {
    const cx = w.left + width * i + width / 2;
    let y = top;
    for (const line of wrapText(column.title.toUpperCase(), w.fonts.bold, size, width - 6)) {
      w.centerText(line, cx, y - size, "bold", size);
      y -= size + 2;
    }
    y = top - titleLines * (size + 2);
    w.centerText("(Ký, ghi rõ họ tên)", cx, y - 9, "italic", 9);
    y -= 12;
    const slotWidth = Math.min(width - 6, mm(45));
    slots.push({ name: column.slotName, page: w.pageIndex, rect: [cx - slotWidth / 2, y - slotHeight, slotWidth, slotHeight] });
    y -= slotHeight;
    w.centerText(column.name, cx, y - size - 2, "bold", size);
    y -= size + 6;
    for (const line of [column.decidedAt && `Duyệt ${column.decidedAt}`, column.note].filter(Boolean) as string[]) {
      for (const part of wrapText(line, w.fonts.italic, 8.5, width - 6).slice(0, 2)) {
        w.centerText(part, cx, y - 8.5, "italic", 8.5);
        y -= 10;
      }
    }
  });
  const last = slots[slots.length - 1];
  const seal = mm(32);
  slots.push({
    name: ORGANIZATION_SLOT,
    page: last.page,
    rect: [last.rect[0] + last.rect[2] / 3 - seal, last.rect[1] + last.rect[3] / 2 - seal / 2, seal, seal],
  });
  w.y = top - height;
  return slots;
}

export async function renderOutgoing(input: OutgoingRenderInput): Promise<RenderResult> {
  const meta = DOCUMENT_KIND_META[input.kind];
  const contact = contactLines(input.org);
  const w = await PdfWriter.create({
    title: `${meta.label} ${input.subject}`.slice(0, 200),
    firstPageReserve: contactReserve(contact.length) + mm(1),
  });
  const header = drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: input.numberText,
    numberField: NUMBER_FIELD,
    excerpt: input.kind === "CONG_VAN" ? `V/v ${input.subject}` : null,
    placeDate: input.placeDate,
    placeDateField: DATE_FIELD,
    urgency: URGENCY_META[input.urgency].stamp,
    draftMark: input.draft,
  });

  if (input.kind === "CONG_VAN") {
    w.y -= 10;
    drawRecipients(w, input.recipients);
  } else {
    drawTitleBlock(w, meta.title ?? meta.label, meta.hasSubject ? input.subject : null);
    if (meta.hasRecipients) drawRecipients(w, input.recipients);
  }

  let slots: PdfSlot[];
  if (input.kind === "QUYET_DINH") drawDecision(w, input.content);
  else if (input.kind === "GIAY_NGHI_PHEP") drawLeave(w, input.content, input.org);
  else if (input.kind === "GIAY_DE_NGHI_THANH_TOAN") drawPayment(w, input.content);
  else drawBody(w, input.content);

  if (input.kind === "GIAY_DE_NGHI_THANH_TOAN" && input.content.payment) slots = drawApprovalTable(w, input);
  else slots = drawSignatureFooter(w, input, header.rightCx);

  if (input.kind === "GIAY_NGHI_PHEP" && input.content.leave) {
    w.y -= 14;
    w.ensureSpace(signerBlockHeight(1, mm(25)));
    const top = w.y;
    w.paragraph("Xác nhận của cơ quan (đơn vị) hoặc chính quyền địa phương nơi nghỉ phép", {
      style: "bold",
      size: 12,
      x: w.left,
      width: mm(75),
      align: "center",
    });
    w.paragraph("(Ký tên, đóng dấu)", { style: "italic", size: 11, x: w.left, width: mm(75), align: "center" });
    w.y = top;
    const requester = drawSignerBlock(w, {
      cx: header.rightCx,
      lines: ["Người đề nghị"],
      name: input.content.leave.applicantName,
      slotName: REQUESTER_SLOT,
      gap: mm(25),
    });
    slots.push(...requester.slots);
    w.y = requester.bottom;
  }

  drawContactBlock(w, contact);
  drawVerifyFooter(w, input.verify);
  return { bytes: await w.save(), slots };
}

export type RegisterRow = string[];

export type RegisterRenderInput = {
  direction: "OUT" | "IN";
  org: OrgInfo;
  year: number;
  registerName: string;
  registerCode: string;
  rows: RegisterRow[];
  rangeText: string;
  printedText: string;
};

const OUT_COLUMNS = [
  ["Số, ký hiệu văn bản", 30, "center"],
  ["Ngày tháng văn bản", 20, "center"],
  ["Tên loại và trích yếu nội dung văn bản", 62, "left"],
  ["Người ký", 26, "left"],
  ["Nơi nhận văn bản", 32, "left"],
  ["Đơn vị, người nhận bản lưu", 26, "left"],
  ["Số lượng bản", 13, "center"],
  ["Ngày chuyển", 21, "center"],
  ["Ký nhận", 15, "center"],
  ["Ghi chú", 22, "left"],
] as const;

const IN_COLUMNS = [
  ["Ngày đến", 21, "center"],
  ["Số đến", 11, "center"],
  ["Tác giả", 30, "left"],
  ["Số, ký hiệu", 32, "center"],
  ["Ngày tháng", 21, "center"],
  ["Tên loại và trích yếu nội dung", 61, "left"],
  ["Đơn vị hoặc người nhận", 36, "left"],
  ["Ngày chuyển", 21, "center"],
  ["Ký nhận", 13, "center"],
  ["Ghi chú", 21, "left"],
] as const;

export async function renderRegister(input: RegisterRenderInput): Promise<Uint8Array> {
  const title = input.direction === "OUT" ? "SỔ ĐĂNG KÝ VĂN BẢN ĐI" : "SỔ ĐĂNG KÝ VĂN BẢN ĐẾN";
  const w = await PdfWriter.create({ title: `${title} ${input.year}`, size: A4_LANDSCAPE, margins: LANDSCAPE_MARGINS });
  const cx = w.left + w.width / 2;
  w.drawText(input.org.name.toUpperCase(), w.left, w.y - 12, "bold", 12);
  w.y -= 34;
  w.centerWrapped(title, cx, w.width, "bold", 16, 20);
  w.centerWrapped(`Năm ${input.year} · ${input.registerName} (${input.registerCode})`, cx, w.width, "regular", 13, 17);
  w.centerWrapped(input.rangeText, cx, w.width, "italic", 12, 16);
  w.y -= 8;
  const spec = input.direction === "OUT" ? OUT_COLUMNS : IN_COLUMNS;
  const columns = spec.map(([titleText, width, align]) => ({ title: titleText, width: mm(width), align }));
  const scale = w.width / columns.reduce((s, c) => s + c.width, 0);
  for (const c of columns) c.width *= scale;
  const rows = input.rows.length > 0 ? input.rows : [columns.map((_, i) => (i === 2 ? "Chưa có văn bản" : ""))];
  w.table(columns, rows, { size: 10, headerSize: 10 });
  w.pages.forEach((page) => {
    page.drawText(input.printedText, { x: w.left, y: mm(7), size: 8, font: w.fonts.italic });
  });
  return w.save();
}

export type IncomingSlipInput = {
  org: OrgInfo;
  arrivalNumber: string;
  receivedAt: string;
  documentLine: string;
  subject: string;
  urgency: Urgency;
  leaderName: string | null;
  directive: string | null;
  directedAt: string | null;
  lead: string | null;
  coordinators: string[];
  informed: string[];
  deadline: string | null;
  unitOpinions: string[];
  handlerOpinions: string[];
  result: string | null;
  printedText: string;
};

export async function renderIncomingSlip(input: IncomingSlipInput): Promise<Uint8Array> {
  const w = await PdfWriter.create({ title: `Phiếu giải quyết văn bản đến số ${input.arrivalNumber}` });
  const leftWidth = mm(80);
  const leftCx = w.left + leftWidth / 2;
  let y = w.y - 12;
  if (input.org.parentName) {
    w.centerText(input.org.parentName.toUpperCase(), leftCx, y, "regular", 12);
    y -= 14;
  }
  for (const line of wrapText(input.org.name.toUpperCase(), w.fonts.bold, 12, leftWidth - 6)) {
    const width = w.centerText(line, leftCx, y, "bold", 12);
    y -= 14;
    w.line(leftCx - width / 6, y + 8, leftCx + width / 6, y + 8);
  }
  w.y = y - 24;
  const cx = w.left + w.width / 2;
  w.centerWrapped("PHIẾU GIẢI QUYẾT VĂN BẢN ĐẾN", cx, w.width, "bold", 14, 18);
  w.y -= 10;
  const line = (label: string, value: string) =>
    w.paragraph([{ text: label, style: "bold" }, { text: value }], { size: 13, leading: 17, spaceAfter: 2, align: "justify" });
  line("Số đến:", [input.arrivalNumber, `Ngày đến: ${input.receivedAt}`, URGENCY_META[input.urgency].stamp && `Độ khẩn: ${URGENCY_META[input.urgency].label}`].filter(Boolean).join(" · "));
  line("Văn bản:", input.documentLine);
  line("Trích yếu:", input.subject);
  w.y -= 8;

  const section = (title: string) => {
    w.ensureSpace(60);
    w.paragraph(title, { style: "bold", size: 13, leading: 17, spaceAfter: 4 });
  };
  const bullet = (text: string) => w.paragraph(`- ${text}`, { size: 13, leading: 17, spaceAfter: 2, align: "justify", x: w.left + mm(5) });

  section("1. Ý kiến của lãnh đạo cơ quan, tổ chức:");
  if (input.directive) w.paragraph(input.directive, { style: "italic", size: 13, leading: 17, spaceAfter: 4, align: "justify", x: w.left + mm(5) });
  bullet(`Giao chủ trì: ${input.lead ?? "........................................"}`);
  bullet(`Phối hợp: ${input.coordinators.length ? input.coordinators.join("; ") : "........................................"}`);
  if (input.informed.length) bullet(`Để biết: ${input.informed.join("; ")}`);
  bullet(`Thời hạn giải quyết: ${input.deadline ?? "........................................"}`);
  w.paragraph(input.directedAt ? `Ngày ${input.directedAt}` : "Ngày ...... tháng ...... năm ......", {
    style: "italic",
    size: 12,
    leading: 16,
    align: "right",
  });
  w.paragraph(input.leaderName ?? "", { style: "bold", size: 13, leading: 17, align: "right", spaceAfter: 10 });

  section("2. Ý kiến của lãnh đạo đơn vị:");
  if (input.unitOpinions.length === 0) w.paragraph("........................................................................................................", { size: 13, leading: 17 });
  input.unitOpinions.forEach(bullet);
  w.y -= 8;

  section("3. Ý kiến đề xuất của người giải quyết:");
  if (input.handlerOpinions.length === 0) w.paragraph("........................................................................................................", { size: 13, leading: 17 });
  input.handlerOpinions.forEach(bullet);
  if (input.result) {
    w.y -= 4;
    w.paragraph([{ text: "Kết quả giải quyết:", style: "bold" }, { text: input.result }], { size: 13, leading: 17, align: "justify" });
  }

  w.pages.forEach((page) => page.drawText(input.printedText, { x: w.left, y: mm(7), size: 8, font: w.fonts.italic }));
  return w.save();
}

export type AcceptanceRecordInput = {
  org: OrgInfo;
  placeDate: string;
  sourceLine: string;
  paymentLine: string;
  supplier: string;
  receivers: { name: string; title: string }[];
  items: { name: string; unit: string; quantity: string; unitPrice: string; amount: string }[];
  total: string;
};

export async function renderAcceptanceRecord(input: AcceptanceRecordInput): Promise<Uint8Array> {
  const w = await PdfWriter.create({ title: `Biên bản nghiệm thu ${input.paymentLine}`.slice(0, 200) });
  drawNd30Header(w, { parentOrg: input.org.parentName, org: input.org.name, numberText: "Số:        /BB-NT", placeDate: input.placeDate });
  drawTitleBlock(w, "Biên bản nghiệm thu", "Hàng hóa, dịch vụ");
  const text = (value: string) =>
    w.paragraph(value, { align: "justify", indent: BODY.indent, size: 13, leading: 17, spaceAfter: 3 });
  text(`Căn cứ ${input.sourceLine};`);
  text(`Căn cứ hàng hóa, dịch vụ thực tế bàn giao, hôm nay các bên gồm:`);
  labelled(w, "Bên giao (nhà cung cấp):", input.supplier, true);
  labelled(w, "Bên nhận:", input.org.name, true);
  for (const person of input.receivers) labelled(w, "Đại diện:", `ông (bà) ${person.name}, ${person.title}`, true);
  text(`Cùng tiến hành nghiệm thu hàng hóa, dịch vụ phục vụ ${input.paymentLine} như sau:`);
  const columns = itemColumns(w, false);
  const rows = input.items.map((item, i) => [String(i + 1), item.name, item.unit, formatQuantity(item.quantity), plainVnd(item.unitPrice), plainVnd(item.amount)]);
  const total = columns.map(() => "");
  total[1] = "Tổng cộng (gồm thuế GTGT nếu có)";
  total[5] = plainVnd(input.total);
  w.table(columns, [...rows, total], { size: 11, headerSize: 11, rowStyles: [...rows.map(() => undefined), "bold" as const] });
  w.y -= 6;
  text(`Bằng chữ: ${readVnd(input.total)}.`);
  text(
    "Kết luận: hàng hóa, dịch vụ được bàn giao đúng chủng loại, số lượng, chất lượng và tiến độ theo đơn đã được phê duyệt; bên nhận đồng ý nghiệm thu, làm căn cứ đề nghị thanh toán. Đại diện bên nhận ký số trên hệ thống theo Luật Giao dịch điện tử năm 2023; bản có chữ ký của bên giao (nếu có) được lưu kèm hồ sơ thanh toán.",
  );
  const parties = [{ name: "", title: "Đại diện bên giao" }, ...input.receivers.map((r, i) => ({ name: r.name, title: i === 0 ? "Người nhận hàng" : "Trưởng bộ phận" }))];
  const width = w.width / parties.length;
  w.y -= 8;
  w.ensureSpace(mm(40));
  const top = w.y;
  parties.forEach((party, i) => {
    const cx = w.left + width * i + width / 2;
    w.centerText(party.title.toUpperCase(), cx, top - 12, "bold", 11);
    w.centerText("(Ký, ghi rõ họ tên)", cx, top - 25, "italic", 9);
    if (party.name) w.centerText(party.name, cx, top - 25 - mm(24), "bold", 11);
  });
  w.y = top - 25 - mm(28);
  return w.save();
}
