import { eq } from "drizzle-orm";

import type { db } from "@/shared/libs/db.lib";
import { computeLine, computeTotals, normalizeQuantity, parseVnd } from "@/shared/libs/money.lib";

import { requestItems, requests } from "./requests.schema";
import type { LineItemInput } from "./requests.validation";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function replaceItems(tx: Tx, requestId: string, items: LineItemInput[], hasLineItems: boolean) {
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
