import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CaseFileDetailView } from "@/modules/records/components/case-file-detail";
import { attachableDocuments, canManageFile, getCaseFile, recordsAccess } from "@/modules/records/records.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Hồ sơ" };

export default async function CaseFilePage({ params }: PageProps<"/workspace/records/[caseFileId]">) {
  const { user } = await requireSession();
  const { caseFileId } = await params;
  const detail = await getCaseFile(caseFileId);
  if (!detail) notFound();
  const access = await recordsAccess(user);
  if (!canManageFile(user, access, detail.file)) notFound();
  const attachable = detail.file.status === "OPEN" ? await attachableDocuments(access, detail.file.ownerDepartmentId) : null;
  return (
    <CaseFileDetailView
      viewerId={user.id}
      detail={detail}
      attachable={attachable}
      clerk={access.clerk}
      canReopen={access.clerk || access.headed.includes(detail.file.ownerDepartmentId)}
    />
  );
}
