import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { OutgoingDetailView } from "@/modules/documents/components/outgoing-detail";
import { CLERK_ROLE } from "@/modules/documents/documents.constant";
import { canViewOutgoing, getOutgoingDetail, isClerk, listDocumentPeople, listRegisters } from "@/modules/documents/documents.query";
import { vietnamYear } from "@/modules/documents/documents.service";
import { hasRole } from "@/shared/libs/role.lib";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Văn bản đi" };

export default async function OutgoingDetailPage({ params }: PageProps<"/workspace/documents/outgoing/[documentId]">) {
  const { documentId } = await params;
  const { user } = await requireSession();
  if (!(await canViewOutgoing(documentId, user))) notFound();
  const [detail, registers, { people }] = await Promise.all([getOutgoingDetail(documentId), listRegisters("OUT"), listDocumentPeople()]);
  if (!detail) notFound();
  const year = vietnamYear();
  return (
    <OutgoingDetailView
      detail={detail}
      me={{ id: user.id, clerk: isClerk(user.role), canIssue: hasRole(user.role, CLERK_ROLE) }}
      registers={registers.filter((r) => r.year === year)}
      people={people.map((p) => ({ id: p.id, name: `${p.name} – ${p.title}` }))}
    />
  );
}
