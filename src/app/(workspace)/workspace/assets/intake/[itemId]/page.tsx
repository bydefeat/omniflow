import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";

import { IntakeForm } from "@/modules/assets/components/intake-form";
import { isAssetManager, listIntakeCandidates } from "@/modules/assets/assets.query";
import { listDocumentPeople } from "@/modules/documents/documents.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Ghi tăng tài sản" };

export default async function IntakePage({ params }: PageProps<"/workspace/assets/intake/[itemId]">) {
  const { user } = await requireSession();
  if (!isAssetManager(user.role)) forbidden();
  const { itemId } = await params;
  const [candidates, { people, departments }] = await Promise.all([listIntakeCandidates(), listDocumentPeople()]);
  const item = itemId === "manual" ? null : candidates.find((c) => c.itemId === itemId);
  if (item === undefined) notFound();
  return <IntakeForm item={item} people={people} departments={departments} />;
}
