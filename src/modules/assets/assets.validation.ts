import { z } from "zod";

import { ASSET_CATEGORIES } from "./assets.constant";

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

export type RecordAssetsInput = z.input<typeof recordAssetsInput>;
