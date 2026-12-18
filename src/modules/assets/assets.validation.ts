import { z } from "zod";

import { ASSET_CATEGORIES, DISPOSAL_METHODS } from "./assets.constant";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Tối đa ${max} ký tự`)
    .optional()
    .nullable()
    .transform((value) => value || null);

export const recordAssetsInput = z.object({
  sourceItemId: z.string().optional().nullable().transform((v) => v || null),
  name: z.string().trim().min(2, "Tên tài sản tối thiểu 2 ký tự").max(200),
  category: z.enum(ASSET_CATEGORIES, { message: "Vui lòng chọn nhóm tài sản" }),
  purchaseDate: z.iso.date("Vui lòng chọn ngày nhận"),
  cost: z.string().regex(/^\d{1,15}$/, "Nguyên giá là số nguyên đồng, không âm"),
  usefulLifeMonths: z.number().int().min(1, "Thời gian sử dụng tối thiểu 1 tháng").max(600),
  departmentId: optional(100),
  note: optional(1000),
  units: z
    .array(z.object({ serial: optional(100), holderUserId: optional(100) }))
    .min(1, "Cần ít nhất một tài sản")
    .max(50, "Mỗi lần ghi tăng tối đa 50 tài sản"),
});

export const handoverInput = z.object({
  toUserId: z.string().min(1, "Vui lòng chọn người nhận"),
  reason: z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(500),
  items: z
    .array(z.object({ assetId: z.string().min(1), condition: z.string().trim().min(2, "Ghi tình trạng tài sản").max(200) }))
    .min(1, "Chọn ít nhất một tài sản")
    .max(30),
});

export const assetStatusInput = z
  .object({
    assetId: z.string().min(1),
    status: z.enum(["IN_STOCK", "BROKEN", "DISPOSED"]),
    note: z.string().trim().min(5, "Ghi rõ lý do tối thiểu 5 ký tự").max(1000),
  });

export const handoverIdInput = z.object({ handoverId: z.string().min(1) });

export const periodInput = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Kỳ khấu hao dạng YYYY-MM"),
});

const council = z
  .array(z.string().min(1))
  .min(2, "Hội đồng tối thiểu 2 thành viên")
  .max(15, "Hội đồng tối đa 15 thành viên")
  .refine((ids) => new Set(ids).size === ids.length, "Thành viên hội đồng bị chọn trùng");

export const inventoryInput = z.object({
  title: z.string().trim().min(5, "Tiêu đề tối thiểu 5 ký tự").max(200),
  countDate: z.iso.date("Vui lòng chọn ngày kiểm kê"),
  departmentId: optional(100),
  councilIds: council,
});

export const inventoryIdInput = z.object({ inventoryId: z.string().min(1) });

export const inventoryLineInput = z.object({
  inventoryId: z.string().min(1),
  assetId: z.string().min(1),
  result: z.enum(["FOUND", "DAMAGED", "MISSING"]),
  condition: optional(200),
  note: optional(500),
});

export const disposalInput = z.object({
  assetId: z.string().min(1),
  reason: z.string().trim().min(10, "Ghi rõ lý do thanh lý tối thiểu 10 ký tự").max(1000),
  method: z.enum(DISPOSAL_METHODS, { message: "Chọn hình thức thanh lý" }),
  councilIds: council,
});

export const disposalIdInput = z.object({ disposalId: z.string().min(1) });

const vnd = z.string().regex(/^\d{1,15}$/, "Số tiền là số nguyên đồng, không âm");

export const disposalDecisionInput = z.object({
  disposalId: z.string().min(1),
  decisionNumber: z.string().trim().min(3, "Nhập số quyết định").max(50),
  decisionDate: z.iso.date("Chọn ngày quyết định"),
  proceeds: vnd,
  disposalCost: vnd,
});

export type RecordAssetsInput = z.input<typeof recordAssetsInput>;
