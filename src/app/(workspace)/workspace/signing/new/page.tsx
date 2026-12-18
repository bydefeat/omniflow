import type { Metadata } from "next";

import { listSealCandidates } from "@/modules/signatures/signatures.query";
import { EnvelopeForm } from "@/modules/signing/components/envelope-form";
import { listSignerOptions } from "@/modules/signing/signing.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Trình ký mới" };

export default async function NewSigningPage() {
  const { user } = await requireSession();
  const [users, sealCandidates] = await Promise.all([listSignerOptions(), listSealCandidates()]);
  return <EnvelopeForm viewerId={user.id} users={users} sealCandidates={sealCandidates} />;
}
