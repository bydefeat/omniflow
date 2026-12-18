import type { OrgInfo } from "@/modules/documents/documents.template";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";
import { drawNd30Header, drawTitleBlock, formatPlaceDate, mm, PdfWriter } from "@/shared/libs/pdf.lib";

export type DispatchPdfInput = {
  org: OrgInfo;
  code: string;
  dispatchedAt: Date;
  dispatcher: string;
  requestCode: string | null;
  requester: { name: string; department: string | null };
  vehicle: { name: string; plate: string; seats: number };
  driver: { name: string; phone: string | null };
  title: string;
  destination: string | null;
  attendees: number;
  startsAt: Date;
  endsAt: Date;
  note: string | null;
  log: {
    odometerStart: number;
    odometerEnd: number;
    actualStart: Date;
    actualEnd: Date;
    fuelCost: string;
    tollCost: string;
  } | null;
};

export async function renderDispatchPdf(input: DispatchPdfInput) {
  const w = await PdfWriter.create({ title: `Lệnh điều xe ${input.code}` });
  drawNd30Header(w, {
    parentOrg: input.org.parentName,
    org: input.org.name,
    numberText: `Số: ${input.code}`,
    placeDate: formatPlaceDate(input.org.place, input.dispatchedAt),
  });
  drawTitleBlock(w, "Lệnh điều xe");
  const line = (label: string, value: string) =>
    w.paragraph([{ text: `${label}: `, style: "bold" }, { text: value }], { size: 13, spaceAfter: 3 });
  if (input.requestCode) {
    w.paragraph(`Căn cứ Đề nghị sử dụng xe số ${input.requestCode} đã được phê duyệt trên OmniFlow,`, { size: 13, spaceAfter: 6 });
  }
  w.paragraph("Điều động xe và lái xe phục vụ công tác như sau:", { size: 13, spaceAfter: 6 });
  line("Xe", `${input.vehicle.name}, biển số ${input.vehicle.plate}, ${input.vehicle.seats} chỗ`);
  line("Lái xe", input.driver.phone ? `${input.driver.name}, điện thoại ${input.driver.phone}` : input.driver.name);
  line("Người sử dụng xe", input.requester.department ? `${input.requester.name}, ${input.requester.department}` : input.requester.name);
  line("Nội dung công tác", input.title);
  line("Nơi đến", input.destination ?? "");
  line("Số người đi", String(input.attendees));
  line("Thời gian", `từ ${formatDateTime(input.startsAt)} đến ${formatDateTime(input.endsAt)}`);
  if (input.note) line("Ghi chú", input.note);
  w.y -= 6;
  w.paragraph("Nhật trình chuyến xe:", { size: 13, style: "bold", spaceAfter: 4 });
  const log = input.log;
  const half = (w.width - mm(50)) / 2;
  w.table(
    [
      { title: "", width: mm(50) },
      { title: "Khi đi", width: half, align: "center" },
      { title: "Khi về", width: half, align: "center" },
    ],
    [
      ["Giờ thực tế", log ? formatDateTime(log.actualStart) : "", log ? formatDateTime(log.actualEnd) : ""],
      ["Số công-tơ-mét (km)", log ? log.odometerStart.toLocaleString("vi-VN") : "", log ? log.odometerEnd.toLocaleString("vi-VN") : ""],
    ],
    { size: 12, headerSize: 12 },
  );
  w.y -= 4;
  line("Quãng đường", log ? `${(log.odometerEnd - log.odometerStart).toLocaleString("vi-VN")} km` : "");
  line("Nhiên liệu", log ? formatVnd(log.fuelCost) : "");
  line("Phí cầu đường, bến bãi", log ? formatVnd(log.tollCost) : "");
  w.y -= 10;
  w.ensureSpace(mm(45));
  const top = w.y;
  const columns = [
    ["NGƯỜI SỬ DỤNG XE", input.requester.name],
    ["LÁI XE", input.driver.name],
    ["NGƯỜI ĐIỀU XE", input.dispatcher],
  ] as const;
  columns.forEach(([label, name], i) => {
    const cx = w.left + (w.width * (2 * i + 1)) / 6;
    w.centerText(label, cx, top - 13, "bold", 12);
    w.centerText("(Ký, ghi rõ họ tên)", cx, top - 27, "italic", 11);
    w.centerText(name, cx, top - mm(38), "bold", 12);
  });
  w.y = top - mm(42);
  return w.save();
}
