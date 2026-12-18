import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AssetDetailView } from "@/modules/assets/components/asset-detail";
import { assetSchedule, canViewAsset, getAssetDetail, isAssetManager, listDisposals } from "@/modules/assets/assets.query";
import { listDocumentPeople } from "@/modules/documents/documents.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Chi tiết tài sản" };

export default async function AssetDetailPage({ params }: PageProps<"/workspace/assets/[assetId]">) {
  const { user } = await requireSession();
  const { assetId } = await params;
  if (!(await canViewAsset(assetId, user))) notFound();
  const detail = await getAssetDetail(assetId);
  if (!detail) notFound();
  const manager = isAssetManager(user.role);
  const [schedule, people, disposals] = await Promise.all([
    assetSchedule(detail.asset),
    manager ? listDocumentPeople().then((r) => r.people) : [],
    manager ? listDisposals() : [],
  ]);
  const openDisposal = disposals.find((d) => d.assetId === assetId && (d.status === "SIGNING" || d.status === "SIGNED"));
  return <AssetDetailView detail={detail} manager={manager} schedule={schedule} people={people} openDisposalCode={openDisposal?.code ?? null} />;
}
