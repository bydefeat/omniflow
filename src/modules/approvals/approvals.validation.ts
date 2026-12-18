import { z } from "zod";

import { URGENCIES } from "@/modules/request-types/request-types.validation";

const password = z
  .string()
  .max(128)
  .optional()
  .transform((v) => v || undefined);

export const approveInput = z.object({
  approvalId: z.string().min(1),
  comment: z
    .string()
    .trim()
    .max(1000, "Tối đa 1000 ký tự")
    .optional()
    .transform((v) => v || null),
  password,
});

export const rejectInput = z.object({
  approvalId: z.string().min(1),
  comment: z.string().trim().min(1, "Vui lòng nhập lý do từ chối").max(1000, "Tối đa 1000 ký tự"),
});

export const returnInput = z.object({
  approvalId: z.string().min(1),
  comment: z.string().trim().min(1, "Vui lòng nêu lý do trả lại").max(1000, "Tối đa 1000 ký tự"),
});

export const submitInput = z.object({
  requestId: z.string().min(1),
  password,
  pledge: z.boolean().optional(),
});

export const requestIdInput = z.object({ requestId: z.string().min(1) });

export const cancelInput = z.object({
  requestId: z.string().min(1),
  reason: z.string().trim().min(1, "Vui lòng nhập lý do hủy").max(500, "Tối đa 500 ký tự"),
});

export const reassignInput = z.object({
  approvalId: z.string().min(1),
  approverId: z.string().min(1, "Vui lòng chọn người duyệt"),
});

export const consultInput = z.object({
  requestId: z.string().min(1),
  userIds: z.array(z.string().min(1)).min(1, "Chọn ít nhất một người").max(10, "Tối đa 10 người"),
  question: z.string().trim().min(1, "Vui lòng nhập nội dung xin ý kiến").max(1000, "Tối đa 1000 ký tự"),
});

export const answerConsultInput = z.object({
  consultationId: z.string().min(1),
  answer: z.string().trim().min(1, "Vui lòng nhập ý kiến").max(2000, "Tối đa 2000 ký tự"),
});

export const commentInput = z.object({
  requestId: z.string().min(1),
  body: z.string().trim().min(1, "Vui lòng nhập nội dung").max(2000, "Tối đa 2000 ký tự"),
  file: z
    .instanceof(File)
    .optional()
    .transform((f) => (f && f.size > 0 ? f : undefined)),
});

export const followersInput = z.object({
  requestId: z.string().min(1),
  userIds: z.array(z.string().min(1)).max(20, "Tối đa 20 người theo dõi"),
});

const previewNumber = z.union([z.number(), z.string().trim().regex(/^\d+(\.\d{1,2})?$/)]);

export const previewRouteInput = z.object({
  requestTypeId: z.string().min(1),
  requestId: z.string().optional(),
  urgency: z.enum(URGENCIES).optional(),
  formData: z.record(z.string(), z.unknown()).default({}),
  items: z
    .array(z.object({ quantity: previewNumber, unitPrice: previewNumber, vatRate: z.string().max(3).optional() }))
    .max(100)
    .default([]),
});

export const approvalLimitInput = z
  .object({
    subject: z.enum(["ROLE", "USER"]),
    role: z
      .string()
      .nullish()
      .transform((v) => v || null),
    userId: z
      .string()
      .nullish()
      .transform((v) => v || null),
    maxAmount: z
      .string()
      .trim()
      .regex(/^\d{1,18}$/, "Hạn mức là số nguyên đồng, tối đa 18 chữ số")
      .nullable(),
  })
  .refine((v) => (v.subject === "ROLE" ? v.role !== null : v.userId !== null), {
    message: "Chọn vai trò hoặc người áp dụng hạn mức",
    path: ["role"],
  })
  .transform((v) => ({
    role: v.subject === "ROLE" ? v.role : null,
    userId: v.subject === "USER" ? v.userId : null,
    maxAmount: v.maxAmount,
  }));

export const approvalLimitIdInput = z.object({ id: z.string().min(1) });
