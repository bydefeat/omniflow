import type { Metadata } from "next";

import { SignaturesAdmin } from "@/modules/signatures/components/signatures-admin";
import {
  listAllCertificates,
  listAuthorizations,
  listSignerProfiles,
  rootCaConfigured,
  signatureImageDataUrl,
} from "@/modules/signatures/signatures.query";
import { currentLegalRepresentative } from "@/modules/signatures/signatures.service";
import { listUserOptions } from "@/modules/users/users.query";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Chữ ký số" };

export default async function AdminSignaturesPage() {
  await requireRole(ROLES.ADMIN);
  const [certificates, legalRepresentative, sealDataUrl, authorizations, profiles, users, rootConfigured] = await Promise.all([
    listAllCertificates(),
    currentLegalRepresentative(),
    signatureImageDataUrl(null),
    listAuthorizations(),
    listSignerProfiles(),
    listUserOptions(),
    rootCaConfigured(),
  ]);
  return (
    <SignaturesAdmin
      certificates={certificates}
      legalRepresentative={legalRepresentative ?? null}
      sealDataUrl={sealDataUrl}
      authorizations={authorizations}
      profiles={profiles}
      users={users}
      rootConfigured={rootConfigured}
    />
  );
}
