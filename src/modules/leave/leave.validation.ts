import { z } from "zod";

const days = (min: number) => z.number().int("Số ngày là số nguyên").min(min).max(60, "Tối đa 60 ngày");

export const leaveBalanceInput = z.object({
  userId: z.string().min(1),
  year: z.number().int().min(2000).max(2100),
  hiredOn: z.iso.date().nullish().transform((v) => v ?? null),
  seniorityFrom: z.iso.date().nullish().transform((v) => v ?? null),
  entitledDays: days(0).nullish().transform((v) => v ?? null),
  carriedDays: days(0),
  adjustment: days(-60),
  note: z
    .string()
    .trim()
    .max(255)
    .nullish()
    .transform((v) => v || null),
});

export const holidayInput = z.object({
  date: z.iso.date("Ngày không hợp lệ"),
  name: z.string().trim().min(1, "Vui lòng nhập tên ngày lễ").max(150),
  confirmed: z.boolean().default(true),
});

export const holidayDateInput = z.object({ date: z.iso.date() });

export const cancelLeaveInput = z.object({
  requestId: z.string().min(1),
  reason: z.string().trim().min(1, "Vui lòng nhập lý do hủy").max(500),
});

export const shortenLeaveInput = z.object({
  requestId: z.string().min(1),
  endDate: z.iso.date("Ngày không hợp lệ"),
  reason: z.string().trim().min(1, "Vui lòng nhập lý do rút ngắn").max(500),
});

export const decideLeaveCancelInput = z
  .object({
    requestId: z.string().min(1),
    accept: z.boolean(),
    comment: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.accept || Boolean(v.comment), { message: "Vui lòng nhập lý do không đồng ý hủy", path: ["comment"] });

export type LeaveBalanceInput = z.input<typeof leaveBalanceInput>;
export type HolidayInput = z.input<typeof holidayInput>;
