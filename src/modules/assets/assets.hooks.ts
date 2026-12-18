import { and, eq, inArray, sql } from "drizzle-orm";

import { notifications } from "@/modules/notifications/notifications.schema";
import { user } from "@/modules/users/users.schema";
import type { db } from "@/shared/libs/db.lib";

import { formatVnd } from "@/shared/libs/money.lib";

import { COUNT_RESULT_META } from "./assets.constant";
import { depreciableOf } from "./assets.query";
import {
  assetDisposals,
  assetEvents,
  assetHandoverItems,
  assetHandovers,
  assetInventories,
  assetInventoryLines,
  assets,
} from "./assets.schema";
import { countDiscrepancy, residualAt } from "./assets.service";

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
  const damaged = lines.filter((l) => l.result === "DAMAGED").map((l) => l.assetId);
  if (damaged.length) {
    await tx
      .update(assets)
      .set({ status: "BROKEN" })
      .where(and(inArray(assets.id, damaged), inArray(assets.status, ["IN_USE", "IN_STOCK"])));
    const managers = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(sql`${user.role} ~ '(^|,) *office_manager *(,|$)'`, sql`${user.banned} is not true`));
    if (managers.length) {
      await tx.insert(notifications).values(
        managers.map((m) => ({
          userId: m.id,
          type: "REQUEST_PROGRESS" as const,
          title: `Kiểm kê ${inventory.code}: ${damaged.length} tài sản hư hỏng, đã chuyển trạng thái Hỏng, chờ sửa`,
          href: `/workspace/assets/inventories/${inventory.id}`,
        })),
      );
    }
  }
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

export async function onDisposalDecisionIssued(tx: Tx, documentId: string, symbol: string, issuedOn: string, actorId: string) {
  const [disposal] = await tx
    .select()
    .from(assetDisposals)
    .where(and(eq(assetDisposals.decisionDocumentId, documentId), eq(assetDisposals.status, "SIGNED")))
    .for("update");
  if (!disposal) return;
  const [asset] = await tx.select().from(assets).where(eq(assets.id, disposal.assetId)).for("update");
  const residual = residualAt(depreciableOf(asset), issuedOn);
  await tx
    .update(assetDisposals)
    .set({ status: "COMPLETED", decisionNumber: symbol.slice(0, 50), decisionDate: issuedOn, residualValue: residual.toString() })
    .where(eq(assetDisposals.id, disposal.id));
  await tx.update(assets).set({ status: "DISPOSED", disposedAt: issuedOn, holderUserId: null }).where(eq(assets.id, asset.id));
  await tx.insert(assetEvents).values({
    assetId: asset.id,
    action: "DISPOSED",
    fromUserId: asset.holderUserId,
    actorId,
    note: `QĐ ${symbol} ngày ${issuedOn.split("-").reverse().join("/")}; giá trị còn lại ${formatVnd(residual)}; thu ${formatVnd(disposal.proceeds ?? "0")}; chi ${formatVnd(disposal.disposalCost ?? "0")}`,
  });
  await tx.insert(notifications).values({
    userId: disposal.createdById,
    type: "REQUEST_PROGRESS",
    title: `Đã ban hành QĐ ${symbol} thanh lý ${asset.code}, tài sản đã ghi giảm`,
    href: "/workspace/assets?tab=disposals",
  });
}
