import { and, eq, gt, inArray, lt, lte, sql } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { incomingReminderStage, shiftDate, vietnamToday } from "@/modules/documents/documents.service";
import { documentRegisters, incomingAssignments, incomingDocuments } from "@/modules/documents/documents.schema";
import { advances } from "@/modules/finance/finance.schema";
import { requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes, signingEnvelopeSigners } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { formatDate, formatMoney } from "@/shared/libs/format.lib";

import { claimReminder, notifyUsers, usersWithRoles } from "./notifications.service";

export const INCOMING_DUE_SOON_DAYS = 2;
export const ENVELOPE_STALE_DAYS = 3;

export async function remindIncomingDeadlines(today = vietnamToday()) {
  const rows = await db
    .select({
      id: incomingDocuments.id,
      subject: incomingDocuments.subject,
      arrivalNumber: incomingDocuments.arrivalNumber,
      year: documentRegisters.year,
      deadline: incomingDocuments.deadline,
      leaderId: incomingDocuments.leaderId,
    })
    .from(incomingDocuments)
    .innerJoin(documentRegisters, eq(documentRegisters.id, incomingDocuments.registerId))
    .where(
      and(
        eq(incomingDocuments.status, "PROCESSING"),
        lte(incomingDocuments.deadline, shiftDate(today, INCOMING_DUE_SOON_DAYS)),
      ),
    );
  let reminded = 0;
  for (const row of rows) {
    const stage = incomingReminderStage(row.deadline, today, INCOMING_DUE_SOON_DAYS);
    if (!stage) continue;
    const sent = await db.transaction(async (tx) => {
      if (!(await claimReminder(tx, `INCOMING_${stage}`, row.id, today))) return false;
      const leads = await tx
        .select({ userId: incomingAssignments.userId, headId: departments.headId, departmentId: incomingAssignments.departmentId })
        .from(incomingAssignments)
        .leftJoin(departments, eq(departments.id, incomingAssignments.departmentId))
        .where(and(eq(incomingAssignments.incomingId, row.id), eq(incomingAssignments.role, "LEAD"), eq(incomingAssignments.active, true)));
      const headless = leads.filter((l) => !l.userId && !l.headId && l.departmentId).map((l) => l.departmentId!);
      const members = headless.length
        ? await tx.select({ id: user.id }).from(user).where(inArray(user.departmentId, headless))
        : [];
      const handlerIds = [...leads.map((l) => l.userId ?? l.headId), ...members.map((m) => m.id)];
      const label = `văn bản đến số ${row.arrivalNumber}/${row.year}`;
      const href = `/workspace/documents/incoming/${row.id}`;
      const handled = await notifyUsers(tx, handlerIds, {
        type: stage === "OVERDUE" ? "APPROVAL_OVERDUE" : "APPROVAL_NEEDED",
        title:
          stage === "OVERDUE"
            ? `Quá hạn xử lý ${label} (hạn ${formatDate(row.deadline)}): ${row.subject}`
            : `Sắp đến hạn xử lý ${label} (hạn ${formatDate(row.deadline)}): ${row.subject}`,
        href,
      });
      if (stage === "OVERDUE") {
        await notifyUsers(tx, [row.leaderId].filter((id) => !id || !handled.includes(id)), {
          type: "APPROVAL_OVERDUE",
          title: `Văn bản bạn chỉ đạo đã quá hạn xử lý (${label}, hạn ${formatDate(row.deadline)}): ${row.subject}`,
          href,
        });
      }
      return true;
    });
    if (sent) reminded++;
  }
  return reminded;
}

export async function remindStalledEnvelopes(today = vietnamToday(), staleDays = ENVELOPE_STALE_DAYS) {
  const rows = await db
    .select({
      signerRowId: signingEnvelopeSigners.id,
      userId: signingEnvelopeSigners.userId,
      envelopeId: signingEnvelopes.id,
      title: signingEnvelopes.title,
      createdById: signingEnvelopes.createdById,
      days: sql<number>`floor(extract(epoch from now() - ${signingEnvelopeSigners.updatedAt}) / 86400)`.mapWith(Number),
    })
    .from(signingEnvelopeSigners)
    .innerJoin(signingEnvelopes, eq(signingEnvelopes.id, signingEnvelopeSigners.envelopeId))
    .where(
      and(
        eq(signingEnvelopeSigners.status, "PENDING"),
        eq(signingEnvelopes.status, "IN_PROGRESS"),
        lt(signingEnvelopeSigners.updatedAt, sql`now() - make_interval(days => ${staleDays})`),
      ),
    );
  let reminded = 0;
  for (const row of rows) {
    const sent = await db.transaction(async (tx) => {
      if (!(await claimReminder(tx, "ENVELOPE_PENDING", row.signerRowId, today))) return false;
      await notifyUsers(tx, [row.userId], {
        type: "SIGNING_NEEDED",
        title: `Nhắc ký: "${row.title}" đã chờ bạn ký ${row.days} ngày`,
        href: `/workspace/signing/${row.envelopeId}`,
      });
      return true;
    });
    if (sent) reminded++;
  }
  return reminded;
}

export async function remindOverdueAdvances(today = vietnamToday()) {
  const rows = await db
    .select({
      requestId: advances.requestId,
      requesterId: advances.requesterId,
      amount: advances.amount,
      dueDate: advances.dueDate,
      code: requests.code,
      title: requests.title,
    })
    .from(advances)
    .innerJoin(requests, eq(requests.id, advances.requestId))
    .where(and(eq(advances.status, "OPEN"), lt(advances.dueDate, today), gt(requests.paidAmount, "0")));
  if (rows.length === 0) return 0;
  const chiefs = await usersWithRoles(db, ["chief_accountant"]);
  let reminded = 0;
  for (const row of rows) {
    const sent = await db.transaction(async (tx) => {
      if (!(await claimReminder(tx, "ADVANCE_OVERDUE", row.requestId, today))) return false;
      const amount = formatMoney(row.amount);
      await notifyUsers(tx, [row.requesterId], {
        type: "APPROVAL_OVERDUE",
        title: `Tạm ứng ${row.code} (${amount}) đã quá hạn hoàn ứng ${formatDate(row.dueDate)}, hãy lập đề nghị thanh toán tạm ứng`,
        href: `/workspace/requests/${row.requestId}`,
      });
      await notifyUsers(
        tx,
        chiefs,
        {
          type: "APPROVAL_OVERDUE",
          title: `Tạm ứng ${row.code} (${amount}) quá hạn hoàn ứng ${formatDate(row.dueDate)}: ${row.title}`,
          href: "/workspace/finance/advances",
        },
        row.requesterId,
      );
      return true;
    });
    if (sent) reminded++;
  }
  return reminded;
}
