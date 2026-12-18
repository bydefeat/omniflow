import type { Metadata } from "next";

import { OutgoingForm } from "@/modules/documents/components/outgoing-form";
import { getOutgoingDetail, listDocumentPeople } from "@/modules/documents/documents.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Soạn văn bản đi" };

export default async function NewOutgoingPage({ searchParams }: PageProps<"/workspace/documents/outgoing/new">) {
  const params = await searchParams;
  const correctsId = typeof params.corrects === "string" ? params.corrects : undefined;
  const repliesToId = typeof params.replyTo === "string" ? params.replyTo : undefined;
  await requireSession();
  const [{ people, departments }, corrected] = await Promise.all([listDocumentPeople(), correctsId ? getOutgoingDetail(correctsId) : null]);
  const base = corrected?.doc;
  return (
    <>
      <PageHeader title={base ? `Đính chính / thay thế ${base.symbol ?? ""}` : "Soạn văn bản đi"} backHref="/workspace/documents/outgoing" />
      <OutgoingForm
        people={people}
        departments={departments}
        correctsId={base?.id}
        repliesToId={repliesToId}
        initial={{
          kind: base?.kind ?? "CONG_VAN",
          subject: base?.subject ?? "",
          urgency: base?.urgency ?? "NORMAL",
          recipients: base?.recipients ?? [],
          bases: base?.content.bases?.join("\n") ?? "",
          paragraphs: base?.content.paragraphs?.join("\n") ?? "",
          authority: base?.content.authority,
          articles: base?.content.articles?.join("\n") ?? "",
          receivers: base?.receivers ?? ["Như trên"],
          copies: base?.copies ?? 2,
          reviewerId: base?.reviewerId ?? undefined,
          signerId: base?.signerId,
          signMode: base?.signMode ?? "DIRECT",
          authorityTitle: base?.authorityTitle ?? undefined,
          signerTitle: base?.signerTitle ?? "",
          distribution: [],
        }}
      />
    </>
  );
}
