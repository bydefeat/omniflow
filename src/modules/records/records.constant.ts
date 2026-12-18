export const RETENTION_OPTIONS = ["Vĩnh viễn", "70 năm", "50 năm", "20 năm", "10 năm", "5 năm"] as const;

export const PERMANENT_RETENTION = "Vĩnh viễn";

export const CASE_FILE_STATUS_META = {
  OPEN: { label: "Đang lập", color: "processing" },
  CLOSED: { label: "Đã kết thúc", color: "warning" },
  ARCHIVED: { label: "Đã nộp lưu", color: "success" },
  DESTROYED: { label: "Đã tiêu hủy", color: "default" },
} as const;

export type CaseFileStatus = keyof typeof CASE_FILE_STATUS_META;

export const ITEM_KIND_META = {
  OUTGOING: { label: "Văn bản đi", color: "blue" },
  INCOMING: { label: "Văn bản đến", color: "green" },
  REQUEST: { label: "Đơn đề nghị", color: "purple" },
} as const;

export type CaseItemKind = keyof typeof ITEM_KIND_META;

export const ARCHIVE_DEADLINE_MONTHS = 12;

export const ARCHIVE_TRANSFER_STATUS_META = {
  SIGNING: { label: "Chờ hai bên ký biên bản giao nhận", color: "processing" },
  COMPLETED: { label: "Đã giao nhận", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export const DESTRUCTION_STATUS_META = {
  APPRAISING: { label: "Hội đồng đang ký biên bản", color: "processing" },
  APPRAISED: { label: "Chờ quyết định hủy", color: "warning" },
  DECIDED: { label: "Đã có quyết định, chờ hủy", color: "orange" },
  DESTROYED: { label: "Đã tiêu hủy", color: "default" },
  CANCELLED: { label: "Đã hủy bỏ", color: "default" },
} as const;

export type DestructionStatus = keyof typeof DESTRUCTION_STATUS_META;

export const DESTRUCTION_DECIDER_ROLES = ["ceo", "admin"] as const;
