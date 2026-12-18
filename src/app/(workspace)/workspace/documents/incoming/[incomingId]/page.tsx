import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { IncomingDetailView } from "@/modules/documents/components/incoming-detail";
import { canViewIncoming, getIncomingDetail, isClerk, listDocumentPeople } from "@/modules/documents/documents.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Văn bản đến" };

export default async function IncomingDetailPage({ params }: PageProps<"/workspace/documents/incoming/[incomingId]">) {
  const { incomingId } = await params;
  const { user } = await requireSession();
  if (!(await canViewIncoming(incomingId, user))) notFound();
  const [detail, { people, departments }] = await Promise.all([getIncomingDetail(incomingId), listDocumentPeople()]);
  if (!detail) notFound();
  return (
    <IncomingDetailView
      detail={detail}
      me={{ id: user.id, departmentId: user.departmentId, clerk: isClerk(user.role) }}
      leaders={people.filter((p) => p.leader).map((p) => ({ value: p.id, label: `${p.name} – ${p.title}` }))}
      targets={[
        { label: "Đơn vị", options: departments.map((d) => ({ value: `d:${d.id}`, label: d.name })) },
        { label: "Cá nhân", options: people.map((p) => ({ value: `u:${p.id}`, label: `${p.name} – ${p.title}, ${p.departmentName}` })) },
      ]}
    />
  );
}
