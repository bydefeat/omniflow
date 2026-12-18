import type { OrgInfo } from "@/modules/documents/documents.template";
import { formatVnd } from "@/shared/libs/money.lib";
import {
  A4_LANDSCAPE,
  drawNd30Header,
  drawSignatureGrid,
  drawTitleBlock,
  formatPlaceDate,
  LANDSCAPE_MARGINS,
  mm,
  PdfWriter,
} from "@/shared/libs/pdf.lib";

export type HandoverPdfInput = {
  org: OrgInfo;
  code: string;
  createdAt: Date;
  giver: { name: string; title: string; department: string };
  receiver: { name: string; title: string; department: string };
  reason: string;
  items: { code: string; name: string; serial: string | null; condition: string; cost: string }[];
};

export async function renderHandoverPdf(input: HandoverPdfInput) {
  const w = await PdfWriter.create({ title: `Biên bản bàn giao tài sản ${input.code}` });
  drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: `Số: ${input.code}`,
    placeDate: formatPlaceDate(input.org.place, input.createdAt),
  });
  drawTitleBlock(w, "Biên bản bàn giao tài sản");
  w.paragraph(
    `Hôm nay, ${formatPlaceDate(input.org.place, input.createdAt).split(", ").slice(1).join(", ")}, tại ${input.org.name}, chúng tôi gồm:`,
    { size: 13, spaceAfter: 4 },
  );
  for (const [label, party] of [
    ["Bên giao (Bên A)", input.giver],
    ["Bên nhận (Bên B)", input.receiver],
  ] as const) {
    w.paragraph([{ text: `${label}: `, style: "bold" }, { text: party.name }], { size: 13 });
    w.paragraph(`Chức danh: ${party.title}; Bộ phận: ${party.department}`, { size: 13, indent: mm(8), spaceAfter: 4 });
  }
  w.paragraph(`Lý do bàn giao: ${input.reason}`, { size: 13, spaceAfter: 4 });
  w.paragraph("Hai bên thống nhất bàn giao và tiếp nhận các tài sản sau:", { size: 13, spaceAfter: 4 });
  const total = w.width;
  w.table(
    [
      { title: "STT", width: mm(10), align: "center" },
      { title: "Mã tài sản", width: mm(26) },
      { title: "Tên tài sản", width: total - mm(10 + 26 + 34 + 26 + 30) },
      { title: "Số serial", width: mm(34) },
      { title: "Tình trạng", width: mm(26) },
      { title: "Nguyên giá (đ)", width: mm(30), align: "right" },
    ],
    input.items.map((item, i) => [String(i + 1), item.code, item.name, item.serial ?? "", item.condition, formatVnd(item.cost)]),
    { size: 11, headerSize: 11 },
  );
  w.y -= 8;
  w.paragraph(
    "Kể từ khi biên bản được hai bên ký, Bên B chịu trách nhiệm quản lý, sử dụng và bảo quản tài sản theo quy chế quản lý tài sản của công ty; Bên A không còn trách nhiệm quản lý đối với các tài sản trên.",
    { size: 13, align: "justify", spaceAfter: 2 },
  );
  w.paragraph(
    "Biên bản được lập dưới dạng thông điệp dữ liệu và được hai bên ký số; có giá trị pháp lý như bản giấy theo Luật Giao dịch điện tử năm 2023.",
    { size: 13, align: "justify", spaceAfter: 10 },
  );
  w.ensureSpace(mm(45));
  const leftCx = w.left + w.width / 4;
  const rightCx = w.left + (w.width * 3) / 4;
  const top = w.y;
  for (const [cx, label, name] of [
    [leftCx, "BÊN GIAO", input.giver.name],
    [rightCx, "BÊN NHẬN", input.receiver.name],
  ] as const) {
    w.centerText(label, cx, top - 13, "bold", 13);
    w.centerText("(Ký, ghi rõ họ tên)", cx, top - 28, "italic", 12);
    w.centerText(name, cx, top - mm(40), "bold", 13);
  }
  w.y = top - mm(44);
  return w.save();
}

type Member = { name: string; title: string };

const councilLabel = (i: number) => (i === 0 ? "Trưởng ban" : "Thành viên");

function writeCouncil(w: PdfWriter, heading: string, members: Member[]) {
  w.paragraph(heading, { size: 13, style: "bold", spaceAfter: 2 });
  for (const [i, m] of members.entries()) {
    w.paragraph(`- Ông/Bà ${m.name}, ${m.title}: ${councilLabel(i)}`, { size: 13, indent: mm(6) });
  }
  w.y -= 4;
}

export type InventoryPdfInput = {
  org: OrgInfo;
  code: string;
  title: string;
  countDate: Date;
  scope: string;
  council: Member[];
  lines: {
    code: string;
    name: string;
    holder: string;
    cost: string;
    bookValue: string;
    bookStatus: string;
    result: string;
    condition: string;
    discrepancy: string;
  }[];
  summary: { total: number; found: number; damaged: number; missing: number };
};

export async function renderInventoryPdf(input: InventoryPdfInput) {
  const w = await PdfWriter.create({ title: `Biên bản kiểm kê tài sản ${input.code}`, size: A4_LANDSCAPE, margins: LANDSCAPE_MARGINS });
  drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: `Số: ${input.code}`,
    placeDate: formatPlaceDate(input.org.place, input.countDate),
    leftWidth: mm(110),
  });
  drawTitleBlock(w, "Biên bản kiểm kê tài sản", input.title);
  w.paragraph(`Thời điểm kiểm kê: ${formatPlaceDate(input.org.place, input.countDate).split(", ").slice(1).join(", ")}. Phạm vi: ${input.scope}.`, {
    size: 13,
    spaceAfter: 4,
  });
  writeCouncil(w, "Ban kiểm kê gồm:", input.council);
  w.paragraph("Đã kiểm kê tài sản, kết quả như sau:", { size: 13, spaceAfter: 4 });
  const columns = [
    { title: "STT", width: 12, align: "center" as const },
    { title: "Mã tài sản", width: 32 },
    { title: "Tên tài sản", width: 52 },
    { title: "Người giữ theo sổ", width: 40 },
    { title: "Nguyên giá (đ)", width: 28, align: "right" as const },
    { title: "Giá trị còn lại (đ)", width: 28, align: "right" as const },
    { title: "Theo sổ sách", width: 24 },
    { title: "Thực tế", width: 24 },
    { title: "Tình trạng", width: 34 },
    { title: "Chênh lệch", width: 40 },
  ];
  const scale = w.width / columns.reduce((sum, c) => sum + c.width, 0);
  w.table(
    columns.map((c) => ({ ...c, width: c.width * scale })),
    input.lines.map((l, i) => [
      String(i + 1),
      l.code,
      l.name,
      l.holder,
      formatVnd(l.cost),
      formatVnd(l.bookValue),
      l.bookStatus,
      l.result,
      l.condition,
      l.discrepancy,
    ]),
    { size: 10, headerSize: 10 },
  );
  w.y -= 8;
  const { total, found, damaged, missing } = input.summary;
  w.paragraph(
    `Tổng hợp: theo sổ sách ${total} tài sản; thực tế có ${found + damaged} (trong đó ${damaged} hư hỏng); thiếu ${missing}.`,
    { size: 13, spaceAfter: 2 },
  );
  w.paragraph(
    missing + damaged > 0
      ? "Ban kiểm kê đề nghị làm rõ nguyên nhân, trách nhiệm đối với tài sản thiếu, hư hỏng và xử lý theo quy chế quản lý tài sản của công ty."
      : "Tài sản thực tế khớp với sổ sách.",
    { size: 13, align: "justify", spaceAfter: 2 },
  );
  w.paragraph("Biên bản được lập dưới dạng thông điệp dữ liệu và được các thành viên Ban kiểm kê ký số.", {
    size: 13,
    spaceAfter: 8,
  });
  drawSignatureGrid(w, input.council.map((m, i) => ({ label: councilLabel(i), name: m.name })));
  return w.save();
}

export type DisposalPdfInput = {
  org: OrgInfo;
  code: string;
  createdAt: Date;
  council: Member[];
  asset: { code: string; name: string; serial: string | null; category: string; startDate: string; cost: string; usefulLifeMonths: number };
  accumulated: string;
  residual: string;
  reason: string;
  method: string;
};

export async function renderDisposalPdf(input: DisposalPdfInput) {
  const w = await PdfWriter.create({ title: `Biên bản thanh lý tài sản ${input.code}` });
  drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: `Số: ${input.code}`,
    placeDate: formatPlaceDate(input.org.place, input.createdAt),
  });
  drawTitleBlock(w, "Biên bản thanh lý tài sản cố định");
  writeCouncil(w, "I. Ban thanh lý tài sản cố định gồm:", input.council);
  w.paragraph("II. Tiến hành thanh lý tài sản cố định:", { size: 13, style: "bold", spaceAfter: 2 });
  const a = input.asset;
  for (const line of [
    `- Tên tài sản: ${a.name}; mã tài sản: ${a.code}${a.serial ? `; số serial: ${a.serial}` : ""}`,
    `- Nhóm tài sản: ${a.category}; ngày đưa vào sử dụng: ${a.startDate.split("-").reverse().join("/")}; thời gian sử dụng: ${a.usefulLifeMonths} tháng`,
    `- Nguyên giá: ${formatVnd(a.cost)}`,
    `- Giá trị hao mòn đã trích đến thời điểm thanh lý: ${formatVnd(input.accumulated)}`,
    `- Giá trị còn lại: ${formatVnd(input.residual)}`,
    `- Lý do thanh lý: ${input.reason}`,
    `- Hình thức thanh lý đề xuất: ${input.method}`,
  ]) {
    w.paragraph(line, { size: 13, indent: mm(6) });
  }
  w.y -= 4;
  w.paragraph("III. Kết luận của Ban thanh lý:", { size: 13, style: "bold", spaceAfter: 2 });
  w.paragraph(
    `Tài sản trên không còn đáp ứng yêu cầu sử dụng. Ban thanh lý đề nghị người đứng đầu công ty quyết định thanh lý theo hình thức "${input.method}". Giá trị thu hồi và chi phí thanh lý được ghi nhận theo quyết định thanh lý.`,
    { size: 13, align: "justify", spaceAfter: 2 },
  );
  w.paragraph("Biên bản được lập dưới dạng thông điệp dữ liệu và được các thành viên Ban thanh lý ký số.", {
    size: 13,
    spaceAfter: 8,
  });
  drawSignatureGrid(w, input.council.map((m, i) => ({ label: councilLabel(i), name: m.name })));
  return w.save();
}
