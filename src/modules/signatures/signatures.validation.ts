import { z } from "zod";

import { PIN_HINT, PIN_PATTERN } from "./signatures.constant";

const pin = z.string().regex(PIN_PATTERN, PIN_HINT);

export const activateCertificateInput = z.object({ pin });

export const changePinInput = z.object({ currentPin: z.string().min(1, "Vui lòng nhập PIN hiện tại"), newPin: pin });

export const revokeCertificateInput = z.object({
  certificateId: z.string().min(1),
  reason: z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(300, "Tối đa 300 ký tự"),
});

export const signatureImageInput = z.object({ file: z.instanceof(File, { message: "Vui lòng chọn ảnh PNG" }) });

export const legalRepresentativeInput = z.object({
  userId: z.string().min(1, "Vui lòng chọn người đại diện"),
  title: z.string().trim().min(2, "Vui lòng nhập chức vụ").max(100),
});

export const signerProfileInput = z.object({
  userId: z.string().min(1),
  title: z.string().trim().min(2, "Vui lòng nhập chức danh").max(100),
  isDeputy: z.boolean(),
});

export const authorizationInput = z
  .object({
    grantorId: z.string().min(1, "Vui lòng chọn người ủy quyền"),
    granteeId: z.string().min(1, "Vui lòng chọn người được ủy quyền"),
    scope: z.enum(["ORGANIZATION_SEAL", "SIGN_ON_BEHALF"]),
    validFrom: z.coerce.date(),
    validTo: z.coerce.date(),
    documentNumber: z.string().trim().min(1, "Vui lòng nhập số văn bản ủy quyền").max(50),
    file: z.instanceof(File).optional(),
  })
  .refine((v) => v.validTo > v.validFrom, { message: "Ngày hết hạn phải sau ngày hiệu lực", path: ["validTo"] });

export const revokeAuthorizationInput = z.object({
  authorizationId: z.string().min(1),
  reason: z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(300),
});
