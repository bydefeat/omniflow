import { z } from "zod";

import { RETENTION_OPTIONS } from "./records.constant";

export const caseFileInput = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập số, ký hiệu hồ sơ")
    .max(30)
    .regex(/^[\p{L}\d./-]+$/u, "Ký hiệu chỉ gồm chữ, số và các dấu . / -"),
  title: z.string().trim().min(5, "Tiêu đề hồ sơ tối thiểu 5 ký tự").max(500),
  year: z.number().int().min(2000).max(2100),
  retention: z.enum(RETENTION_OPTIONS, { message: "Vui lòng chọn thời hạn bảo quản" }),
  ownerDepartmentId: z.string().min(1, "Vui lòng chọn đơn vị lập hồ sơ"),
  keeperId: z.string().min(1, "Vui lòng chọn người lập hồ sơ"),
  note: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((v) => v || null),
});

export const caseItemInput = z.object({
  caseFileId: z.string().min(1),
  kind: z.enum(["OUTGOING", "INCOMING", "REQUEST"]),
  targetId: z.string().min(1, "Vui lòng chọn văn bản"),
  pages: z.number().int().min(1).max(10000).nullable().optional(),
});

export const caseItemIdInput = z.object({ itemId: z.string().min(1) });
export const caseFileIdInput = z.object({ caseFileId: z.string().min(1) });

export type CaseFileInput = z.input<typeof caseFileInput>;
