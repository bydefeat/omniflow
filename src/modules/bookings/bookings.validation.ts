import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự`)
    .optional()
    .transform((value) => value || null);

const bookingFields = {
    resourceId: z.string().min(1, "Vui lòng chọn phòng hoặc xe"),
    title: z.string().trim().min(3, "Nội dung tối thiểu 3 ký tự").max(200, "Tối đa 200 ký tự"),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    attendees: z.number().int("Số người phải là số nguyên").min(1, "Ít nhất 1 người").max(500),
    destination: optionalText(300),
    note: optionalText(1000),
};

const validRange = (v: { startsAt: string; endsAt: string }) => new Date(v.endsAt) > new Date(v.startsAt);
const rangeIssue = { message: "Giờ kết thúc phải sau giờ bắt đầu", path: ["endsAt"] };

export const bookingInput = z.object(bookingFields).refine(validRange, rangeIssue);

export const bookingSeriesInput = z
  .object({
    ...bookingFields,
    frequency: z.enum(["DAILY", "WEEKLY"]),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    until: z.iso.date("Ngày kết thúc lặp không hợp lệ"),
    skipConflicts: z.boolean().default(false),
  })
  .refine(validRange, rangeIssue);

export const cancelBookingInput = z.object({
  id: z.string().min(1),
  reason: z.string().trim().min(3, "Lý do tối thiểu 3 ký tự").max(500),
  scope: z.enum(["ONE", "FOLLOWING"]).default("ONE"),
});

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ không hợp lệ");

export const editSeriesInput = z
  .object({
    id: z.string().min(1),
    resourceId: z.string().min(1, "Vui lòng chọn phòng họp"),
    title: bookingFields.title,
    startTime: timeOfDay,
    endTime: timeOfDay,
  })
  .refine((v) => v.endTime > v.startTime, { message: "Giờ kết thúc phải sau giờ bắt đầu", path: ["endTime"] });

export const rescheduleVehicleInput = z
  .object({
    id: z.string().min(1),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    attendees: z.number().int("Số người phải là số nguyên").min(1, "Ít nhất 1 người").max(500),
    destination: z.string().trim().min(1, "Vui lòng nhập nơi đến").max(300),
  })
  .refine(validRange, rangeIssue);

export const dispatchInput = z.object({
  bookingId: z.string().min(1),
  resourceId: z.string().min(1, "Vui lòng chọn xe"),
  driverName: z.string().trim().min(2, "Vui lòng nhập tên lái xe").max(100),
  driverPhone: optionalText(20),
  note: optionalText(500),
});

const money = z.string().trim().regex(/^\d{1,12}$/, "Số tiền là số nguyên đồng, không âm");
const odometer = z.number().int("Số km là số nguyên").min(0, "Số km không âm").max(2_000_000_000);

export const tripLogInput = z
  .object({
    bookingId: z.string().min(1),
    odometerStart: odometer,
    odometerEnd: odometer,
    actualStart: z.iso.datetime({ offset: true }),
    actualEnd: z.iso.datetime({ offset: true }),
    fuelCost: money,
    tollCost: money,
    note: optionalText(1000),
  })
  .refine((v) => v.odometerEnd >= v.odometerStart, { message: "Số km khi về phải lớn hơn hoặc bằng số km khi đi", path: ["odometerEnd"] })
  .refine((v) => new Date(v.actualEnd) > new Date(v.actualStart), { message: "Giờ về phải sau giờ đi", path: ["actualEnd"] });

export const resourceInput = z
  .object({
    id: z.string().optional(),
    kind: z.enum(["ROOM", "VEHICLE"]),
    name: z.string().trim().min(2, "Tên tối thiểu 2 ký tự").max(100),
    capacity: z.number().int().min(1, "Sức chứa phải lớn hơn 0").max(500),
    plate: optionalText(20),
    location: optionalText(200),
    driverName: optionalText(100),
    fuelNorm: z.number().min(0.1, "Định mức phải lớn hơn 0").max(99.9).nullish().transform((v) => v ?? null),
    maintenanceDue: z.iso.date().nullish().transform((v) => v ?? null),
    inspectionExpires: z.iso.date().nullish().transform((v) => v ?? null),
    active: z.boolean(),
  })
  .refine((v) => v.kind !== "VEHICLE" || Boolean(v.plate), { message: "Xe phải có biển số", path: ["plate"] });

export type BookingInput = z.infer<typeof bookingInput>;
export type BookingSeriesInput = z.input<typeof bookingSeriesInput>;
export type DispatchInput = z.input<typeof dispatchInput>;
export type TripLogInput = z.input<typeof tripLogInput>;
export type EditSeriesInput = z.input<typeof editSeriesInput>;
export type ResourceInput = z.input<typeof resourceInput>;
