import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { eq } from "drizzle-orm";

import { user } from "@/modules/schema";
import { getRootCa } from "@/modules/signatures/signatures.ca";
import { renderSamplePdf } from "@/modules/signatures/signatures.sample";
import { DEMO_SIGNING_PIN, seedSignatures } from "@/modules/signatures/signatures.seed";
import { signPdfAsOrganization, signPdfAsPerson, verifyPdf } from "@/modules/signatures/signatures.service";
import { db } from "@/shared/libs/db.lib";

const signers = [
  { email: "truongphong.it@omniflow.local", title: "Trưởng phòng CNTT", mode: "DIRECT" as const, reason: "Trình ký" },
  { email: "ceo@omniflow.local", title: "Giám đốc", mode: "DIRECT" as const, reason: "Phê duyệt" },
];

async function main() {
  await seedSignatures(signers.map((s) => s.email));
  const { slots, pdf: unsigned } = await renderSamplePdf();
  let pdf: Uint8Array = unsigned;

  for (const [i, signer] of signers.entries()) {
    const [row] = await db.select({ id: user.id, name: user.name }).from(user).where(eq(user.email, signer.email));
    const result = await signPdfAsPerson({
      pdf,
      slot: slots[i],
      signerUserId: row.id,
      pin: DEMO_SIGNING_PIN,
      reason: signer.reason,
      appearance: { signerName: row.name, title: signer.title, mode: signer.mode, signedAt: new Date() },
    });
    pdf = result.pdf;
    console.info(`Đã ký ${slots[i].name} bởi ${row.name}, sha256 ${result.sha256}`);
  }
  const [ceo] = await db.select({ id: user.id }).from(user).where(eq(user.email, "ceo@omniflow.local"));
  const organization = await signPdfAsOrganization({
    pdf,
    slot: slots[2],
    reason: "Ký số của cơ quan, tổ chức",
    actorUserId: ceo.id,
  });
  pdf = organization.pdf;

  const result = await verifyPdf(pdf);
  console.info(JSON.stringify(result, null, 2));

  const out = path.join(process.cwd(), "docs", "samples");
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, "signed-demo.pdf"), pdf);
  await writeFile(path.join(out, "signed-demo-root-ca.crt"), (await getRootCa()).certificatePem);
  console.info(`Đã ghi ${path.join(out, "signed-demo.pdf")}`);
  return result.valid;
}

main()
  .then((valid) => process.exit(valid ? 0 : 1))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
