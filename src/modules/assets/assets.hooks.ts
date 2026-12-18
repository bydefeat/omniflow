import { and, eq, sql } from "drizzle-orm";

import { notifications } from "@/modules/notifications/notifications.schema";
import { user } from "@/modules/users/users.schema";
import type { db } from "@/shared/libs/db.lib";

import { COUNT_RESULT_META } from "./assets.constant";
import {
  assetDisposals,
  assetEvents,
  assetHandoverItems,
  assetHandovers,
  assetInventories,
  assetInventoryLines,
  assets,
} from "./assets.schema";
import { countDiscrepancy } from "./assets.service";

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
  await completeInventory(tx, envelopeId, actorId);
  await completeDisposalMinutes(tx, envelopeId);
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
  await tx
    .update(assetInventories)
    .set({ status: "COUNTING", envelopeId: null })
    .where(and(eq(assetInventories.envelopeId, envelopeId), eq(assetInventories.status, "SIGNING")));
  await tx
    .update(assetDisposals)
    .set({ status: "CANCELLED" })
    .where(and(eq(assetDisposals.envelopeId, envelopeId), eq(assetDisposals.status, "SIGNING")));
  const handover = await pendingHandover(tx, envelopeId);
  if (!handover) return;
  await tx.update(assets).set({ pendingHandoverId: null }).where(eq(assets.pendingHandoverId, handover.id));
  await tx.update(assetHandovers).set({ status: "CANCELLED" }).where(eq(assetHandovers.id, handover.id));
}

async function completeInventory(tx: Tx, envelopeId: string, actorId: string) {
  const [inventory] = await tx
    .update(assetInventories)
    .set({ status: "COMPLETED", completedAt: new Date() })
    .where(and(eq(assetInventories.envelopeId, envelopeId), eq(assetInventories.status, "SIGNING")))
    .returning();
  if (!inventory) return;
  const lines = await tx.select().from(assetInventoryLines).where(eq(assetInventoryLines.inventoryId, inventory.id));
  if (lines.length) {
    await tx.insert(assetEvents).values(
      lines.map((line) => ({
        assetId: line.assetId,
        action: "COUNTED" as const,
        actorId,
        note: [inventory.code, COUNT_RESULT_META[line.result!].label, line.condition, countDiscrepancy(line)].filter(Boolean).join(" · "),
      })),
    );
  }
  await tx.insert(notifications).values({
    userId: inventory.createdById,
    type: "REQUEST_PROGRESS",
    title: `Ban kiểm kê đã ký biên bản ${inventory.code}`,
    href: `/workspace/assets/inventories/${inventory.id}`,
  });
}

async function completeDisposalMinutes(tx: Tx, envelopeId: string) {
  const [disposal] = await tx
    .update(assetDisposals)
    .set({ status: "SIGNED" })
    .where(and(eq(assetDisposals.envelopeId, envelopeId), eq(assetDisposals.status, "SIGNING")))
    .returning();
  if (!disposal) return;
  const directors = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(sql`${user.role} ~ '(^|,) *ceo *(,|$)'`, sql`${user.banned} is not true`));
  await tx.insert(notifications).values(
    [...new Set([disposal.createdById, ...directors.map((d) => d.id)])].map((userId) => ({
      userId,
      type: "REQUEST_PROGRESS" as const,
      title: `Ban thanh lý đã ký biên bản ${disposal.code}, chờ quyết định thanh lý`,
      href: "/workspace/assets?tab=disposals",
    })),
  );
}
