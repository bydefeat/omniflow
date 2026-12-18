export const FINANCE_ROLES = ["accountant", "chief_accountant", "cashier", "cfo", "ceo"] as const;
export const VOUCHER_PREPARER_ROLES = ["accountant", "chief_accountant"] as const;
export const SENSITIVE_DATA_ROLES = ["accountant", "chief_accountant", "cashier"] as const;
export const BUDGET_ADMIN_ROLES = ["admin", "cfo", "chief_accountant"] as const;

export const EDITABLE_STATUSES = ["DRAFT", "NEEDS_INFO", "RETURNED"];
export const IN_REVIEW_STATUSES = ["PENDING", "IN_REVIEW"];
export const APPROVED_STATUSES = ["APPROVED", "COMPLETED"];
export const VOIDING_CLOSE_REASONS = ["REJECTED", "CANCELLED"];
export const LINK_ACTIVE_STATUSES = ["IN_REVIEW", "RETURNED", "APPROVED", "COMPLETED"] as const;
export const PURCHASER_ROLE = "purchaser";

export const FINANCE_KIND_LABELS = {
  PAYMENT: "Đề nghị thanh toán",
  PURCHASE: "Mua sắm",
  ADVANCE: "Tạm ứng",
  SETTLEMENT: "Thanh toán hoàn ứng",
} as const;

export type FinanceKind = keyof typeof FINANCE_KIND_LABELS;

export const OVER_BUDGET_POLICY_LABELS = {
  BLOCK: "Chặn nộp khi vượt ngân sách",
  REQUIRE_CEO: "Cho nộp, thêm bước Tổng giám đốc duyệt",
} as const;

export const PAYMENT_STATUS_META = {
  UNPAID: { label: "Chưa chi", color: "default" },
  PARTIALLY_PAID: { label: "Chi một phần", color: "processing" },
  PAID: { label: "Đã chi đủ", color: "success" },
  NOT_REQUIRED: { label: "Không phải chi", color: "default" },
} as const;

export const VOUCHER_STATUS_META = {
  DRAFT: { label: "Chờ ký duyệt", color: "warning" },
  APPROVED: { label: "Đủ chữ ký, chờ chi", color: "processing" },
  CONFIRMED: { label: "Đã chi", color: "success" },
  VOIDED: { label: "Đã hủy", color: "default" },
} as const;

export const VOUCHER_METHOD_LABELS = { CASH: "Tiền mặt (phiếu chi)", TRANSFER: "Chuyển khoản (ủy nhiệm chi)" } as const;
export const VOUCHER_SERIES = { CASH: "PC", TRANSFER: "UNC" } as const;
export const PAYEE_TYPE_LABELS = {
  EMPLOYEE: "Người lao động của công ty",
  SUPPLIER: "Nhà cung cấp (tổ chức)",
  INDIVIDUAL: "Cá nhân bên ngoài (vãng lai)",
} as const;

export const VERIFICATION_LABELS = { VALID: "Hợp lệ trên cổng hóa đơn", INVALID: "Không hợp lệ" } as const;

export const INVOICE_RELATION_LABELS = {
  ORIGINAL: "Hóa đơn gốc",
  REPLACEMENT: "Hóa đơn thay thế",
  ADJUSTMENT: "Hóa đơn điều chỉnh",
} as const;

export const SETTLEMENT_OUTCOME_LABELS = {
  PAY_EXTRA: "Công ty chi bù phần chênh",
  REFUND: "Nhân viên nộp lại phần tạm ứng thừa",
  EVEN: "Tất toán, không chênh lệch",
} as const;

export const BUDGET_ENTRY_LABELS = {
  PLAN: "Điều chỉnh dự toán",
  RESERVE: "Giữ chỗ",
  RELEASE: "Trả lại giữ chỗ",
  CONSUME: "Đã chi",
  REFUND: "Thu hồi tạm ứng thừa",
  REVERSAL: "Đảo bút toán chi",
} as const;

export const VAT_RATE_LABELS = { "0": "0%", "5": "5%", "8": "8%", "10": "10%", KCT: "KCT" } as const;

export const INVOICE_PAYMENT_METHOD_LABELS = {
  NON_CASH: "Không dùng tiền mặt (chuyển khoản, thẻ)",
  CASH: "Tiền mặt",
} as const;

export const ORGANIZATION = {
  name: "CÔNG TY CỔ PHẦN OMNIFLOW",
  shortName: "OmniFlow",
  taxCode: "0312345673",
  address: "Số 1 Đại Cồ Việt, phường Bạch Mai, Hà Nội",
} as const;

export type VatRateRule = { rate: "0" | "5" | "8" | "10" | "KCT"; validFrom: string | null; validTo: string | null };

export type FinanceSettings = {
  accountingRegime: "TT99" | "TT133";
  accountingPolicyRef: string;
  nonCashVatThreshold: string;
  nonCashCitThreshold: string;
  blockCashInvoiceAtThreshold: boolean;
  vatRates: VatRateRule[];
  pitCasualThreshold: string;
  pitCasualRatePercent: number;
  advanceBlockIfOutstanding: boolean;
  advanceMaxOpen: number;
  advanceSettlementDays: number;
  retentionVoucherYears: number;
  retentionInternalYears: number;
  bankConsentVersion: string;
};

export type SettingKind = "money" | "int" | "bool" | "regime" | "text" | "vatRates";

export type SettingDefinition = {
  key: keyof FinanceSettings;
  label: string;
  kind: SettingKind;
  defaultValue: FinanceSettings[keyof FinanceSettings];
  legalBasis: string;
  validFrom?: string;
  needsConfirmation?: string;
};

export const FINANCE_SETTING_DEFINITIONS: SettingDefinition[] = [
  {
    key: "accountingRegime",
    label: "Chế độ kế toán áp dụng",
    kind: "regime",
    defaultValue: "TT99",
    legalBasis:
      "TT 99/2025/TT-BTC (doanh nghiệp, hiệu lực 01/01/2026, thay TT 200/2014) hoặc TT 133/2016/TT-BTC (doanh nghiệp nhỏ và vừa)",
  },
  {
    key: "accountingPolicyRef",
    label: "Số, ngày Quy chế hạch toán kế toán (in trên mẫu chứng từ tự thiết kế)",
    kind: "text",
    defaultValue: "",
    legalBasis: "TT 99/2025/TT-BTC Điều 9: doanh nghiệp tự thiết kế mẫu chứng từ phải ban hành quy chế hạch toán",
    needsConfirmation: "Nguyên văn Điều 9 TT 99/2025 chưa đối chiếu bản gốc",
  },
  {
    key: "nonCashVatThreshold",
    label: "Ngưỡng hóa đơn phải thanh toán không dùng tiền mặt để khấu trừ thuế GTGT (đã gồm VAT)",
    kind: "money",
    defaultValue: "5000000",
    legalBasis: "Luật Thuế GTGT 48/2024/QH15 Điều 14 khoản 2 điểm b; Nghị định 181/2025/NĐ-CP Điều 26",
    validFrom: "2025-07-01",
    needsConfirmation: "Nguyên văn NĐ 181/2025 Điều 26 và các nghị định sửa đổi (359/2025, 144/2026) chưa đối chiếu",
  },
  {
    key: "nonCashCitThreshold",
    label: "Ngưỡng khoản chi phải thanh toán không dùng tiền mặt để tính chi phí được trừ thuế TNDN",
    kind: "money",
    defaultValue: "5000000",
    legalBasis: "Nghị định 320/2025/NĐ-CP Điều 9 khoản 1 điểm c (Luật Thuế TNDN 67/2025/QH15)",
    validFrom: "2025-12-15",
    needsConfirmation: "Nguồn thứ cấp (LuatVietnam, RSM); chưa đọc văn bản gốc",
  },
  {
    key: "blockCashInvoiceAtThreshold",
    label: "Chặn nộp đơn có hóa đơn từ ngưỡng mà đã trả người bán bằng tiền mặt (tắt: chỉ cảnh báo và gắn cờ không được trừ)",
    kind: "bool",
    defaultValue: false,
    legalBasis:
      "Pháp luật không cấm trả tiền mặt; hậu quả là không được khấu trừ GTGT và không được tính chi phí được trừ (Luật 48/2024 Điều 14 khoản 1 điểm e)",
  },
  {
    key: "vatRates",
    label: "Bảng thuế suất GTGT theo thời gian hiệu lực",
    kind: "vatRates",
    defaultValue: [
      { rate: "0", validFrom: null, validTo: null },
      { rate: "5", validFrom: null, validTo: null },
      { rate: "10", validFrom: null, validTo: null },
      { rate: "8", validFrom: "2022-02-01", validTo: "2022-12-31" },
      { rate: "8", validFrom: "2023-07-01", validTo: "2026-12-31" },
      { rate: "KCT", validFrom: null, validTo: null },
    ],
    legalBasis: "Luật Thuế GTGT 48/2024/QH15 Điều 9; giảm còn 8% theo NQ 43/2022, 101/2023, 110/2023, 142/2024, 174/2024, 204/2025/QH15 (đến hết 31/12/2026); thuế suất áp theo ngày lập hóa đơn",
    needsConfirmation: "Chưa có văn bản gia hạn mức 8% sang năm 2027; kiểm tra lại sau 31/12/2026",
  },
  {
    key: "pitCasualThreshold",
    label: "Mức chi trả mỗi lần cho cá nhân vãng lai phải khấu trừ thuế TNCN",
    kind: "money",
    defaultValue: "5000000",
    legalBasis: "Nghị định 253/2026/NĐ-CP Điều 50 khoản 2 (hiệu lực 01/7/2026)",
    validFrom: "2026-07-01",
    needsConfirmation: "Nguồn thứ cấp (EY, VCCI)",
  },
  {
    key: "pitCasualRatePercent",
    label: "Tỷ lệ khấu trừ thuế TNCN cá nhân vãng lai (%)",
    kind: "int",
    defaultValue: 10,
    legalBasis: "Nghị định 253/2026/NĐ-CP Điều 50 khoản 2",
  },
  {
    key: "advanceBlockIfOutstanding",
    label: "Chặn tạm ứng mới khi còn khoản tạm ứng quá hạn chưa quyết toán",
    kind: "bool",
    defaultValue: true,
    legalBasis:
      "Nguyên tắc kế toán tài khoản 141 (TT 200/2014 Điều 22, kế thừa ở TT 99/2025): thanh toán dứt điểm tạm ứng kỳ trước mới được tạm ứng kỳ sau",
    needsConfirmation: "Nguyên văn hướng dẫn TK 141 trong TT 99/2025 chưa đối chiếu",
  },
  {
    key: "advanceMaxOpen",
    label: "Số khoản tạm ứng chưa quyết toán tối đa mỗi người (kể cả đơn tạm ứng đang duyệt)",
    kind: "int",
    defaultValue: 1,
    legalBasis: "Quy chế tài chính nội bộ (theo nguyên tắc TK 141)",
  },
  {
    key: "advanceSettlementDays",
    label: "Hạn hoàn ứng tối đa (ngày kể từ ngày nộp đơn tạm ứng)",
    kind: "int",
    defaultValue: 15,
    legalBasis: "Quy chế tài chính nội bộ; pháp luật không ấn định số ngày cho doanh nghiệp",
  },
  {
    key: "retentionVoucherYears",
    label: "Thời hạn lưu chứng từ kế toán dùng ghi sổ (phiếu chi, hóa đơn, giấy đề nghị kèm phiếu chi)",
    kind: "int",
    defaultValue: 10,
    legalBasis: "Luật Kế toán 88/2015 Điều 41; Nghị định 174/2016/NĐ-CP Điều 13, 15 (tính từ ngày kết thúc kỳ kế toán năm)",
  },
  {
    key: "retentionInternalYears",
    label: "Thời hạn lưu tài liệu quản lý nội bộ không dùng ghi sổ",
    kind: "int",
    defaultValue: 5,
    legalBasis: "Nghị định 174/2016/NĐ-CP Điều 12",
  },
  {
    key: "bankConsentVersion",
    label: "Phiên bản nội dung đồng ý xử lý số tài khoản ngân hàng",
    kind: "text",
    defaultValue: "2026-01",
    legalBasis:
      "Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15; Nghị định 356/2025/NĐ-CP (thông tin tài khoản ngân hàng là dữ liệu nhạy cảm)",
    needsConfirmation:
      "Luật 91/2025 Điều 19 có miễn xin đồng ý khi chi trả theo hợp đồng hay không: chưa xác nhận; hệ thống vẫn lấy đồng ý",
  },
];

export const DEFAULT_FINANCE_SETTINGS = Object.fromEntries(
  FINANCE_SETTING_DEFINITIONS.map((d) => [d.key, d.defaultValue]),
) as FinanceSettings;

export const BANK_CONSENT_TEXT =
  "Tôi đồng ý để công ty lưu và sử dụng số tài khoản ngân hàng, tên chủ tài khoản và tên ngân hàng tôi cung cấp vào mục đích duy nhất là chi trả tạm ứng, hoàn ứng và thanh toán cho tôi. Số tài khoản được mã hóa khi lưu; chỉ kế toán, kế toán trưởng và thủ quỹ được xem đầy đủ và mỗi lần xem đều được ghi nhật ký. Dữ liệu nằm trên chứng từ kế toán được lưu theo thời hạn của Luật Kế toán; tôi có thể thu hồi đồng ý cho các lần chi sau.";

export const REGIME_LABELS = {
  TT99: "Thông tư 99/2025/TT-BTC ngày 27/10/2025 của Bộ Tài chính",
  TT133: "Thông tư 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính",
} as const;

export const VOUCHER_FORMS = {
  "02-TT": { title: "PHIẾU CHI", signers: ["Giám đốc", "Kế toán trưởng", "Thủ quỹ", "Người lập phiếu", "Người nhận tiền"] },
  "03-TT": {
    title: "GIẤY ĐỀ NGHỊ TẠM ỨNG",
    signers: ["Giám đốc", "Kế toán trưởng", "Phụ trách bộ phận", "Người đề nghị tạm ứng"],
  },
  "04-TT": {
    title: "GIẤY THANH TOÁN TIỀN TẠM ỨNG",
    signers: ["Giám đốc", "Kế toán trưởng", "Kế toán thanh toán", "Người đề nghị thanh toán"],
  },
  "05-TT": { title: "GIẤY ĐỀ NGHỊ THANH TOÁN", signers: ["Người đề nghị thanh toán", "Kế toán trưởng", "Người duyệt"] },
} as const;

export type VoucherForm = keyof typeof VOUCHER_FORMS;

export function voucherLegalBasis(form: VoucherForm, regime: FinanceSettings["accountingRegime"], policyRef: string) {
  const policy = policyRef ? `; theo Quy chế hạch toán số ${policyRef}` : "";
  return `Mẫu số ${form} theo Phụ lục I ${REGIME_LABELS[regime]}${policy}; nội dung bắt buộc theo Điều 16, chữ ký theo Điều 19 Luật Kế toán 88/2015/QH13`;
}

export const INVOICE_LOOKUP_URL = "https://hoadondientu.gdt.gov.vn";

export type AccountingRegime = FinanceSettings["accountingRegime"];

const COMMON_ACCOUNTS = {
  "1111": "Tiền mặt – tiền Việt Nam",
  "1121": "Tiền gửi ngân hàng – tiền Việt Nam",
  "1331": "Thuế GTGT được khấu trừ của hàng hóa, dịch vụ",
  "1332": "Thuế GTGT được khấu trừ của TSCĐ",
  "141": "Tạm ứng",
  "152": "Nguyên liệu, vật liệu",
  "153": "Công cụ, dụng cụ",
  "156": "Hàng hóa",
  "211": "Tài sản cố định hữu hình",
  "242": "Chi phí trả trước",
  "331": "Phải trả cho người bán",
  "334": "Phải trả người lao động",
  "3335": "Thuế thu nhập cá nhân",
  "3388": "Phải trả, phải nộp khác",
  "811": "Chi phí khác",
} as const;

export const CHART_OF_ACCOUNTS: Record<AccountingRegime, Record<string, string>> = {
  TT99: {
    ...COMMON_ACCOUNTS,
    "641": "Chi phí bán hàng",
    "642": "Chi phí quản lý doanh nghiệp",
    "6421": "Chi phí nhân viên quản lý",
    "6422": "Chi phí vật liệu quản lý",
    "6423": "Chi phí đồ dùng văn phòng",
    "6424": "Chi phí khấu hao TSCĐ",
    "6425": "Thuế, phí và lệ phí",
    "6427": "Chi phí dịch vụ mua ngoài",
    "6428": "Chi phí bằng tiền khác",
  },
  TT133: {
    ...COMMON_ACCOUNTS,
    "6421": "Chi phí bán hàng",
    "6422": "Chi phí quản lý doanh nghiệp",
  },
};

export const DEFAULT_EXPENSE_ACCOUNT: Record<AccountingRegime, string> = { TT99: "642", TT133: "6422" };
export const MONEY_ACCOUNT_BY_METHOD = { CASH: "1111", TRANSFER: "1121" } as const;
export const POSTING_SIDE_LABELS = { DEBIT: "Nợ", CREDIT: "Có" } as const;

export type PostingLine = { side: keyof typeof POSTING_SIDE_LABELS; account: string; amount: string };

export const SIGN_METHOD_LABELS = {
  PIN: "PIN chứng thư số",
  PASSWORD: "Mật khẩu tài khoản (chưa có chứng thư số)",
} as const;

export type SignMethod = keyof typeof SIGN_METHOD_LABELS;
