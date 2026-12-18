import { asc, eq } from "drizzle-orm";

import type { db } from "@/shared/libs/db.lib";
import { computeLine, computeTotals, normalizeQuantity, parseVnd } from "@/shared/libs/money.lib";

import { requestFinance } from "@/modules/finance/finance.schema";

import { attachments, requestItems, requests } from "./requests.schema";
import type { LineItemInput } from "./requests.validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function replaceItems(tx: Tx, requestId: string, items: LineItemInput[], hasLineItems: boolean) {
  const before = await tx.select().from(requestItems).where(eq(requestItems.requestId, requestId)).orderBy(asc(requestItems.sortOrder));
  await tx.delete(requestItems).where(eq(requestItems.requestId, requestId));
  const kept = hasLineItems ? items : [];
  const lines = kept.map((item) => computeLine(item));
  const rows = kept.map((item, index) => {
    const line = lines[index];
    return {
      requestId,
      sortOrder: index + 1,
      name: item.name,
      unit: item.unit,
      quantity: normalizeQuantity(item.quantity),
      unitPrice: parseVnd(item.unitPrice).toString(),
      vatRate: item.vatRate,
      amount: line.amount.toString(),
      taxAmount: line.taxAmount.toString(),
      totalAmount: line.totalAmount.toString(),
    };
  });
  if (rows.length > 0) await tx.insert(requestItems).values(rows);
  const key = (r: { name: string; unit: string; quantity: string; unitPrice: string; vatRate: string }) =>
    [r.name, r.unit, normalizeQuantity(r.quantity), r.unitPrice, r.vatRate].join("|");
  if (before.length > 0 && before.map(key).join("\n") !== rows.map(key).join("\n")) {
    await tx.update(requestFinance).set({ acceptanceEnvelopeId: null }).where(eq(requestFinance.requestId, requestId));
    await tx.update(attachments).set({ isAcceptanceRecord: false }).where(eq(attachments.requestId, requestId));
  }
  const totals = hasLineItems ? computeTotals(lines) : null;
  await tx
    .update(requests)
    .set({
      subtotalAmount: totals?.amount.toString() ?? null,
      taxAmount: totals?.taxAmount.toString() ?? null,
      totalAmount: totals?.totalAmount.toString() ?? null,
    })
    .where(eq(requests.id, requestId));
}
