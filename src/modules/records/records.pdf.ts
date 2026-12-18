import type { OrgInfo } from "@/modules/documents/documents.template";
import { A4_LANDSCAPE, LANDSCAPE_MARGINS, mm, PdfWriter, type TableColumn } from "@/shared/libs/pdf.lib";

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
