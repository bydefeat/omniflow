export const DOCUMENT_KINDS = [
  "CONG_VAN",
  "TO_TRINH",
  "QUYET_DINH",
  "THONG_BAO",
  "GIAY_NGHI_PHEP",
  "GIAY_DE_NGHI_THANH_TOAN",
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export type DocumentKindMeta = {
  label: string;
  title: string | null;
  abbreviation: string | null;
  template: string;
  hasSubject: boolean;
  hasRecipients: boolean;
  manual: boolean;
};

export const DOCUMENT_KIND_META: Record<DocumentKind, DocumentKindMeta> = {
  CONG_VAN: {
    label: "Công văn",
    title: null,
    abbreviation: null,
    template: "Mẫu 1.5",
    hasSubject: true,
    hasRecipients: true,
    manual: true,
  },
  TO_TRINH: {
    label: "Tờ trình",
    title: "Tờ trình",
    abbreviation: "TTr",
    template: "Mẫu 1.4",
    hasSubject: true,
    hasRecipients: true,
    manual: true,
  },
  QUYET_DINH: {
    label: "Quyết định",
    title: "Quyết định",
    abbreviation: "QĐ",
    template: "Mẫu 1.2",
    hasSubject: true,
    hasRecipients: false,
    manual: true,
  },
  THONG_BAO: {
    label: "Thông báo",
    title: "Thông báo",
    abbreviation: "TB",
    template: "Mẫu 1.4",
    hasSubject: true,
    hasRecipients: false,
    manual: true,
  },
  GIAY_NGHI_PHEP: {
    label: "Giấy nghỉ phép",
    title: "Giấy nghỉ phép",
    abbreviation: "GNP",
    template: "Mẫu 1.10",
    hasSubject: false,
    hasRecipients: false,
    manual: false,
  },
  GIAY_DE_NGHI_THANH_TOAN: {
    label: "Giấy đề nghị thanh toán",
    title: "Giấy đề nghị thanh toán",
    abbreviation: "ĐNTT",
    template: "Phiếu đề nghị",
    hasSubject: false,
    hasRecipients: true,
    manual: false,
  },
};

export const OUTGOING_STATUSES = [
  "DRAFT",
  "REVIEWING",
  "FORMAT_CHECK",
  "SIGNING",
  "SIGNED",
  "ISSUED",
  "RECALLED",
  "CANCELLED",
] as const;

export type OutgoingStatus = (typeof OUTGOING_STATUSES)[number];

export const OUTGOING_STATUS_META: Record<OutgoingStatus, { label: string; color: string }> = {
  DRAFT: { label: "Dự thảo", color: "default" },
  REVIEWING: { label: "Chờ lãnh đạo đơn vị ký nháy", color: "processing" },
  FORMAT_CHECK: { label: "Chờ văn thư kiểm tra thể thức", color: "processing" },
  SIGNING: { label: "Chờ ký ban hành", color: "warning" },
  SIGNED: { label: "Đã ký, chờ cấp số", color: "cyan" },
  ISSUED: { label: "Đã ban hành", color: "success" },
  RECALLED: { label: "Đã thu hồi", color: "error" },
  CANCELLED: { label: "Đã hủy theo đơn", color: "default" },
};

export const INCOMING_STATUSES = ["RECEIVED", "DIRECTING", "PROCESSING", "DONE", "RECALLED"] as const;

export type IncomingStatus = (typeof INCOMING_STATUSES)[number];

export const INCOMING_STATUS_META: Record<IncomingStatus, { label: string; color: string }> = {
  RECEIVED: { label: "Đã vào sổ", color: "default" },
  DIRECTING: { label: "Chờ lãnh đạo chỉ đạo", color: "warning" },
  PROCESSING: { label: "Đang xử lý", color: "processing" },
  DONE: { label: "Đã hoàn thành", color: "success" },
  RECALLED: { label: "Đã hủy do thu hồi", color: "error" },
};

export const URGENCIES = ["NORMAL", "KHAN", "THUONG_KHAN", "HOA_TOC"] as const;

export type Urgency = (typeof URGENCIES)[number];

export const URGENCY_META: Record<Urgency, { label: string; stamp: string | null; color: string }> = {
  NORMAL: { label: "Thường", stamp: null, color: "default" },
  KHAN: { label: "Khẩn", stamp: "KHẨN", color: "orange" },
  THUONG_KHAN: { label: "Thượng khẩn", stamp: "THƯỢNG KHẨN", color: "volcano" },
  HOA_TOC: { label: "Hỏa tốc", stamp: "HỎA TỐC", color: "red" },
};

export const SIGN_MODES = ["DIRECT", "KT", "TL", "TUQ"] as const;

export const SIGN_MODE_META: Record<(typeof SIGN_MODES)[number], { label: string; prefix: string | null }> = {
  DIRECT: { label: "Ký trực tiếp", prefix: null },
  KT: { label: "Ký thay (KT.)", prefix: "KT." },
  TL: { label: "Thừa lệnh (TL.)", prefix: "TL." },
  TUQ: { label: "Thừa ủy quyền (TUQ.)", prefix: "TUQ." },
};

export const ASSIGNMENT_ROLES = ["LEAD", "COORDINATE", "INFORM"] as const;

export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];

export const ASSIGNMENT_ROLE_META: Record<AssignmentRole, { label: string; color: string }> = {
  LEAD: { label: "Chủ trì", color: "red" },
  COORDINATE: { label: "Phối hợp", color: "blue" },
  INFORM: { label: "Để biết", color: "default" },
};

export const DOCUMENT_EVENT_LABELS: Record<string, string> = {
  CREATED: "Tạo dự thảo",
  GENERATED: "Sinh từ đơn đã duyệt",
  EDITED: "Sửa dự thảo",
  SUBMITTED: "Trình lãnh đạo đơn vị",
  CONTENT_INITIALED: "Ký nháy nội dung",
  FORMAT_INITIALED: "Ký nháy thể thức",
  RETURNED: "Trả lại dự thảo",
  CONSULT_REQUESTED: "Xin ý kiến",
  CONSULT_ANSWERED: "Cho ý kiến",
  SIGNED: "Ký số ban hành",
  ISSUED: "Cấp số, ký số cơ quan, phát hành",
  RECALLED: "Thu hồi",
  REQUEST_CANCELLED: "Hủy theo đơn đã hủy",
  RECEIVED: "Vào sổ văn bản đến",
  SENT_TO_LEADER: "Trình lãnh đạo",
  DIRECTED: "Ý kiến chỉ đạo, phân công",
  OPINION: "Ý kiến xử lý",
  FORWARDED: "Chuyển xử lý",
  RETURNED_TO_LEADER: "Trả lại lãnh đạo",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Hủy do văn bản bị thu hồi",
};

export const CLERK_ROLE = "clerk";

export const ROLE_TITLES: Record<string, string> = {
  ceo: "Tổng giám đốc",
  cfo: "Giám đốc tài chính",
  chief_accountant: "Kế toán trưởng",
  clerk: "Văn thư",
  accountant: "Kế toán viên",
  hr: "Chuyên viên nhân sự",
  approver: "Trưởng phòng",
};

type Params = Record<string, string | string[] | undefined>;

function first(params: Params, key: string) {
  const value = params[key];
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim() ? raw.trim().slice(0, 100) : undefined;
}

function pageOf(params: Params) {
  const page = Number(first(params, "page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function readOutgoingFilters(params: Params) {
  const status = first(params, "status");
  const scope = first(params, "scope");
  return {
    q: first(params, "q"),
    status: OUTGOING_STATUSES.includes(status as OutgoingStatus) ? (status as OutgoingStatus) : undefined,
    scope: scope === "mine" || scope === "all" ? scope : ("todo" as "todo" | "mine" | "all"),
    page: pageOf(params),
  };
}

export function readIncomingFilters(params: Params) {
  const status = first(params, "status");
  const scope = first(params, "scope");
  return {
    q: first(params, "q"),
    status: INCOMING_STATUSES.includes(status as IncomingStatus) ? (status as IncomingStatus) : undefined,
    scope: scope === "related" || scope === "all" ? scope : ("todo" as "todo" | "related" | "all"),
    page: pageOf(params),
  };
}

export const SITUATION_META: Record<string, { label: string; color: string }> = {
  ON_TIME: { label: "Đúng hạn", color: "success" },
  LATE: { label: "Hoàn thành quá hạn", color: "warning" },
  OVERDUE: { label: "Quá hạn", color: "error" },
  IN_PROGRESS: { label: "Trong hạn", color: "processing" },
  NO_DEADLINE: { label: "Chưa giao hạn", color: "default" },
  CANCELLED: { label: "Đã hủy", color: "default" },
};
