import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { IncomingForm } from "@/modules/documents/components/incoming-form";
import { isClerk, listDocumentPeople } from "@/modules/documents/documents.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Vào sổ văn bản đến" };

export default async function NewIncomingPage() {
  const { user } = await requireSession();
  if (!isClerk(user.role)) forbidden();
  const { people } = await listDocumentPeople();
  return (
    <>
      <PageHeader title="Vào sổ văn bản đến" backHref="/workspace/documents/incoming" />
      <IncomingForm leaders={people.filter((p) => p.leader).map((p) => ({ id: p.id, name: p.name, title: p.title }))} />
    </>
  );
}
