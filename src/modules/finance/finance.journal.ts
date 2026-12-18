import { createHash } from "node:crypto";

import type { Vnd } from "@/shared/libs/money.lib";

import type { PostingLine } from "./finance.constant";

export type VoucherContent = { code: string; amount: string; payeeName: string; postings: PostingLine[] | null; requestId: string };

export function canonicalVoucherContent(content: VoucherContent) {
  return JSON.stringify({
    code: content.code,
    amount: BigInt(content.amount).toString(),
    payeeName: content.payeeName,
    postings: (content.postings ?? []).map((l) => ({ side: l.side, account: l.account, amount: BigInt(l.amount).toString() })),
    requestId: content.requestId,
  });
}

export function voucherContentHash(content: VoucherContent) {
  return createHash("sha256").update(canonicalVoucherContent(content), "utf8").digest("hex");
}

export function contentSeals(current: string, seals: { slot: string; hash: string | null }[]) {
  return seals.filter((s): s is { slot: string; hash: string } => Boolean(s.hash)).map((s) => ({ ...s, prefix: s.hash.slice(0, 16), intact: s.hash === current }));
}

export type JournalVoucher = { id: string; code: string; date: string; description: string; postings: PostingLine[] | null };
export type JournalLine = { key: string; voucherId: string; code: string; date: string; description: string; side: PostingLine["side"]; account: string; amount: Vnd };

export function isPeriodMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function journalLines(vouchers: JournalVoucher[], account?: string): JournalLine[] {
  return vouchers.flatMap((v) =>
    (v.postings ?? [])
      .map((l, i) => ({ key: `${v.id}:${i}`, voucherId: v.id, code: v.code, date: v.date, description: v.description, side: l.side, account: l.account, amount: BigInt(l.amount) }))
      .filter((l) => !account || l.account.startsWith(account)),
  );
}

export function ledgerSummary(lines: JournalLine[], period: string) {
  let opening = 0n;
  let debit = 0n;
  let credit = 0n;
  const inPeriod: JournalLine[] = [];
  for (const l of lines) {
    const month = l.date.slice(0, 7);
    if (month > period) continue;
    const signed = l.side === "DEBIT" ? l.amount : -l.amount;
    if (month < period) {
      opening += signed;
      continue;
    }
    inPeriod.push(l);
    if (l.side === "DEBIT") debit += l.amount;
    else credit += l.amount;
  }
  inPeriod.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
  return { opening, debit, credit, closing: opening + debit - credit, lines: inPeriod };
}
