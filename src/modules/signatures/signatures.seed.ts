import { and, eq, inArray, isNull } from "drizzle-orm";

import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { ensureRootCa } from "./signatures.ca";
import { demoSealPng, demoSignaturePng } from "./signatures.sample";
import { signingCertificates, userSignatureImages } from "./signatures.schema";
import { issueOrganizationCertificate, issuePersonCertificate, setSignatureImage, SYSTEM_ACTOR } from "./signatures.service";

export const DEMO_SIGNING_PIN = "123456";

export const DEMO_SIGNERS = [
  "ceo@omniflow.local",
  "cfo@omniflow.local",
  "truongphong.it@omniflow.local",
  "phophong.it@omniflow.local",
  "ketoan@omniflow.local",
  "ketoan2@omniflow.local",
  "nhanvien.it@omniflow.local",
  "nhanvien2.it@omniflow.local",
];

export async function ensureOrganizationCertificate() {
  const [active] = await db
    .select({ serialNumber: signingCertificates.serialNumber })
    .from(signingCertificates)
    .where(and(eq(signingCertificates.kind, "ORGANIZATION"), eq(signingCertificates.status, "ACTIVE")));
  if (active) return { created: false, serialNumber: active.serialNumber };
  const issued = await issueOrganizationCertificate(SYSTEM_ACTOR);
  return { created: true, serialNumber: issued.serialNumber };
}

async function hasImage(userId: string | null) {
  const [row] = await db
    .select({ id: userSignatureImages.id })
    .from(userSignatureImages)
    .where(userId ? eq(userSignatureImages.userId, userId) : isNull(userSignatureImages.userId));
  return Boolean(row);
}

export async function seedSignatures(emails: readonly string[] = DEMO_SIGNERS, pin = DEMO_SIGNING_PIN) {
  await ensureRootCa();
  await ensureOrganizationCertificate();
  if (!(await hasImage(null))) await setSignatureImage(SYSTEM_ACTOR, null, demoSealPng());
  const users = await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.email, [...emails]));
  for (const [i, { id, email }] of users.entries()) {
    const [active] = await db
      .select({ id: signingCertificates.id })
      .from(signingCertificates)
      .where(and(eq(signingCertificates.userId, id), eq(signingCertificates.status, "ACTIVE")));
    if (!active) {
      await issuePersonCertificate(id, pin);
      console.info(`  + chứng thư số ${email}`);
    }
    if (!(await hasImage(id))) await setSignatureImage(SYSTEM_ACTOR, id, demoSignaturePng((i % 3) + 1));
  }
}
