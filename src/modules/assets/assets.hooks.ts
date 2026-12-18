import { and, eq } from "drizzle-orm";

import { notifications } from "@/modules/notifications/notifications.schema";
import type { db } from "@/shared/libs/db.lib";

import { assetEvents, assetHandoverItems, assetHandovers, assets } from "./assets.schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function pendingHandover(tx: Tx, envelopeId: string) {
  const [handover] = await tx
    .select()
    .from(assetHandovers)
    .where(and(eq(assetHandovers.envelopeId, envelopeId), eq(assetHandovers.status, "PENDING")))
    .for("update");
  return handover;
}

export async function onEnvelopeCompleted(tx: Tx, envelopeId: string, actorId: string) {
  const handover = await pendingHandover(tx, envelopeId);
  if (!handover) return;
  const items = await tx.select().from(assetHandoverItems).where(eq(assetHandoverItems.handoverId, handover.id));
  for (const item of items) {
    await tx
      .update(assets)
      .set({ holderUserId: handover.toUserId, departmentId: handover.toDepartmentId, status: "IN_USE", pendingHandoverId: null })
      .where(eq(assets.id, item.assetId));
    await tx.insert(assetEvents).values({
      assetId: item.assetId,
      action: "HANDED_OVER",
      fromUserId: handover.fromUserId,
      toUserId: handover.toUserId,
      handoverId: handover.id,
      actorId,
      note: `${handover.code}: ${item.condition}`,
    });
  }
  await tx.update(assetHandovers).set({ status: "COMPLETED", completedAt: new Date() }).where(eq(assetHandovers.id, handover.id));
  await tx.insert(notifications).values({
    userId: handover.createdById,
    type: "REQUEST_PROGRESS",
    title: `Đã hoàn tất bàn giao tài sản ${handover.code}`,
    href: "/workspace/assets?tab=handovers",
  });
}

export async function onEnvelopeCancelled(tx: Tx, envelopeId: string) {
  const handover = await pendingHandover(tx, envelopeId);
  if (!handover) return;
  await tx.update(assets).set({ pendingHandoverId: null }).where(eq(assets.pendingHandoverId, handover.id));
  await tx.update(assetHandovers).set({ status: "CANCELLED" }).where(eq(assetHandovers.id, handover.id));
}
