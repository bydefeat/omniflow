import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { OutgoingForm } from "@/modules/documents/components/outgoing-form";
import { getOutgoingDetail, listDocumentPeople } from "@/modules/documents/documents.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Sửa dự thảo" };

export default async function EditOutgoingPage({ params }: PageProps<"/workspace/documents/outgoing/[documentId]/edit">) {
  const { documentId } = await params;
  const { user } = await requireSession();
  const [detail, { people, departments }] = await Promise.all([getOutgoingDetail(documentId), listDocumentPeople()]);
  if (!detail || detail.doc.drafterId !== user.id || detail.doc.status !== "DRAFT") notFound();
  const { doc } = detail;
  return (
    <>
      <PageHeader title="Sửa dự thảo" subtitle={doc.subject} backHref={`/workspace/documents/outgoing/${doc.id}`} />
      <OutgoingForm
        id={doc.id}
        people={people}
        departments={departments}
        initial={{
          kind: doc.kind,
          subject: doc.subject,
          urgency: doc.urgency,
          recipients: doc.recipients,
          bases: doc.content.bases?.join("\n") ?? "",
          paragraphs: doc.content.paragraphs?.join("\n") ?? "",
          authority: doc.content.authority,
          articles: doc.content.articles?.join("\n") ?? "",
          receivers: doc.receivers,
          copies: doc.copies,
          reviewerId: doc.reviewerId ?? undefined,
          signerId: doc.signerId,
          signMode: doc.signMode,
          authorityTitle: doc.authorityTitle ?? undefined,
          signerTitle: doc.signerTitle,
          distribution: detail.distributions.map((d) => (d.userId ? `u:${d.userId}` : `d:${d.departmentId}`)),
        }}
      />
    </>
  );
}
