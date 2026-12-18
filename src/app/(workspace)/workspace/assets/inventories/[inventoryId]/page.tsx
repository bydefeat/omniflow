import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getInventory, isAssetManager } from "@/modules/assets/assets.query";
import { InventoryDetailView } from "@/modules/assets/components/inventory-detail";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Kiểm kê tài sản" };

export default async function InventoryPage({ params }: PageProps<"/workspace/assets/inventories/[inventoryId]">) {
  const { user } = await requireSession();
  const { inventoryId } = await params;
  const detail = await getInventory(inventoryId);
  if (!detail) notFound();
  const manager = isAssetManager(user.role);
  if (!manager && !detail.inventory.councilIds.includes(user.id)) notFound();
  return <InventoryDetailView detail={detail} manager={manager} viewerId={user.id} />;
}
