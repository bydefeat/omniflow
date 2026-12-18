import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { listDocumentPeople } from "@/modules/documents/documents.query";
import { vietnamToday } from "@/modules/documents/documents.service";
import { DestructionView } from "@/modules/records/components/destruction-view";
import { isRecordsDirector, listDestructions, listExpiredFiles, recordsAccess } from "@/modules/records/records.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tiêu hủy tài liệu hết giá trị" };

export default async function DestructionsPage() {
  const { user } = await requireSession();
  const access = await recordsAccess(user);
  const director = isRecordsDirector(user.role);
  if (!access.clerk && !director) notFound();
  const today = vietnamToday();
  const [expired, destructions, directory] = await Promise.all([
    listExpiredFiles(today),
    listDestructions(),
    access.clerk ? listDocumentPeople() : null,
  ]);
  return (
    <DestructionView
      viewerId={user.id}
      clerk={access.clerk}
      director={director}
      today={today}
      expired={expired}
      destructions={destructions}
      people={directory?.people ?? []}
    />
  );
}
