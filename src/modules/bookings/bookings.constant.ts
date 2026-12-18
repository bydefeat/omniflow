export const OFFICE_MANAGER_ROLE = "office_manager";
export const VEHICLE_REQUEST_TYPE = "VEHICLE";

export const RESOURCE_KIND_META = {
  ROOM: { label: "Phòng họp", capacityLabel: "Sức chứa (người)", attendeesLabel: "Số người dự" },
  VEHICLE: { label: "Xe ô tô", capacityLabel: "Số chỗ ngồi", attendeesLabel: "Số người đi" },
} as const;

export type ResourceKind = keyof typeof RESOURCE_KIND_META;

export const BOOKING_STATUS_META = {
  PENDING: { label: "Chờ duyệt", color: "processing" },
  CONFIRMED: { label: "Đã xác nhận", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export type BookingStatus = keyof typeof BOOKING_STATUS_META;

export const BOOKING_LIMITS = {
  ROOM: { maxHours: 12 },
  VEHICLE: { maxHours: 24 * 7 },
  horizonDays: 180,
  graceMinutes: 5,
  series: { maxOccurrences: 26, maxDays: 183 },
  trip: { maxKm: 5000 },
} as const;

export const GRID_HOURS = { from: 6, to: 22 } as const;

export const REPEAT_FREQUENCIES = {
  DAILY: "Hằng ngày",
  WEEKLY: "Hằng tuần",
} as const;

export const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

export const DISPATCH_PREFIX = "LĐX";

export const VEHICLE_ALERT_DAYS = 30;

export const DEFAULT_FUEL_PRICE = 21000;
