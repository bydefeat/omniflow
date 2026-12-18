import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { hasActivePersonalCertificate } from "@/modules/signatures/signatures.query";
import { EnvelopeView } from "@/modules/signing/components/envelope-view";
import { canAccessEnvelope, getEnvelopeDetail } from "@/modules/signing/signing.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Hồ sơ trình ký" };

export default async function SigningDetailPage({ params }: PageProps<"/workspace/signing/[envelopeId]">) {
  const { user } = await requireSession();
  const { envelopeId } = await params;
  if (!(await canAccessEnvelope(envelopeId, user))) notFound();
  const [envelope, hasCertificate] = await Promise.all([getEnvelopeDetail(envelopeId), hasActivePersonalCertificate(user.id)]);
  if (!envelope) notFound();
  return <EnvelopeView envelope={envelope} viewerId={user.id} hasCertificate={hasCertificate} />;
}
