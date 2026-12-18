export const FIXED_ASSET_MIN_COST = 30_000_000n;
export const FIXED_ASSET_MIN_LIFE_MONTHS = 12;

export const ASSET_MANAGER_ROLES = ["office_manager", "accountant", "chief_accountant", "admin"] as const;

export const ASSET_STATUS_META = {
  IN_USE: { label: "Đang sử dụng", color: "success" },
  IN_STOCK: { label: "Trong kho", color: "blue" },
  BROKEN: { label: "Hỏng, chờ sửa", color: "warning" },
  DISPOSED: { label: "Đã thanh lý", color: "default" },
} as const;

export type AssetStatus = keyof typeof ASSET_STATUS_META;

export const ASSET_CLASS_META = {
  FIXED_ASSET: { label: "TSCĐ hữu hình", short: "TSCĐ", prefix: "TS", color: "purple" },
  TOOL: { label: "Công cụ, dụng cụ", short: "CCDC", prefix: "CC", color: "cyan" },
} as const;

export type AssetClass = keyof typeof ASSET_CLASS_META;

export const ASSET_CATEGORIES = [
  "Máy tính, thiết bị CNTT",
  "Thiết bị văn phòng",
  "Nội thất văn phòng",
  "Phương tiện vận tải",
  "Máy móc, thiết bị",
  "Khác",
] as const;

export const ASSET_EVENT_LABELS = {
  RECORDED: "Ghi tăng tài sản",
  HANDED_OVER: "Bàn giao",
  STATUS_CHANGED: "Đổi trạng thái",
  COUNTED: "Kiểm kê",
  DISPOSED: "Thanh lý",
} as const;

export const HANDOVER_STATUS_META = {
  PENDING: { label: "Chờ hai bên ký", color: "processing" },
  COMPLETED: { label: "Đã bàn giao", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export const ASSET_BUY_TYPE = "ASSET_BUY";

export const TOOL_MAX_ALLOCATION_MONTHS = 36;

export const DIRECTOR_ROLES = ["ceo", "admin"] as const;

export const DEPRECIATION_STATUS_META = {
  DRAFT: { label: "Bản nháp", color: "processing" },
  POSTED: { label: "Đã khóa sổ", color: "success" },
} as const;

export const INVENTORY_STATUS_META = {
  COUNTING: { label: "Đang kiểm kê", color: "processing" },
  SIGNING: { label: "Chờ hội đồng ký", color: "warning" },
  COMPLETED: { label: "Đã hoàn tất", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export const COUNT_RESULT_META = {
  FOUND: { label: "Có, dùng tốt", color: "success" },
  DAMAGED: { label: "Có, hư hỏng", color: "warning" },
  MISSING: { label: "Không thấy", color: "error" },
} as const;

export type CountResult = keyof typeof COUNT_RESULT_META;

export const DISPOSAL_STATUS_META = {
  SIGNING: { label: "Hội đồng đang ký biên bản", color: "processing" },
  SIGNED: { label: "Chờ quyết định", color: "warning" },
  COMPLETED: { label: "Đã thanh lý", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export const DISPOSAL_METHODS = ["Bán thanh lý", "Hủy bỏ, phá dỡ", "Điều chuyển không thu tiền", "Khác"] as const;
