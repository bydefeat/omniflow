import { and, asc, count, eq, gt, isNull, lt, ne, notInArray, or, type SQL, sql } from "drizzle-orm";

import { searchPendingApprovals, summarizePendingApprovals } from "@/modules/approvals/approvals.query";
import { requestConsultations } from "@/modules/approvals/approvals.schema";
import { INCOMING_STATUS_META, OUTGOING_STATUS_META } from "@/modules/documents/documents.constant";
import { type DocActor, searchIncoming, searchOutgoing } from "@/modules/documents/documents.query";
import { vietnamToday } from "@/modules/documents/documents.service";
import { advances, paymentVouchers } from "@/modules/finance/finance.schema";
import { requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes, signingEnvelopeSigners } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { formatDate, formatMoney } from "@/shared/libs/format.lib";
import { parseRoles } from "@/shared/libs/role.lib";

export type InboxCategory = "approvals" | "consultations" | "outgoing" | "incoming" | "signing" | "vouchers" | "advances";

export type InboxItem = {
  key: string;
  category: InboxCategory;
  title: string;
  detail: string;
  href: string;
  at: Date | null;
  overdue: boolean;
};

export const INBOX_LIMIT = 20;

function voucherDuty(me: { id: string; roles: string[] }): SQL | undefined {
  const notInvolved = and(ne(paymentVouchers.requesterId, me.id), ne(paymentVouchers.preparedById, me.id));
  const duties: (SQL | undefined)[] = [];
  if (me.roles.includes("chief_accountant")) {
    duties.push(
      and(
        eq(paymentVouchers.status, "DRAFT"),
        isNull(paymentVouchers.chiefSignedById),
        sql`${paymentVouchers.directorSignedById} is distinct from ${me.id}`,
      ),
    );
  }
  if (me.roles.includes("ceo")) {
    duties.push(
      and(
        eq(paymentVouchers.status, "DRAFT"),
        isNull(paymentVouchers.directorSignedById),
        sql`${paymentVouchers.chiefSignedById} is distinct from ${me.id}`,
      ),
    );
  }
  const signedByMe = or(eq(paymentVouchers.chiefSignedById, me.id), eq(paymentVouchers.directorSignedById, me.id));
  if (me.roles.includes("cashier")) {
    duties.push(and(eq(paymentVouchers.status, "APPROVED"), sql`not (${signedByMe})`));
  } else if (me.roles.includes("accountant")) {
    duties.push(and(eq(paymentVouchers.status, "APPROVED"), eq(paymentVouchers.method, "TRANSFER"), sql`not (${signedByMe})`));
  }
  const active = duties.filter(Boolean);
  return active.length ? and(notInvolved, or(...active)) : undefined;
}

async function loadRoles(userId: string) {
  const [row] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId));
  return parseRoles(row?.role);
}

export async function getInboxCounts(me: DocActor) {
  const roles = await loadRoles(me.id);
  const duty = voucherDuty({ id: me.id, roles });
  const [approvals, outgoing, incoming, [signing], vouchers] = await Promise.all([
    summarizePendingApprovals(me.id),
    searchOutgoing(me, { scope: "todo", page: 1 }),
    searchIncoming(me, { scope: "todo", page: 1 }),
    db
      .select({ total: count() })
      .from(signingEnvelopeSigners)
      .innerJoin(signingEnvelopes, eq(signingEnvelopes.id, signingEnvelopeSigners.envelopeId))
      .where(and(eq(signingEnvelopeSigners.userId, me.id), eq(signingEnvelopeSigners.status, "PENDING"), eq(signingEnvelopes.status, "IN_PROGRESS"))),
    duty ? db.select({ total: count() }).from(paymentVouchers).where(duty) : Promise.resolve([{ total: 0 }]),
  ]);
  return {
    approvals: approvals.total,
    outgoing: outgoing.total,
    incoming: incoming.total,
    signing: signing.total,
    vouchers: vouchers[0].total,
  };
}

export type InboxCounts = Awaited<ReturnType<typeof getInboxCounts>>;

export async function getInbox(me: DocActor) {
  const roles = await loadRoles(me.id);
  const duty = voucherDuty({ id: me.id, roles });
  const today = vietnamToday();
  const [approvals, consultations, outgoing, incoming, envelopes, vouchers, myAdvances] = await Promise.all([
    searchPendingApprovals(me.id, { page: 1 }),
    db
      .select({ id: requestConsultations.id, requestId: requests.id, code: requests.code, title: requests.title, createdAt: requestConsultations.createdAt })
      .from(requestConsultations)
      .innerJoin(requests, eq(requests.id, requestConsultations.requestId))
      .where(
        and(
          eq(requestConsultations.askedToId, me.id),
          isNull(requestConsultations.answeredAt),
          notInArray(requests.status, ["CANCELLED", "REJECTED"]),
        ),
      )
      .orderBy(asc(requestConsultations.createdAt))
      .limit(INBOX_LIMIT),
    searchOutgoing(me, { scope: "todo", page: 1 }),
    searchIncoming(me, { scope: "todo", page: 1 }),
    db
      .select({ id: signingEnvelopes.id, title: signingEnvelopes.title, since: signingEnvelopeSigners.updatedAt })
      .from(signingEnvelopeSigners)
      .innerJoin(signingEnvelopes, eq(signingEnvelopes.id, signingEnvelopeSigners.envelopeId))
      .where(and(eq(signingEnvelopeSigners.userId, me.id), eq(signingEnvelopeSigners.status, "PENDING"), eq(signingEnvelopes.status, "IN_PROGRESS")))
      .orderBy(asc(signingEnvelopeSigners.updatedAt))
      .limit(INBOX_LIMIT),
    duty
      ? db
          .select({
            id: paymentVouchers.id,
            code: paymentVouchers.code,
            status: paymentVouchers.status,
            amount: paymentVouchers.amount,
            payeeName: paymentVouchers.payeeName,
            requestCode: requests.code,
            preparedAt: paymentVouchers.preparedAt,
          })
          .from(paymentVouchers)
          .innerJoin(requests, eq(requests.id, paymentVouchers.requestId))
          .where(duty)
          .orderBy(asc(paymentVouchers.preparedAt))
          .limit(INBOX_LIMIT)
      : Promise.resolve([]),
    db
      .select({ requestId: advances.requestId, code: requests.code, amount: advances.amount, dueDate: advances.dueDate })
      .from(advances)
      .innerJoin(requests, eq(requests.id, advances.requestId))
      .where(and(eq(advances.requesterId, me.id), eq(advances.status, "OPEN"), lt(advances.dueDate, today), gt(requests.paidAmount, "0"))),
  ]);

  const items: InboxItem[] = [
    ...approvals.rows.map((r) => ({
      key: `a:${r.approvalId}`,
      category: "approvals" as const,
      title: `Duyệt ${r.code}: ${r.title}`,
      detail: `${r.stepName} · ${r.requesterName}${r.onBehalfOfName ? ` · duyệt thay ${r.onBehalfOfName}` : ""}`,
      href: `/workspace/approvals/${r.requestId}`,
      at: r.dueAt,
      overdue: r.overdue,
    })),
    ...consultations.map((r) => ({
      key: `c:${r.id}`,
      category: "consultations" as const,
      title: `Cho ý kiến ${r.code}: ${r.title}`,
      detail: "Được xin ý kiến trong quá trình duyệt",
      href: `/workspace/approvals/${r.requestId}`,
      at: r.createdAt,
      overdue: false,
    })),
    ...outgoing.rows.map((r) => ({
      key: `o:${r.id}`,
      category: "outgoing" as const,
      title: `Văn bản đi: ${r.subject}`,
      detail: `${OUTGOING_STATUS_META[r.status].label}${r.signerName ? ` · người ký ${r.signerName}` : ""}`,
      href: `/workspace/documents/outgoing/${r.id}`,
      at: r.updatedAt,
      overdue: false,
    })),
    ...incoming.rows.map((r) => ({
      key: `i:${r.id}`,
      category: "incoming" as const,
      title: `Văn bản đến số ${r.arrivalNumber}/${r.year}: ${r.subject}`,
      detail: `${INCOMING_STATUS_META[r.status].label} · ${r.senderName}${r.deadline ? ` · hạn ${formatDate(r.deadline)}` : ""}`,
      href: `/workspace/documents/incoming/${r.id}`,
      at: r.receivedAt,
      overdue: Boolean(r.deadline && r.deadline < today),
    })),
    ...envelopes.map((r) => ({
      key: `s:${r.id}`,
      category: "signing" as const,
      title: `Ký số: ${r.title}`,
      detail: "Đến lượt bạn ký trên hồ sơ trình ký",
      href: `/workspace/signing/${r.id}`,
      at: r.since,
      overdue: false,
    })),
    ...vouchers.map((r) => ({
      key: `v:${r.id}`,
      category: "vouchers" as const,
      title: `Phiếu chi ${r.code} · ${formatMoney(r.amount)}`,
      detail: `${r.status === "DRAFT" ? "Chờ bạn ký duyệt" : "Đủ chữ ký, chờ chi tiền"} · ${r.payeeName} · đơn ${r.requestCode}`,
      href: `/workspace/finance/vouchers/${r.id}`,
      at: r.preparedAt,
      overdue: false,
    })),
    ...myAdvances.map((r) => ({
      key: `t:${r.requestId}`,
      category: "advances" as const,
      title: `Hoàn ứng ${r.code} · ${formatMoney(r.amount)}`,
      detail: `Quá hạn hoàn ứng từ ${formatDate(r.dueDate)}, hãy lập đề nghị thanh toán tạm ứng`,
      href: `/workspace/requests/${r.requestId}`,
      at: null,
      overdue: true,
    })),
  ];
  return {
    items,
    totals: {
      approvals: approvals.total,
      consultations: consultations.length,
      outgoing: outgoing.total,
      incoming: incoming.total,
      signing: envelopes.length,
      vouchers: vouchers.length,
      advances: myAdvances.length,
    } satisfies Record<InboxCategory, number>,
  };
}

export type Inbox = Awaited<ReturnType<typeof getInbox>>;
