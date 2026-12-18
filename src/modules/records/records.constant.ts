export const RETENTION_OPTIONS = ["Vĩnh viễn", "70 năm", "50 năm", "20 năm", "10 năm", "5 năm"] as const;

export const CASE_FILE_STATUS_META = {
  OPEN: { label: "Đang lập", color: "processing" },
  CLOSED: { label: "Đã kết thúc", color: "warning" },
  ARCHIVED: { label: "Đã nộp lưu", color: "success" },
} as const;

export type CaseFileStatus = keyof typeof CASE_FILE_STATUS_META;

export const ITEM_KIND_META = {
  OUTGOING: { label: "Văn bản đi", color: "blue" },
  INCOMING: { label: "Văn bản đến", color: "green" },
  REQUEST: { label: "Đơn đề nghị", color: "purple" },
} as const;

export type CaseItemKind = keyof typeof ITEM_KIND_META;

export const ARCHIVE_DEADLINE_MONTHS = 12;
