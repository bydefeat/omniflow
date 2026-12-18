import { z } from "zod";

import { URGENCIES } from "@/modules/request-types/request-types.validation";
import { computeLine, isPositiveQuantity, VAT_RATES, type VatRate } from "@/shared/libs/money.lib";

export const MAX_LINE_TOTAL = 10n ** 15n - 1n;

const QUANTITY_TEXT = /^\d{1,8}(\.\d{1,2})?$/;
const VND_TEXT = /^\d{1,15}$/;

const safeLineTotal = (item: { quantity: string; unitPrice: string; vatRate: VatRate }) => {
  try {
    return computeLine(item).totalAmount;
  } catch {
    return null;
  }
};

export const lineItemInput = z
  .object({
    name: z.string().trim().min(1, "Nhập tên hạng mục").max(200),
    unit: z.string().trim().min(1, "Nhập đơn vị tính").max(20),
    quantity: z
      .string("Nhập số lượng")
      .trim()
      .regex(QUANTITY_TEXT, "Số lượng tối đa 8 chữ số và 2 chữ số thập phân")
      .refine(isPositiveQuantity, "Số lượng phải lớn hơn 0"),
    unitPrice: z.string("Nhập đơn giá").trim().regex(VND_TEXT, "Đơn giá là số nguyên đồng, không âm"),
    vatRate: z.enum(VAT_RATES, "Chọn thuế suất"),
  })
  .refine((item) => {
    const total = safeLineTotal(item);
    return total !== null && total <= MAX_LINE_TOTAL;
  }, {
    message: "Thành tiền vượt quá giới hạn cho phép",
    path: ["unitPrice"],
  });

const draftFields = {
  title: z.string().trim().min(1, "Vui lòng nhập tiêu đề").max(200),
  reason: z.string().trim().min(1, "Vui lòng nhập lý do").max(5000),
  formData: z.record(z.string(), z.unknown()).default({}),
  urgency: z.enum(URGENCIES).optional(),
  followerIds: z.array(z.string().min(1)).max(20, "Tối đa 20 người theo dõi").default([]),
  items: z
    .array(lineItemInput)
    .max(100, "Tối đa 100 hạng mục")
    .refine(
      (items) => items.reduce((sum, i) => sum + (safeLineTotal(i) ?? MAX_LINE_TOTAL + 1n), 0n) <= MAX_LINE_TOTAL,
      "Tổng tiền vượt quá giới hạn cho phép",
    )
    .default([]),
};

export const requestDraftInput = z.object({
  ...draftFields,
  requestTypeId: z.string().min(1, "Vui lòng chọn loại đơn"),
});

export const requestDraftUpdateInput = z.object({
  ...draftFields,
  id: z.string().min(1),
});

export const requestIdInput = z.object({ requestId: z.string().min(1) });

export const attachmentUploadInput = z.object({
  requestId: z.string().min(1),
  file: z.instanceof(File),
});

export const cloneInput = z.object({ requestId: z.string().min(1) });

export const attachmentIdInput = z.object({ attachmentId: z.string().min(1) });

export type LineItemInput = z.infer<typeof lineItemInput>;
export type RequestDraftInput = z.input<typeof requestDraftInput>;
