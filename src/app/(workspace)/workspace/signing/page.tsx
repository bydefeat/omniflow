import type { Metadata } from "next";

import { EnvelopeList } from "@/modules/signing/components/envelope-list";
import { listEnvelopes } from "@/modules/signing/signing.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Trình ký" };

export default async function SigningPage() {
  const { user } = await requireSession();
  return <EnvelopeList rows={await listEnvelopes(user.id)} />;
}
