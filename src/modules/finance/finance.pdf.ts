import { readFile } from "node:fs/promises";
import path from "node:path";

import fontkit from "@cantoo/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "@cantoo/pdf-lib";
import { alias } from "drizzle-orm/pg-core";
import { eq } from "drizzle-orm";

import { getOrganization } from "@/modules/documents/documents.service";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd, readVndOnVoucher } from "@/shared/libs/money.lib";

import { ORGANIZATION, POSTING_SIDE_LABELS, REGIME_LABELS, voucherLegalBasis } from "./finance.constant";
import { contentSeals, voucherContentHash } from "./finance.journal";
import { decryptAccountForPrint } from "./finance.operations";
import { paymentVouchers, spendingAuthorizations } from "./finance.schema";
import { maskAccount, vnDate } from "./finance.service";

const MM = 72 / 25.4;
const mm = (v: number) => v * MM;
const PAGE: [number, number] = [mm(210), mm(297)];
const LEFT = mm(15);
const RIGHT = PAGE[0] - mm(15);
const FONT_DIR = path.join(process.cwd(), "src", "shared", "assets", "fonts");
let fontBytes: Promise<[Buffer, Buffer]> | undefined;

type Fonts = { regular: PDFFont; bold: PDFFont };

async function fonts(doc: PDFDocument): Promise<Fonts> {
  doc.registerFontkit(fontkit);
  fontBytes ??= Promise.all([readFile(path.join(FONT_DIR, "Tinos-Regular.ttf")), readFile(path.join(FONT_DIR, "Tinos-Bold.ttf"))]);
  const [regular, bold] = await fontBytes;
  return { regular: await doc.embedFont(regular, { subset: true }), bold: await doc.embedFont(bold, { subset: true }) };
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

class Writer {
  y = PAGE[1] - mm(15);
  constructor(
    readonly page: PDFPage,
    readonly f: Fonts,
  ) {}

  text(text: string, x: number, size = 11, bold = false) {
    this.page.drawText(text, { x, y: this.y, size, font: bold ? this.f.bold : this.f.regular });
  }

  center(text: string, cx: number, size = 11, bold = false) {
    const font = bold ? this.f.bold : this.f.regular;
    this.page.drawText(text, { x: cx - font.widthOfTextAtSize(text, size) / 2, y: this.y, size, font });
  }

  field(label: string, value: string, size = 11) {
    const lw = this.f.regular.widthOfTextAtSize(label + " ", size);
    const lines = wrap(value, this.f.bold, size, RIGHT - LEFT - lw);
    this.text(label, LEFT, size);
    lines.forEach((line, i) => {
      if (i > 0) this.down(size + 4);
      this.text(line, LEFT + lw, size, true);
    });
    this.down(size + 7);
  }

  down(by: number) {
    this.y -= by;
  }
}

const vnDateWords = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `Ngày ${d} tháng ${m} năm ${y}`;
};

export async function renderVoucherPdf(voucherId: string, options: { printedBy: string; showFullAccount?: boolean }) {
  const preparer = alias(user, "preparer");
  const chief = alias(user, "chief");
  const director = alias(user, "director");
  const cashier = alias(user, "cashier");
  const chiefAuth = alias(spendingAuthorizations, "chief_auth");
  const directorAuth = alias(spendingAuthorizations, "director_auth");
  const reversed = alias(paymentVouchers, "reversed");
  const [row] = await db
    .select({
      v: paymentVouchers,
      requestCode: requests.code,
      preparer: preparer.name,
      chief: chief.name,
      director: director.name,
      cashier: cashier.name,
      chiefAuthNo: chiefAuth.documentNo,
      directorAuthNo: directorAuth.documentNo,
      reversedCode: reversed.code,
    })
    .from(paymentVouchers)
    .innerJoin(requests, eq(requests.id, paymentVouchers.requestId))
    .innerJoin(preparer, eq(preparer.id, paymentVouchers.preparedById))
    .leftJoin(chief, eq(chief.id, paymentVouchers.chiefSignedById))
    .leftJoin(director, eq(director.id, paymentVouchers.directorSignedById))
    .leftJoin(cashier, eq(cashier.id, paymentVouchers.confirmedById))
    .leftJoin(chiefAuth, eq(chiefAuth.id, paymentVouchers.chiefAuthorizationId))
    .leftJoin(directorAuth, eq(directorAuth.id, paymentVouchers.directorAuthorizationId))
    .leftJoin(reversed, eq(reversed.id, paymentVouchers.reversesId))
    .where(eq(paymentVouchers.id, voucherId));
  if (!row) return null;
  const v = row.v;

  const doc = await PDFDocument.create();
  doc.setTitle(`${v.code} - ${v.payeeName}`);
  doc.setCreator("OmniFlow");
  const contentHash = voucherContentHash(v);
  const seals = contentSeals(contentHash, [
    { slot: "KTT", hash: v.chiefContentHash },
    { slot: "GĐ", hash: v.directorContentHash },
  ]);
  doc.setSubject(`SHA-256 nội dung phiếu: ${contentHash}`);
  doc.setKeywords([`content-sha256:${contentHash}`, ...seals.map((s) => `signed-sha256-${s.slot}:${s.hash}`)]);
  const page = doc.addPage(PAGE);
  const f = await fonts(doc);
  const w = new Writer(page, f);
  const mid = (LEFT + RIGHT) / 2;
  const regime = v.accountingRegime === "TT133" ? "TT133" : "TT99";
  const org = await getOrganization(db);

  w.text(`Đơn vị: ${org.name.toUpperCase()}`, LEFT, 10, true);
  w.center("Mẫu số 02 - TT", RIGHT - mm(40), 10, true);
  w.down(13);
  w.text(`Địa chỉ: ${org.address ?? ORGANIZATION.address}`, LEFT, 9);
  w.down(11);
  w.text(`Mã số thuế: ${ORGANIZATION.taxCode}`, LEFT, 9);
  w.center(`(Theo ${REGIME_LABELS[regime].replace(" của Bộ Tài chính", "")})`, RIGHT - mm(40), 8);
  w.down(30);

  const title = v.kind === "REVERSAL" ? "PHIẾU HỦY CHI" : "PHIẾU CHI";
  w.center(title, mid, 16, true);
  w.text(`Số: ${v.code}`, RIGHT - mm(45), 10);
  w.down(16);
  w.center(vnDateWords(vnDate(v.confirmedAt ?? v.preparedAt)), mid, 11);
  const postingRows = v.postings?.length
    ? (["DEBIT", "CREDIT"] as const).flatMap((side) =>
        v.postings!.filter((l) => l.side === side).map((l) => `${POSTING_SIDE_LABELS[side]} ${l.account}: ${formatVnd(l.amount)}`),
      )
    : ["Nợ: ................", "Có: ................"];
  for (const line of postingRows) {
    w.text(line, RIGHT - mm(45), 9);
    w.down(12);
  }
  w.down(10);

  w.field("Họ và tên người nhận tiền:", v.payeeName);
  if (v.payeeAddress) w.field("Địa chỉ:", v.payeeAddress);
  w.field("Lý do chi:", `${v.description} (đơn ${row.requestCode})${row.reversedCode ? `; đảo phiếu ${row.reversedCode}` : ""}`);
  w.field("Số tiền:", `${formatVnd(v.amount)}`);
  w.field("(Viết bằng chữ):", readVndOnVoucher(v.amount));
  if (v.pitWithholdingAmount) {
    w.field("Thuế TNCN khấu trừ dự kiến:", `${formatVnd(v.pitWithholdingAmount)} (kế toán xác nhận khi quyết toán thuế)`);
  }
  if (v.method === "TRANSFER") {
    const account = options.showFullAccount ? decryptAccountForPrint(v.bankAccountNoEncrypted) : maskAccount(v.bankAccountLast4);
    w.field("Người thụ hưởng:", `${v.beneficiaryName ?? ""} – TK ${account ?? ""} – ${v.bankName ?? ""}`);
    if (v.bankReference) w.field("Số UNC / mã giao dịch ngân hàng:", v.bankReference);
  }
  w.field("Kèm theo:", `${v.attachedDocuments} chứng từ gốc`);
  w.down(6);
  w.center(vnDateWords(vnDate(v.confirmedAt ?? v.preparedAt)), RIGHT - mm(30), 10);
  w.down(16);

  const cols = [
    { title: "Giám đốc", note: "(Ký, họ tên, đóng dấu)", name: row.director, at: v.directorSignedAt, auth: row.directorAuthNo, prefix: "TUQ. GIÁM ĐỐC", method: v.directorSignMethod },
    { title: "Kế toán trưởng", note: "(Ký, họ tên)", name: row.chief, at: v.chiefSignedAt, auth: row.chiefAuthNo, prefix: "KT. KẾ TOÁN TRƯỞNG", method: v.chiefSignMethod },
    { title: "Thủ quỹ", note: "(Ký, họ tên)", name: row.cashier, at: v.confirmedAt, auth: null, prefix: "" },
    { title: "Người lập phiếu", note: "(Ký, họ tên)", name: row.preparer, at: v.preparedAt, auth: null, prefix: "" },
    { title: "Người nhận tiền", note: "(Ký, họ tên)", name: null, at: null, auth: null, prefix: "" },
  ];
  const colWidth = (RIGHT - LEFT) / cols.length;
  const top = w.y;
  cols.forEach((c, i) => {
    const cx = LEFT + colWidth * i + colWidth / 2;
    w.y = top;
    if (c.auth) {
      w.center(c.prefix, cx, 8, true);
      w.down(11);
    }
    w.center(c.title, cx, 10, true);
    w.down(12);
    w.center(c.note, cx, 8);
    w.down(14);
    if (c.name && c.at) {
      w.center(c.method === "PIN" ? "Đã ký bằng chứng thư số" : c.method === "PASSWORD" ? "Đã ký (xác nhận mật khẩu)" : "Đã ký trên hệ thống", cx, 8);
      w.down(10);
      w.center(formatDateTime(c.at), cx, 8);
      if (c.auth) {
        w.down(10);
        w.center(`UQ số ${c.auth}`, cx, 8);
      }
    }
    w.y = top - mm(32);
    if (c.name) w.center(c.name, cx, 10, true);
  });
  w.y = top - mm(42);

  w.field("Đã nhận đủ số tiền (viết bằng chữ):", ".................................................................................................");
  if (v.status !== "CONFIRMED") {
    const stamp = v.status === "VOIDED" ? `ĐÃ HỦY: ${v.voidReason ?? ""}` : "CHƯA CHI – CHỈ ĐỂ KÝ DUYỆT";
    page.drawText(stamp, { x: LEFT + mm(10), y: mm(120), size: 26, font: f.bold, color: rgb(0.85, 0.1, 0.1), opacity: 0.35 });
  }

  const footer = [
    voucherLegalBasis("02-TT", regime, v.accountingPolicyRef ?? ""),
    ...(seals.length
      ? [
          `Dấu nội dung đã ký (SHA-256): ${seals.map((s) => `${s.slot} ${s.prefix}… ${s.intact ? "khớp" : "KHÔNG KHỚP"}`).join("; ")} – ${seals.every((s) => s.intact) ? "nội dung không đổi kể từ khi ký" : "NỘI DUNG ĐÃ KHÁC LÚC KÝ"}.`,
        ]
      : []),
    `Bản chuyển đổi từ chứng từ điện tử ${v.code} trên hệ thống OmniFlow. Người in: ${options.printedBy}, lúc ${formatDateTime(new Date())}.`,
  ];
  let fy = mm(18);
  for (const line of footer.flatMap((t) => wrap(t, f.regular, 8, RIGHT - LEFT)).reverse()) {
    page.drawText(line, { x: LEFT, y: fy, size: 8, font: f.regular, color: rgb(0.3, 0.3, 0.3) });
    fy += 10;
  }
  return doc.save();
}
