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
