import { z } from "zod";

import { PIN_HINT, PIN_PATTERN } from "@/modules/signatures/signatures.constant";

const file = z.instanceof(File, { message: "Vui lòng chọn tệp cần trình ký" });

export const envelopeSignerInput = z.object({
  userId: z.string().min(1, "Vui lòng chọn người ký"),
  stepOrder: z.number().int().min(1).max(20),
  mode: z.enum(["DIRECT", "KT", "TL", "TUQ"]),
  title: z.string().trim().min(1, "Vui lòng nhập chức danh người ký").max(100),
});

export type EnvelopeSignerValues = z.infer<typeof envelopeSignerInput>;

export const createEnvelopeInput = z.object({
  title: z.string().trim().min(3, "Tiêu đề tối thiểu 3 ký tự").max(200),
  note: z.string().trim().max(1000).optional(),
  file,
  signers: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Danh sách người ký không hợp lệ" });
        return z.NEVER;
      }
    })
    .pipe(z.array(envelopeSignerInput).min(1, "Cần ít nhất một người ký").max(20)),
  sealSignerId: z.string().optional().transform((value) => value || undefined),
});

export const signStepInput = z.object({
  envelopeId: z.string().min(1),
  page: z.number().int().min(0),
  rect: z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]),
  pin: z.string().regex(PIN_PATTERN, PIN_HINT).optional().or(z.literal("").transform(() => undefined)),
  previewSha256: z.string().regex(/^[0-9a-f]{64}$/),
  accepted: z.literal(true, { message: "Bạn cần xác nhận đã đọc và chịu trách nhiệm về văn bản" }),
});

export const refuseStepInput = z.object({
  envelopeId: z.string().min(1),
  reason: z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(1000),
});

export const resubmitEnvelopeInput = z.object({ envelopeId: z.string().min(1), file });

export const envelopeIdInput = z.object({ envelopeId: z.string().min(1) });
