import { and, desc, eq, ne, or, type SQLWrapper, sql } from "drizzle-orm";

import { getActorContext, requestVisibility } from "@/modules/approvals/approvals.query";
import { incomingVisibility, outgoingVisibility } from "@/modules/documents/documents.query";
import { documentRegisters, incomingDocuments, outgoingDocuments } from "@/modules/documents/documents.schema";
import { getFinanceAccess } from "@/modules/finance/finance.query";
import { paymentVouchers } from "@/modules/finance/finance.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requests } from "@/modules/requests/requests.schema";
import { db } from "@/shared/libs/db.lib";
import { escapeLike } from "@/shared/libs/list-params.lib";

const SEARCH_LIMIT = 20;

type Me = { id: string; role?: string | null; departmentId: string };

let unaccent: Promise<boolean> | null = null;

function hasUnaccent() {
  unaccent ??= db
    .execute<{ ok: boolean }>(sql`select exists (select 1 from pg_extension where extname = 'unaccent') as ok`)
    .then((rows) => Boolean(rows[0]?.ok))
    .catch(() => false);
  return unaccent;
}

function matcher(q: string, folded: boolean) {
  const pattern = `%${escapeLike(q)}%`;
  return (...columns: SQLWrapper[]) =>
    or(
      ...columns.map((column) =>
        folded ? sql`unaccent(${column}::text) ilike unaccent(${pattern})` : sql`${column}::text ilike ${pattern}`,
      ),
    );
}

export async function globalSearch(me: Me, q: string) {
  const [folded, actor, finance] = await Promise.all([hasUnaccent(), getActorContext(me.id), getFinanceAccess(me.id)]);
  const match = matcher(q, folded);
  const [requestRows, outgoingRows, incomingRows, voucherRows] = await Promise.all([
    db
      .select({
        id: requests.id,
        code: requests.code,
        title: requests.title,
        status: requests.status,
        typeName: requestTypes.name,
        requesterId: requests.requesterId,
        submittedAt: requests.submittedAt,
      })
      .from(requests)
      .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
      .where(
        and(
          requestVisibility(actor),
          or(eq(requests.requesterId, me.id), ne(requests.status, "DRAFT")),
          match(requests.code, requests.title),
        ),
      )
      .orderBy(desc(requests.updatedAt))
      .limit(SEARCH_LIMIT),
    db
      .select({
        id: outgoingDocuments.id,
        symbol: outgoingDocuments.symbol,
        subject: outgoingDocuments.subject,
        status: outgoingDocuments.status,
        kind: outgoingDocuments.kind,
        issuedAt: outgoingDocuments.issuedAt,
      })
      .from(outgoingDocuments)
      .where(and(outgoingVisibility(me), match(outgoingDocuments.symbol, outgoingDocuments.subject, outgoingDocuments.verifyCode)))
      .orderBy(desc(outgoingDocuments.updatedAt))
      .limit(SEARCH_LIMIT),
    db
      .select({
        id: incomingDocuments.id,
        arrivalNumber: incomingDocuments.arrivalNumber,
        year: documentRegisters.year,
        originalSymbol: incomingDocuments.originalSymbol,
        subject: incomingDocuments.subject,
        senderName: incomingDocuments.senderName,
        status: incomingDocuments.status,
        receivedAt: incomingDocuments.receivedAt,
      })
      .from(incomingDocuments)
      .innerJoin(documentRegisters, eq(documentRegisters.id, incomingDocuments.registerId))
      .where(
        and(
          incomingVisibility(me),
          match(incomingDocuments.originalSymbol, incomingDocuments.subject, incomingDocuments.senderName, incomingDocuments.arrivalNumber),
        ),
      )
      .orderBy(desc(incomingDocuments.receivedAt))
      .limit(SEARCH_LIMIT),
    db
      .select({
        id: paymentVouchers.id,
        code: paymentVouchers.code,
        payeeName: paymentVouchers.payeeName,
        amount: paymentVouchers.amount,
        status: paymentVouchers.status,
        requestCode: requests.code,
        preparedAt: paymentVouchers.preparedAt,
      })
      .from(paymentVouchers)
      .innerJoin(requests, eq(requests.id, paymentVouchers.requestId))
      .where(
        and(
          finance.canFinance ? undefined : or(eq(paymentVouchers.requesterId, me.id), eq(paymentVouchers.payeeUserId, me.id)),
          match(paymentVouchers.code, paymentVouchers.description, requests.code),
        ),
      )
      .orderBy(desc(paymentVouchers.preparedAt))
      .limit(SEARCH_LIMIT),
  ]);
  return {
    folded,
    requests: requestRows.map((r) => ({
      ...r,
      href: r.requesterId === me.id ? `/workspace/requests/${r.id}` : `/workspace/approvals/${r.id}`,
    })),
    outgoing: outgoingRows,
    incoming: incomingRows,
    vouchers: voucherRows,
  };
}

export type GlobalSearchResult = Awaited<ReturnType<typeof globalSearch>>;
