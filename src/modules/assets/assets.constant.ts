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
} as const;

export const HANDOVER_STATUS_META = {
  PENDING: { label: "Chờ hai bên ký", color: "processing" },
  COMPLETED: { label: "Đã bàn giao", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export const ASSET_BUY_TYPE = "ASSET_BUY";
