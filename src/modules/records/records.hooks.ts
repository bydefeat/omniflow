import { and, eq, sql } from "drizzle-orm";

import { notifications } from "@/modules/notifications/notifications.schema";
import { user } from "@/modules/users/users.schema";
import type { db } from "@/shared/libs/db.lib";

import { archiveTransfers, caseFiles, recordDestructions } from "./records.schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function onRecordsEnvelopeCompleted(tx: Tx, envelopeId: string) {
  const [transfer] = await tx
    .update(archiveTransfers)
    .set({ status: "COMPLETED", completedAt: new Date() })
    .where(and(eq(archiveTransfers.envelopeId, envelopeId), eq(archiveTransfers.status, "SIGNING")))
    .returning();
  if (transfer) {
    await tx
      .update(caseFiles)
      .set({ status: "ARCHIVED", archivedAt: new Date(), archivedById: transfer.receiverId })
      .where(and(eq(caseFiles.archiveTransferId, transfer.id), eq(caseFiles.status, "CLOSED")));
    await tx.insert(notifications).values({
      userId: transfer.createdById,
      type: "REQUEST_PROGRESS",
      title: `Đã giao nhận hồ sơ vào Lưu trữ cơ quan: ${transfer.code}`,
      href: "/workspace/records",
    });
  }
  const [destruction] = await tx
    .update(recordDestructions)
    .set({ status: "APPRAISED" })
    .where(and(eq(recordDestructions.envelopeId, envelopeId), eq(recordDestructions.status, "APPRAISING")))
    .returning();
  if (destruction) {
    const directors = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(sql`${user.role} ~ '(^|,) *ceo *(,|$)'`, sql`${user.banned} is not true`));
    await tx.insert(notifications).values(
      [...new Set([destruction.createdById, ...directors.map((d) => d.id)])].map((userId) => ({
        userId,
        type: "REQUEST_PROGRESS" as const,
        title: `Hội đồng xác định giá trị tài liệu đã ký biên bản ${destruction.code}, chờ quyết định hủy`,
        href: "/workspace/records/destructions",
      })),
    );
  }
}

export async function onRecordsEnvelopeCancelled(tx: Tx, envelopeId: string) {
  const [transfer] = await tx
    .update(archiveTransfers)
    .set({ status: "CANCELLED" })
    .where(and(eq(archiveTransfers.envelopeId, envelopeId), eq(archiveTransfers.status, "SIGNING")))
    .returning({ id: archiveTransfers.id });
  if (transfer) await tx.update(caseFiles).set({ archiveTransferId: null }).where(eq(caseFiles.archiveTransferId, transfer.id));
  const [destruction] = await tx
    .update(recordDestructions)
    .set({ status: "CANCELLED" })
    .where(and(eq(recordDestructions.envelopeId, envelopeId), eq(recordDestructions.status, "APPRAISING")))
    .returning({ id: recordDestructions.id });
  if (destruction) await tx.update(caseFiles).set({ destructionId: null }).where(eq(caseFiles.destructionId, destruction.id));
}

export async function onDestructionDecisionIssued(tx: Tx, documentId: string, symbol: string, issuedOn: string) {
  const [destruction] = await tx
    .update(recordDestructions)
    .set({ status: "DECIDED", decisionNumber: symbol.slice(0, 50), decisionDate: issuedOn })
    .where(and(eq(recordDestructions.decisionDocumentId, documentId), eq(recordDestructions.status, "APPRAISED")))
    .returning();
  if (!destruction) return;
  await tx.insert(notifications).values({
    userId: destruction.createdById,
    type: "REQUEST_PROGRESS",
    title: `Đã ban hành QĐ ${symbol} hủy tài liệu ${destruction.code}, tổ chức hủy và lập biên bản`,
    href: "/workspace/records/destructions",
  });
}
