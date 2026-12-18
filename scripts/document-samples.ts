import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { DocumentKind } from "@/modules/documents/documents.constant";
import type { DocumentContent } from "@/modules/documents/documents.schema";
import {
  drafterMark,
  formatSymbol,
  numberLine,
  signerLines,
  symbolSuffix,
} from "@/modules/documents/documents.service";
import {
  type OrgInfo,
  type OutgoingRenderInput,
  renderIncomingSlip,
  renderOutgoing,
  renderRegister,
} from "@/modules/documents/documents.template";
import { fillTextFields, formatPlaceDate } from "@/shared/libs/pdf.lib";

const org: OrgInfo = {
  parentName: "Tập đoàn Công nghệ Defeat",
  name: "Công ty Cổ phần OmniFlow",
  abbreviation: "OMF",
  place: "Hà Nội",
  address: "Số 1 Đại Cồ Việt, phường Bạch Mai, Hà Nội",
  phone: "024 3868 0000",
  email: "vanthu@omniflow.local",
  website: "omniflow.defeat.vn",
};

const issuedAt = new Date("2026-02-05T09:30:00+07:00");
const out = path.join(process.cwd(), "docs", "samples");

function base(kind: DocumentKind, unit: string, overrides: Partial<OutgoingRenderInput>): OutgoingRenderInput {
  return {
    kind,
    org,
    subject: "",
    urgency: "NORMAL",
    recipients: [],
    content: {},
    receivers: ["Như trên", "Ban Giám đốc"],
    archiveLine: `Lưu: VT, ${unit}`,
    drafterMark: drafterMark("Võ Hoàng Nam", 2),
    signerLines: signerLines("DIRECT", null, "Tổng giám đốc"),
    signerName: "Trần Minh Quân",
    numberText: numberLine(null, symbolSuffix(kind, org.abbreviation, unit)),
    placeDate: formatPlaceDate(org.place, null),
    verify: { code: "OF-2026-SAMPLE01", url: "https://omniflow.defeat.vn/verify/OF-2026-SAMPLE01" },
    draft: false,
    ...overrides,
  };
}

async function issued(name: string, input: OutgoingRenderInput, number: number, unit: string) {
  const { bytes, slots } = await renderOutgoing(input);
  await writeFile(path.join(out, `${name}.draft.pdf`), bytes);
  const filled = await fillTextFields(
    bytes,
    {
      so_ky_hieu: `Số: ${formatSymbol(number, input.kind, org.abbreviation, unit)}`,
      ngay_ban_hanh: formatPlaceDate(org.place, issuedAt),
    },
    { ngay_ban_hanh: "italic" },
  );
  await writeFile(path.join(out, `${name}.pdf`), filled);
  console.info(name, JSON.stringify(slots.map((s) => ({ name: s.name, page: s.page, rect: s.rect.map(Math.round) }))));
}

const procurement: DocumentContent = {
  payment: {
    requesterName: "Võ Hoàng Nam",
    department: "Công nghệ thông tin",
    requestCode: "REQ-2026-000123",
    purpose: "Thanh toán chi phí mua sắm thiết bị phục vụ dự án chuyển đổi số văn phòng.",
    info: [
      ["Nhà cung cấp", "Công ty TNHH Thiết bị số An Phát"],
      ["Hình thức thanh toán", "Chuyển khoản"],
    ],
    items: [
      { name: "Máy tính xách tay Dell Latitude 5450, Core Ultra 7, 16GB RAM", unit: "Chiếc", quantity: "2.00", unitPrice: "28500000", amount: "57000000", vatRate: "10", vatAmount: "5700000" },
      { name: "Màn hình Dell 27 inch P2725H", unit: "Chiếc", quantity: "2.00", unitPrice: "6200000", amount: "12400000", vatRate: "10", vatAmount: "1240000" },
      { name: "Phần mềm diệt virus bản quyền 1 năm", unit: "Bộ", quantity: "5.00", unitPrice: "450000", amount: "2250000", vatRate: "KCT", vatAmount: "0" },
    ],
    subtotal: "71650000",
    vatTotal: "6940000",
    total: "78590000",
    attachments: ["bao-gia-an-phat.pdf", "hoa-don-0001234.pdf", "bien-ban-giao-nhan.pdf"],
    approvals: [
      { slotName: "step-1", title: "Trưởng phòng IT", name: "Phạm Đức Anh", decidedAt: "03/02/2026 10:15", note: null },
      { slotName: "step-2", title: "Kế toán kiểm tra chứng từ", name: "Ngô Thị Lan", decidedAt: "04/02/2026 08:40", note: "Đủ chứng từ" },
      { slotName: "step-3", title: "Giám đốc tài chính", name: "Lê Thu Hà", decidedAt: "04/02/2026 14:05", note: null },
      { slotName: "signer", title: "Tổng giám đốc", name: "Trần Minh Quân", decidedAt: "05/02/2026 09:20", note: null },
    ],
  },
};

async function main() {
  await mkdir(out, { recursive: true });

  await issued(
    "cong-van",
    base("CONG_VAN", "KT", {
      subject: "đề nghị cung cấp hóa đơn điện tử tháng 01/2026",
      urgency: "KHAN",
      recipients: ["Công ty TNHH Thiết bị số An Phát"],
      receivers: ["Như trên", "Phòng Công nghệ thông tin"],
      archiveLine: "Lưu: VT, KT",
      signerLines: signerLines("KT", "Tổng giám đốc", "Phó Tổng giám đốc"),
      signerName: "Lê Thu Hà",
      content: {
        paragraphs: [
          "Căn cứ Hợp đồng mua bán số 15/2026/HĐMB ngày 10/01/2026 giữa Công ty Cổ phần OmniFlow và Công ty TNHH Thiết bị số An Phát về việc cung cấp thiết bị công nghệ thông tin, Công ty Cổ phần OmniFlow đã nhận đủ hàng hóa theo Biên bản giao nhận ngày 25/01/2026.",
          "Để hoàn tất thủ tục thanh toán theo quy định tại Thông tư số 99/2025/TT-BTC và Nghị định số 123/2020/NĐ-CP về hóa đơn, chứng từ, Công ty Cổ phần OmniFlow đề nghị Quý Công ty xuất hóa đơn điện tử giá trị gia tăng cho lô hàng nêu trên và gửi về địa chỉ thư điện tử ketoan@omniflow.local trước ngày 10/02/2026.",
          "Công ty Cổ phần OmniFlow trân trọng cảm ơn sự hợp tác của Quý Công ty./.",
        ],
      },
    }),
    27,
    "KT",
  );

  await issued(
    "to-trinh",
    base("TO_TRINH", "IT", {
      subject: "Về việc phê duyệt chủ trương mua sắm thiết bị công nghệ thông tin năm 2026",
      recipients: ["Tổng giám đốc Công ty Cổ phần OmniFlow"],
      receivers: ["Như trên", "Phòng Kế toán"],
      archiveLine: "Lưu: VT, IT",
      signerLines: signerLines("DIRECT", null, "Trưởng phòng Công nghệ thông tin"),
      signerName: "Phạm Đức Anh",
      content: {
        bases: [
          "Căn cứ Kế hoạch chuyển đổi số năm 2026 của Công ty Cổ phần OmniFlow",
          "Căn cứ Quy chế mua sắm tài sản nội bộ ban hành kèm theo Quyết định số 02/QĐ-OMF ngày 02/01/2026",
        ],
        paragraphs: [
          "Hiện nay phòng Công nghệ thông tin có 05 máy tính đã sử dụng trên 06 năm, cấu hình không đáp ứng yêu cầu vận hành hệ thống quản lý văn bản và phê duyệt điện tử. Trong quý I/2026 đã ghi nhận 14 sự cố hỏng phần cứng làm gián đoạn công việc.",
          "Phòng Công nghệ thông tin kính trình Tổng giám đốc xem xét, phê duyệt chủ trương mua sắm 02 máy tính xách tay, 02 màn hình và 05 bản quyền phần mềm diệt virus với tổng kinh phí dự kiến 78.590.000 đồng (Bảy mươi tám triệu năm trăm chín mươi nghìn đồng), nguồn kinh phí từ ngân sách hoạt động năm 2026 của phòng.",
          "Kính trình Tổng giám đốc xem xét, quyết định./.",
        ],
      },
    }),
    5,
    "IT",
  );

  await issued(
    "quyet-dinh",
    base("QUYET_DINH", "IT", {
      subject: "Về việc phê duyệt mua sắm thiết bị công nghệ thông tin cho phòng Công nghệ thông tin",
      receivers: ["Như Điều 3", "Ban Giám đốc"],
      archiveLine: "Lưu: VT, IT",
      content: {
        authority: "Tổng giám đốc Công ty Cổ phần OmniFlow",
        bases: [
          "Căn cứ Luật Doanh nghiệp ngày 17 tháng 6 năm 2020",
          "Căn cứ Điều lệ tổ chức và hoạt động của Công ty Cổ phần OmniFlow",
          "Xét Tờ trình số 05/TTr-OMF ngày 03/02/2026 của phòng Công nghệ thông tin",
        ],
        articles: [
          "Phê duyệt mua sắm thiết bị công nghệ thông tin cho phòng Công nghệ thông tin với tổng giá trị 78.590.000 đồng (Bảy mươi tám triệu năm trăm chín mươi nghìn đồng), danh mục chi tiết theo Giấy đề nghị thanh toán số 03/ĐNTT-OMF.",
          "Phòng Công nghệ thông tin chủ trì, phối hợp với phòng Kế toán tổ chức mua sắm, nghiệm thu và thanh toán theo đúng quy định.",
          "Quyết định này có hiệu lực kể từ ngày ký. Trưởng phòng Công nghệ thông tin, Kế toán trưởng và các cá nhân có liên quan chịu trách nhiệm thi hành Quyết định này./.",
        ],
      },
    }),
    12,
    "IT",
  );

  await issued(
    "thong-bao",
    base("THONG_BAO", "BGD", {
      subject: "Về lịch nghỉ Tết Nguyên đán Bính Ngọ năm 2026",
      receivers: ["Các phòng, ban", "Toàn thể người lao động"],
      archiveLine: "Lưu: VT, BGD",
      content: {
        paragraphs: [
          "Thực hiện quy định của Bộ luật Lao động năm 2019 về nghỉ lễ, tết, Công ty Cổ phần OmniFlow thông báo lịch nghỉ Tết Nguyên đán Bính Ngọ năm 2026 như sau: người lao động được nghỉ từ thứ Hai ngày 16/02/2026 đến hết thứ Hai ngày 23/02/2026; đi làm trở lại từ thứ Ba ngày 24/02/2026.",
          "Các phòng, ban bố trí người trực, bảo đảm an toàn tài sản và hệ thống thông tin trong thời gian nghỉ./.",
        ],
      },
    }),
    8,
    "BGD",
  );

  await issued(
    "giay-nghi-phep",
    base("GIAY_NGHI_PHEP", "IT", {
      subject: "Cấp giấy nghỉ phép",
      receivers: ["Ông (bà) Võ Hoàng Nam", "Phòng Kế toán"],
      archiveLine: "Lưu: VT, IT",
      signerLines: signerLines("TUQ", "Trưởng phòng", "Phó trưởng phòng"),
      signerName: "Huỳnh Gia Bảo",
      content: {
        leave: {
          applicantName: "Võ Hoàng Nam",
          position: "Nhân viên",
          department: "Phòng Công nghệ thông tin",
          leaveKind: "Nghỉ phép năm",
          place: "Thành phố Huế",
          from: "09/02/2026",
          to: "13/02/2026",
          handover: "Lý Thanh Tâm",
          requestCode: "REQ-2026-000118",
          requestDate: "02/02/2026",
        },
      },
    }),
    3,
    "IT",
  );

  await issued(
    "giay-de-nghi-thanh-toan",
    base("GIAY_DE_NGHI_THANH_TOAN", "IT", {
      subject: "Thanh toán mua sắm thiết bị",
      recipients: ["Tổng giám đốc Công ty Cổ phần OmniFlow"],
      content: procurement,
    }),
    3,
    "IT",
  );

  const printed = "In từ OmniFlow lúc 18/12/2026 10:30 bởi Văn thư Nguyễn Thị Vân";
  await writeFile(
    path.join(out, "so-van-ban-di.pdf"),
    await renderRegister({
      direction: "OUT",
      org,
      year: 2026,
      registerName: "Sổ văn bản đi",
      registerCode: "VBDI",
      rangeText: "Từ số 01 đến số 03; từ ngày 03/02/2026 đến ngày 05/02/2026",
      printedText: printed,
      rows: [
        ["05/TTr-OMF", "03/02/2026", "Tờ trình về việc phê duyệt chủ trương mua sắm thiết bị công nghệ thông tin năm 2026", "Phạm Đức Anh", "Tổng giám đốc", "VT, IT", "02", "03/02/2026", "", ""],
        ["12/QĐ-OMF", "05/02/2026", "Quyết định về việc phê duyệt mua sắm thiết bị công nghệ thông tin", "Trần Minh Quân", "Phòng IT; Phòng Kế toán", "VT, IT", "03", "05/02/2026", "", ""],
        ["27/OMF-KT", "05/02/2026", "Công văn V/v đề nghị cung cấp hóa đơn điện tử tháng 01/2026", "Lê Thu Hà", "Công ty TNHH Thiết bị số An Phát", "VT, KT", "02", "05/02/2026", "", "Khẩn"],
      ],
    }),
  );
  await writeFile(
    path.join(out, "so-van-ban-den.pdf"),
    await renderRegister({
      direction: "IN",
      org,
      year: 2026,
      registerName: "Sổ văn bản đến",
      registerCode: "VBDEN",
      rangeText: "Từ số 01 đến số 02; từ ngày 06/02/2026 đến ngày 09/02/2026",
      printedText: printed,
      rows: [
        ["06/02/2026", "01", "Cục Thuế thành phố Hà Nội", "1520/CTHN-TTHT", "04/02/2026", "Công văn V/v hướng dẫn quyết toán thuế thu nhập cá nhân năm 2025", "Phòng Kế toán (chủ trì); Phòng IT (phối hợp)", "06/02/2026", "", "Hạn 11/02/2026"],
        ["09/02/2026", "02", "Công ty TNHH Thiết bị số An Phát", "45/AP-KD", "08/02/2026", "Công văn V/v gửi hóa đơn điện tử và biên bản bàn giao", "Phòng Kế toán", "09/02/2026", "", ""],
      ],
    }),
  );
  await writeFile(
    path.join(out, "phieu-giai-quyet-van-ban-den.pdf"),
    await renderIncomingSlip({
      org,
      arrivalNumber: "01",
      receivedAt: "06/02/2026",
      documentLine: "Công văn số 1520/CTHN-TTHT ngày 04/02/2026 của Cục Thuế thành phố Hà Nội",
      subject: "V/v hướng dẫn quyết toán thuế thu nhập cá nhân năm 2025",
      urgency: "KHAN",
      leaderName: "Trần Minh Quân",
      directive: "Giao phòng Kế toán chủ trì rà soát, lập hồ sơ quyết toán thuế TNCN năm 2025 đúng hạn; phòng IT phối hợp trích xuất dữ liệu lương.",
      directedAt: "06/02/2026 14:20",
      lead: "Phòng Kế toán",
      coordinators: ["Phòng Công nghệ thông tin"],
      informed: ["Lê Thu Hà"],
      deadline: "11/02/2026",
      unitOpinions: ["07/02/2026 08:30 – Lê Thu Hà: Giao chị Ngô Thị Lan trực tiếp thực hiện."],
      handlerOpinions: ["09/02/2026 16:00 – Ngô Thị Lan: Đã lập xong tờ khai 05/QTT-TNCN, đề nghị phát hành công văn trả lời."],
      result: "Đã nộp hồ sơ quyết toán ngày 10/02/2026, trả lời bằng Công văn số 28/OMF-KT.",
      printedText: printed,
    }),
  );
  process.exit(0);
}

void main();
