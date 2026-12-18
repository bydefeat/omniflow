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
} as const;
