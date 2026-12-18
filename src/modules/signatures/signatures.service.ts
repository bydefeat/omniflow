import { createHash } from "node:crypto";

import type { OrganizationSignInput, PersonSignInput, SignResult, VerifyResult } from "./signatures.contract";

const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

export async function signPdfAsPerson(input: PersonSignInput): Promise<SignResult> {
  return { pdf: input.pdf, certificateId: `stub-${input.signerUserId}`, sha256: sha256(input.pdf) };
}

export async function signPdfAsOrganization(input: OrganizationSignInput & { actorUserId: string }): Promise<SignResult> {
  return { pdf: input.pdf, certificateId: "stub-organization", sha256: sha256(input.pdf) };
}

export async function verifyPdf(pdf: Uint8Array): Promise<VerifyResult> {
  void pdf;
  return { valid: false, signatures: [], problems: ["Chưa có mô-đun ký số: tệp chưa được kiểm tra chữ ký"] };
}
