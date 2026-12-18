import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LeaveBalanceCard } from "@/modules/leave/components/leave-balance-card";
import { getCurrentLeaveBalance } from "@/modules/leave/leave.query";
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
  const [certificates, imageDataUrl, signerProfile, authorizations, rootConfigured, leave] = await Promise.all([
    listOwnCertificates(user.id),
    signatureImageDataUrl(user.id),
    getSignerProfile(user.id),
    listOwnAuthorizations(user.id),
    rootCaConfigured(),
    getCurrentLeaveBalance(user.id),
  ]);
  return (
    <>
      <ProfileView profile={profile} />
      <div className="mt-6">
        <LeaveBalanceCard balance={leave} />
      </div>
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
