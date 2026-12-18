import { PDFDocument } from "@cantoo/pdf-lib";

import type { OrgInfo } from "@/modules/documents/documents.template";
import {
  A4_LANDSCAPE,
  drawNd30Header,
  drawSignatureGrid,
  drawTitleBlock,
  formatPlaceDate,
  LANDSCAPE_MARGINS,
  mm,
  PdfWriter,
  type TableColumn,
} from "@/shared/libs/pdf.lib";

type SheetInput = {
  org: OrgInfo;
  title: string;
  heading: string[];
  columns: TableColumn[];
  rows: string[][];
  footer: string[];
};

function orgHeader(w: PdfWriter, org: OrgInfo) {
  const cx = w.left + mm(45);
  let y = w.y - 12;
  if (org.parentName) {
    w.centerText(org.parentName.toUpperCase(), cx, y, "regular", 12);
    y -= 14;
  }
  const width = w.centerText(org.name.toUpperCase(), cx, y, "bold", 12);
  w.line(cx - width / 4, y - 4, cx + width / 4, y - 4);
  w.y = y - 24;
}

async function renderSheet(input: SheetInput) {
  const w = await PdfWriter.create({ title: input.title, size: A4_LANDSCAPE, margins: LANDSCAPE_MARGINS });
  orgHeader(w, input.org);
  const cx = w.left + w.width / 2;
  w.centerWrapped(input.title.toUpperCase(), cx, w.width, "bold", 14, 18);
  for (const line of input.heading) w.centerWrapped(line, cx, w.width - mm(40), "regular", 12, 15);
  w.y -= 8;
  const scale = w.width / input.columns.reduce((sum, c) => sum + c.width, 0);
  w.table(
    input.columns.map((c) => ({ ...c, width: c.width * scale })),
    input.rows,
    { size: 11, headerSize: 11 },
  );
  w.y -= 8;
  for (const line of input.footer) w.paragraph(line, { size: 12, style: "italic" });
  return w.save();
}

export async function renderDocumentIndex(input: {
  org: OrgInfo;
  file: { code: string; year: number; title: string; retention: string; department: string; keeper: string };
  rows: string[][];
  printedText: string;
}) {
  return renderSheet({
    org: input.org,
    title: "Mục lục văn bản",
    heading: [
      `Hồ sơ số: ${input.file.code}/${input.file.year} - ${input.file.title}`,
      `Đơn vị lập: ${input.file.department}; Người lập hồ sơ: ${input.file.keeper}; Thời hạn bảo quản: ${input.file.retention}`,
    ],
    columns: [
      { title: "Số TT", width: 12, align: "center" },
      { title: "Số, ký hiệu văn bản", width: 38 },
      { title: "Ngày tháng năm văn bản", width: 26, align: "center" },
      { title: "Tác giả văn bản", width: 45 },
      { title: "Trích yếu nội dung văn bản", width: 100 },
      { title: "Tờ số", width: 18, align: "center" },
      { title: "Ghi chú", width: 28 },
    ],
    rows: input.rows,
    footer: [`Mục lục này gồm ${input.rows.length} văn bản.`, input.printedText],
  });
}

export async function renderFileList(input: { org: OrgInfo; year: number; rows: string[][]; printedText: string }) {
  return renderSheet({
    org: input.org,
    title: `Danh mục hồ sơ năm ${input.year}`,
    heading: [],
    columns: [
      { title: "Số và ký hiệu hồ sơ", width: 30 },
      { title: "Tên đề mục và tiêu đề hồ sơ", width: 110 },
      { title: "Thời hạn bảo quản", width: 25, align: "center" },
      { title: "Đơn vị, người lập hồ sơ", width: 50 },
      { title: "Ghi chú", width: 45 },
    ],
    rows: input.rows,
    footer: [`Danh mục gồm ${input.rows.length} hồ sơ.`, input.printedText],
  });
}

export type FileListRow = { code: string; year: number; title: string; period: string; retention: string; pages: string; note: string };

function fileListRows(rows: FileListRow[]) {
  return rows.map((r, i) => [String(i + 1), `${r.code}/${r.year}`, r.title, r.period, r.retention, r.pages, r.note]);
}

const FILE_LIST_COLUMNS: TableColumn[] = [
  { title: "Số TT", width: 12, align: "center" },
  { title: "Số, ký hiệu hồ sơ", width: 30 },
  { title: "Tiêu đề hồ sơ", width: 110 },
  { title: "Thời gian tài liệu", width: 30, align: "center" },
  { title: "Thời hạn bảo quản", width: 25, align: "center" },
  { title: "Số tờ", width: 16, align: "center" },
  { title: "Ghi chú", width: 35 },
];

async function concat(parts: Uint8Array[]) {
  const out = await PDFDocument.create();
  for (const bytes of parts) {
    const doc = await PDFDocument.load(bytes);
    for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page);
  }
  out.setTitle((await PDFDocument.load(parts[0])).getTitle() ?? "", { showInWindowTitleBar: true });
  out.setLanguage("vi-VN");
  out.setProducer("OmniFlow");
  return out.save();
}

type Party = { name: string; title: string; department: string };

function writeDay(w: PdfWriter, org: OrgInfo, at: Date, tail: string) {
  w.paragraph(`Hôm nay, ${formatPlaceDate(org.place, at).split(", ").slice(1).join(", ")}, tại ${org.name}, ${tail}`, { size: 13, spaceAfter: 4 });
}

export async function renderArchiveTransferPdf(input: {
  org: OrgInfo;
  code: string;
  createdAt: Date;
  department: string;
  giver: Party;
  receiver: Party;
  files: FileListRow[];
  period: string;
  totalPages: string;
}) {
  const w = await PdfWriter.create({ title: `Biên bản giao nhận hồ sơ, tài liệu ${input.code}` });
  drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: `Số: ${input.code}`,
    placeDate: formatPlaceDate(input.org.place, input.createdAt),
  });
  drawTitleBlock(w, "Biên bản giao nhận hồ sơ, tài liệu");
  w.paragraph("Căn cứ Nghị định số 30/2020/NĐ-CP ngày 05 tháng 3 năm 2020 của Chính phủ về công tác văn thư;", { size: 13, style: "italic" });
  w.paragraph(`Căn cứ Danh mục hồ sơ của ${input.org.name};`, { size: 13, style: "italic", spaceAfter: 4 });
  writeDay(w, input.org, input.createdAt, "chúng tôi gồm:");
  for (const [label, party] of [
    ["Bên giao", input.giver],
    ["Bên nhận", input.receiver],
  ] as const) {
    w.paragraph([{ text: `${label}: `, style: "bold" }, { text: `Ông/Bà ${party.name}` }], { size: 13 });
    w.paragraph(`Chức vụ: ${party.title}; Đơn vị: ${party.department}`, { size: 13, indent: mm(8), spaceAfter: 4 });
  }
  w.paragraph("Thống nhất lập biên bản giao nhận hồ sơ, tài liệu như sau:", { size: 13, spaceAfter: 2 });
  for (const line of [
    `1. Tên khối tài liệu giao nộp: Tài liệu của ${input.department}.`,
    `2. Thời gian của tài liệu: ${input.period}.`,
    `3. Số lượng tài liệu: ${input.files.length} hồ sơ; tổng số tờ: ${input.totalPages}.`,
    "4. Tình trạng tài liệu giao nộp: hồ sơ đã kết thúc, văn bản được sắp xếp theo trình tự thời gian và có mục lục văn bản.",
    "5. Mục lục hồ sơ, tài liệu nộp lưu kèm theo biên bản này.",
  ]) {
    w.paragraph(line, { size: 13, indent: mm(6), align: "justify" });
  }
  w.y -= 4;
  w.paragraph(
    "Biên bản được lập dưới dạng thông điệp dữ liệu, mỗi bên giữ một bản điện tử và được hai bên ký số; có giá trị pháp lý như bản giấy theo Luật Giao dịch điện tử năm 2023.",
    { size: 13, align: "justify", spaceAfter: 10 },
  );
  drawSignatureGrid(w, [
    { label: "Đại diện bên giao", name: input.giver.name },
    { label: "Đại diện bên nhận", name: input.receiver.name },
  ]);
  const minutes = await w.save();
  const list = await renderSheet({
    org: input.org,
    title: "Mục lục hồ sơ, tài liệu nộp lưu",
    heading: [`Đơn vị nộp lưu: ${input.department}`, `Kèm theo Biên bản giao nhận số ${input.code}`],
    columns: FILE_LIST_COLUMNS,
    rows: fileListRows(input.files),
    footer: [`Mục lục này gồm ${input.files.length} hồ sơ.`],
  });
  return concat([minutes, list]);
}

export async function renderAppraisalPdf(input: {
  org: OrgInfo;
  code: string;
  createdAt: Date;
  council: { name: string; title: string }[];
  reason: string;
  files: FileListRow[];
}) {
  const w = await PdfWriter.create({ title: `Biên bản họp Hội đồng xác định giá trị tài liệu ${input.code}` });
  drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: `Số: ${input.code}`,
    placeDate: formatPlaceDate(input.org.place, input.createdAt),
  });
  drawTitleBlock(w, "Biên bản họp", "Hội đồng xác định giá trị tài liệu");
  writeDay(w, input.org, input.createdAt, "Hội đồng xác định giá trị tài liệu họp xét hủy tài liệu hết giá trị. Thành phần Hội đồng gồm:");
  for (const [i, m] of input.council.entries()) {
    w.paragraph(`- Ông/Bà ${m.name}, ${m.title}: ${i === 0 ? "Chủ tịch Hội đồng" : i === input.council.length - 1 ? "Thư ký Hội đồng" : "Ủy viên"}`, {
      size: 13,
      indent: mm(6),
    });
  }
  w.y -= 4;
  w.paragraph("Nội dung:", { size: 13, style: "bold", spaceAfter: 2 });
  w.paragraph(
    `Hội đồng đã xem xét Danh mục hồ sơ, tài liệu hết giá trị kèm theo, gồm ${input.files.length} hồ sơ đã hết thời hạn bảo quản. Lý do đề nghị hủy: ${input.reason}`,
    { size: 13, align: "justify", spaceAfter: 4 },
  );
  w.paragraph("Kết luận:", { size: 13, style: "bold", spaceAfter: 2 });
  w.paragraph(
    "Hội đồng thống nhất các hồ sơ trong Danh mục kèm theo đã hết giá trị, không còn giá trị thực tiễn và không thuộc diện bảo quản vĩnh viễn; đề nghị người đứng đầu công ty xem xét, quyết định hủy theo quy định của pháp luật về lưu trữ.",
    { size: 13, align: "justify", spaceAfter: 10 },
  );
  drawSignatureGrid(
    w,
    input.council.map((m, i) => ({ label: i === 0 ? "Chủ tịch Hội đồng" : i === input.council.length - 1 ? "Thư ký" : "Ủy viên", name: m.name })),
  );
  const minutes = await w.save();
  const list = await renderSheet({
    org: input.org,
    title: "Danh mục hồ sơ, tài liệu hết giá trị",
    heading: [`Kèm theo Biên bản họp Hội đồng xác định giá trị tài liệu số ${input.code}`],
    columns: FILE_LIST_COLUMNS,
    rows: fileListRows(input.files),
    footer: [`Danh mục gồm ${input.files.length} hồ sơ.`],
  });
  return concat([minutes, list]);
}

export async function renderDestructionRecordPdf(input: {
  org: OrgInfo;
  code: string;
  decisionNumber: string;
  decisionDate: string;
  destroyedOn: string;
  method: string;
  destroyedBy: string;
  files: FileListRow[];
  printedText: string;
}) {
  const vnDate = (iso: string) => iso.split("-").reverse().join("/");
  return renderSheet({
    org: input.org,
    title: "Biên bản về việc hủy tài liệu hết giá trị",
    heading: [
      `Hồ sơ hủy ${input.code}; Quyết định hủy số ${input.decisionNumber} ngày ${vnDate(input.decisionDate)}`,
      `Ngày hủy: ${vnDate(input.destroyedOn)}; Phương thức hủy: ${input.method}; Người thực hiện: ${input.destroyedBy}`,
    ],
    columns: FILE_LIST_COLUMNS,
    rows: fileListRows(input.files),
    footer: [`Đã hủy ${input.files.length} hồ sơ. Thông tin mô tả hồ sơ được giữ lại trong OmniFlow làm căn cứ tra cứu.`, input.printedText],
  });
}
