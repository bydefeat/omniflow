import type { OrgInfo } from "@/modules/documents/documents.template";
import { formatVnd } from "@/shared/libs/money.lib";
import { drawNd30Header, drawTitleBlock, formatPlaceDate, mm, PdfWriter } from "@/shared/libs/pdf.lib";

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
