import { z } from "zod";

import { DOCUMENT_KINDS, SIGN_MODES, URGENCIES } from "./documents.constant";

const text = (max: number, message = "Vui lòng nhập nội dung") => z.string().trim().min(1, message).max(max, `Tối đa ${max} ký tự`);
const lines = (max: number) => z.array(z.string().trim().max(max, `Mỗi dòng tối đa ${max} ký tự`)).max(50).transform((v) => v.filter(Boolean));
const target = z.string().regex(/^[ud]:.+$/, "Nơi nhận không hợp lệ");

export const RESPONSIBILITY_TEXT = "Tôi đã đọc toàn bộ nội dung và chịu trách nhiệm trước pháp luật về văn bản này";

const responsibility = z.literal(true, { error: `Vui lòng xác nhận: ${RESPONSIBILITY_TEXT}` });

export const outgoingDraftInput = z
  .object({
    id: z.string().optional(),
    kind: z.enum(DOCUMENT_KINDS),
    subject: text(500, "Vui lòng nhập trích yếu"),
    urgency: z.enum(URGENCIES),
    recipients: lines(300),
    bases: lines(1000),
    paragraphs: lines(5000),
    authority: z.string().trim().max(200).optional(),
    articles: lines(5000),
    receivers: lines(300),
    copies: z.number().int().min(1).max(99),
    reviewerId: z.string().min(1, "Vui lòng chọn lãnh đạo đơn vị ký nháy"),
    signerId: z.string().min(1, "Vui lòng chọn người ký"),
    signMode: z.enum(SIGN_MODES),
    authorityTitle: z.string().trim().max(150).optional(),
    signerTitle: text(150, "Vui lòng nhập chức vụ người ký"),
    distribution: z.array(target).max(100),
    repliesToId: z.string().optional(),
    correctsId: z.string().optional(),
  })
  .refine((v) => v.signMode === "DIRECT" || Boolean(v.authorityTitle), {
    message: "Ký thay, thừa lệnh, thừa ủy quyền phải ghi chức vụ của người đứng đầu",
    path: ["authorityTitle"],
  })
  .refine((v) => v.kind !== "QUYET_DINH" || v.articles.length > 0, {
    message: "Quyết định phải có ít nhất một điều",
    path: ["articles"],
  });

export type OutgoingDraftInput = z.input<typeof outgoingDraftInput>;

export const documentIdInput = z.object({ id: z.string().min(1) });

export const reasonInput = z.object({ id: z.string().min(1), reason: text(500, "Vui lòng nhập lý do") });

export const commentInput = z.object({ id: z.string().min(1), comment: text(2000) });

const slotSchema = z.object({
  name: z.string().min(1).max(50),
  page: z.number().int().min(0),
  rect: z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]),
});

export const signInput = z.object({
  id: z.string().min(1),
  pin: z.string().regex(/^\d{6,8}$/, "Mã PIN gồm 6 đến 8 chữ số"),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  accept: responsibility,
  slot: slotSchema.optional(),
});

export const issueInput = z.object({
  id: z.string().min(1),
  registerId: z.string().min(1, "Vui lòng chọn sổ văn bản đi"),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  accept: responsibility,
  slot: slotSchema.optional(),
});

export const consultInput = z.object({
  id: z.string().min(1),
  consulteeIds: z.array(z.string().min(1)).min(1, "Chọn ít nhất một người").max(20),
  question: text(1000),
});

export const answerInput = z.object({ consultationId: z.string().min(1), answer: text(2000) });

export const MAX_DOCUMENT_FILE_BYTES = 10 * 1024 * 1024;

const fileField = z
  .instanceof(File, { message: "Vui lòng chọn tệp" })
  .refine((f) => f.size > 0, "Tệp rỗng")
  .refine((f) => f.size <= MAX_DOCUMENT_FILE_BYTES, "Tệp tối đa 10 MB");

export const uploadDraftInput = z.object({ id: z.string().min(1), file: fileField });

export const incomingInput = z.object({
  senderName: text(200, "Vui lòng nhập cơ quan gửi"),
  originalSymbol: text(60, "Vui lòng nhập số, ký hiệu"),
  originalDate: z.iso.date("Ngày văn bản không hợp lệ"),
  kindName: text(100, "Vui lòng nhập tên loại"),
  subject: text(500, "Vui lòng nhập trích yếu"),
  urgency: z.enum(URGENCIES),
  leaderId: z.string().optional().transform((v) => v || undefined),
  file: fileField,
});

export const sendToLeaderInput = z.object({ id: z.string().min(1), leaderId: z.string().min(1, "Vui lòng chọn lãnh đạo") });

export const directInput = z.object({
  id: z.string().min(1),
  directive: text(2000, "Vui lòng ghi ý kiến chỉ đạo"),
  lead: target,
  coordinators: z.array(target).max(30),
  informed: z.array(target).max(50),
  deadline: z.iso.date("Hạn xử lý không hợp lệ"),
});

export const forwardInput = z.object({ id: z.string().min(1), lead: target, comment: text(1000, "Vui lòng nhập lý do chuyển") });

export const completeInput = z.object({ id: z.string().min(1), result: text(2000, "Vui lòng nhập kết quả giải quyết") });

export const settingsInput = z.object({
  parentName: z.string().trim().max(200).optional(),
  name: text(200, "Vui lòng nhập tên cơ quan"),
  abbreviation: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập chữ viết tắt")
    .max(20)
    .regex(/^[A-ZĐ0-9]+$/, "Chữ viết tắt in hoa, không dấu cách"),
  place: text(100, "Vui lòng nhập địa danh"),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().max(100).optional(),
  website: z.string().trim().max(100).optional(),
  legalRepresentativeId: z.string().optional(),
  legalRepresentativeTitle: z.string().trim().max(150).optional(),
});

export const registerInput = z.object({
  year: z.number().int().min(2000).max(2100),
  direction: z.enum(["OUT", "IN"]),
  code: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[A-Z0-9-]+$/, "Mã sổ in hoa, không dấu"),
  name: text(150, "Vui lòng nhập tên sổ"),
});
