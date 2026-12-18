import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SignatureSettings } from "@/modules/signatures/components/signature-settings";
import {
  getSignerProfile,
  listOwnAuthorizations,
  listOwnCertificates,
  rootCaConfigured,
  signatureImageDataUrl,
} from "@/modules/signatures/signatures.query";
import { ProfileView } from "@/modules/users/components/profile-view";
import { getUserProfile } from "@/modules/users/users.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Hồ sơ" };

export default async function ProfilePage() {
  const { user } = await requireSession();
  const profile = await getUserProfile(user.id);
  if (!profile) notFound();
  const [certificates, imageDataUrl, signerProfile, authorizations, rootConfigured] = await Promise.all([
    listOwnCertificates(user.id),
    signatureImageDataUrl(user.id),
    getSignerProfile(user.id),
    listOwnAuthorizations(user.id),
    rootCaConfigured(),
  ]);
  return (
    <>
      <ProfileView profile={profile} />
      <SignatureSettings
        certificates={certificates}
        imageDataUrl={imageDataUrl}
        profile={signerProfile}
        authorizations={authorizations}
        rootConfigured={rootConfigured}
      />
    </>
  );
}
