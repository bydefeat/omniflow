import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AssetDetailView } from "@/modules/assets/components/asset-detail";
import { canViewAsset, getAssetDetail, isAssetManager } from "@/modules/assets/assets.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Chi tiết tài sản" };

export default async function AssetDetailPage({ params }: PageProps<"/workspace/assets/[assetId]">) {
  const { user } = await requireSession();
  const { assetId } = await params;
  if (!(await canViewAsset(assetId, user))) notFound();
  const detail = await getAssetDetail(assetId);
  if (!detail) notFound();
  return <AssetDetailView detail={detail} manager={isAssetManager(user.role)} />;
}
