import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự`)
    .optional()
    .transform((value) => value || null);

export const bookingInput = z
  .object({
    resourceId: z.string().min(1, "Vui lòng chọn phòng hoặc xe"),
    title: z.string().trim().min(3, "Nội dung tối thiểu 3 ký tự").max(200, "Tối đa 200 ký tự"),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    attendees: z.number().int("Số người phải là số nguyên").min(1, "Ít nhất 1 người").max(500),
    destination: optionalText(300),
    note: optionalText(1000),
  })
  .refine((v) => new Date(v.endsAt) > new Date(v.startsAt), { message: "Giờ kết thúc phải sau giờ bắt đầu", path: ["endsAt"] });

export const cancelBookingInput = z.object({
  id: z.string().min(1),
  reason: z.string().trim().min(3, "Lý do tối thiểu 3 ký tự").max(500),
});

export const resourceInput = z
  .object({
    id: z.string().optional(),
    kind: z.enum(["ROOM", "VEHICLE"]),
    name: z.string().trim().min(2, "Tên tối thiểu 2 ký tự").max(100),
    capacity: z.number().int().min(1, "Sức chứa phải lớn hơn 0").max(500),
    plate: optionalText(20),
    location: optionalText(200),
    driverName: optionalText(100),
    active: z.boolean(),
  })
  .refine((v) => v.kind !== "VEHICLE" || Boolean(v.plate), { message: "Xe phải có biển số", path: ["plate"] });

export type BookingInput = z.infer<typeof bookingInput>;
export type ResourceInput = z.input<typeof resourceInput>;
