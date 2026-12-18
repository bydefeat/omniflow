import { and, eq, inArray, isNull } from "drizzle-orm";

import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { ensureRootCa } from "./signatures.ca";
import { demoSealPng, demoSignaturePng } from "./signatures.sample";
import { signerProfiles, signingAuthorizations, signingCertificates, userSignatureImages } from "./signatures.schema";
import {
  currentLegalRepresentative,
  issueOrganizationCertificate,
  issuePersonCertificate,
  setLegalRepresentative,
  setSignatureImage,
  SYSTEM_ACTOR,
} from "./signatures.service";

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

const DEMO_TITLES: Record<string, { title: string; isDeputy?: boolean }> = {
  "ceo@omniflow.local": { title: "Tổng giám đốc" },
  "cfo@omniflow.local": { title: "Phó Giám đốc", isDeputy: true },
  "truongphong.it@omniflow.local": { title: "Trưởng phòng Công nghệ thông tin" },
  "phophong.it@omniflow.local": { title: "Phó Trưởng phòng Công nghệ thông tin", isDeputy: true },
  "ketoan@omniflow.local": { title: "Kế toán viên" },
  "ketoan2@omniflow.local": { title: "Kế toán viên" },
  "nhanvien.it@omniflow.local": { title: "Chuyên viên Công nghệ thông tin" },
  "nhanvien2.it@omniflow.local": { title: "Chuyên viên Công nghệ thông tin" },
};

async function idOf(email: string) {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  return row?.id;
}

async function seedDemoAuthorizations() {
  const [ceo, cfo, lead, deputy, clerk] = await Promise.all(
    ["ceo", "cfo", "truongphong.it", "phophong.it", "vanthu"].map((name) => idOf(`${name}@omniflow.local`)),
  );
  if (ceo && !(await currentLegalRepresentative())) await setLegalRepresentative(SYSTEM_ACTOR, ceo, "Tổng giám đốc");
  const validFrom = new Date(Date.now() - 86_400_000);
  const validTo = new Date(Date.now() + 365 * 86_400_000);
  const grants = [
    { grantorId: ceo, granteeId: cfo, scope: "ORGANIZATION_SEAL" as const, documentNumber: "01/GUQ-OMF" },
    { grantorId: lead, granteeId: deputy, scope: "SIGN_ON_BEHALF" as const, documentNumber: "02/GUQ-CNTT" },
    { grantorId: ceo, granteeId: clerk, scope: "ORGANIZATION_SEAL" as const, documentNumber: "03/GUQ-OMF" },
  ];
  for (const { grantorId, granteeId, ...grant } of grants) {
    if (!grantorId || !granteeId) continue;
    const [existing] = await db
      .select({ id: signingAuthorizations.id })
      .from(signingAuthorizations)
      .where(eq(signingAuthorizations.documentNumber, grant.documentNumber));
    if (existing) continue;
    await db.insert(signingAuthorizations).values({ ...grant, grantorId, granteeId, validFrom, validTo, createdById: SYSTEM_ACTOR.id });
  }
}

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
  await seedDemoAuthorizations();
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
    const profile = DEMO_TITLES[email];
    if (profile) {
      await db
        .insert(signerProfiles)
        .values({ userId: id, title: profile.title, isDeputy: profile.isDeputy ?? false })
        .onConflictDoNothing();
    }
    if (!(await hasImage(id))) await setSignatureImage(SYSTEM_ACTOR, id, demoSignaturePng((i % 3) + 1));
  }
}
