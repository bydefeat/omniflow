import type { AssigneeKind, ConditionOp, FieldType, StepMode, Urgency } from "./request-types.validation";

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: "Văn bản ngắn",
  textarea: "Văn bản dài",
  number: "Số",
  money: "Số tiền (VNĐ)",
  date: "Ngày",
  dateRange: "Khoảng ngày",
  time: "Giờ (HH:mm)",
  select: "Lựa chọn",
  user: "Chọn người trong công ty",
};

export const STEP_MODE_META: Record<StepMode, { label: string; hint: string; color: string }> = {
  ONE: { label: "Một người", hint: "Một người cụ thể duyệt", color: "blue" },
  ANY: { label: "Ai duyệt trước", hint: "Nhóm người, một người duyệt là đạt", color: "cyan" },
  ALL: { label: "Tất cả", hint: "Mọi người trong nhóm đều phải đồng ý", color: "purple" },
  QUORUM: { label: "Biểu quyết", hint: "Đủ số phiếu đồng ý tối thiểu là đạt", color: "magenta" },
};

export const ASSIGNEE_KIND_LABELS: Record<AssigneeKind, string> = {
  MANAGER: "Quản lý trực tiếp của người làm đơn",
  DEPARTMENT_HEAD: "Trưởng phòng của người làm đơn",
  ROLE: "Theo vai trò",
  USER: "Người cụ thể",
};

export const URGENCY_META: Record<Urgency, { label: string; color: string; rank: number }> = {
  NORMAL: { label: "Thường", color: "default", rank: 0 },
  URGENT: { label: "Khẩn", color: "orange", rank: 1 },
  VERY_URGENT: { label: "Thượng khẩn", color: "volcano", rank: 2 },
  FLASH: { label: "Hỏa tốc", color: "red", rank: 3 },
};

export const CONDITION_OP_LABELS: Record<ConditionOp, string> = {
  "=": "=",
  "!=": "≠",
  ">": ">",
  ">=": "≥",
  "<": "<",
  "<=": "≤",
  in: "thuộc",
};

export const CONDITION_FIELD_LABELS = {
  totalAmount: "Tổng tiền",
  departmentCode: "Mã phòng ban",
  urgency: "Độ khẩn",
} as const;

export const RETURN_TARGET_LABELS = {
  REQUESTER: "Về người làm đơn",
  PREVIOUS_STEP: "Về bước duyệt trước",
} as const;

export const RESUME_FROM_LABELS = {
  RETURNING_STEP: "Tiếp tục tại bước đã trả lại",
  FIRST_STEP: "Duyệt lại từ bước đầu",
} as const;
