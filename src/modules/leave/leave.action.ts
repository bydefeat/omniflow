"use server";

import { and, eq, gt, lt } from "drizzle-orm";
import { after } from "next/server";

import { onClosed } from "@/modules/approvals/approvals.hooks";
import { followersOf, notify, type Outbox, queueNotificationMails } from "@/modules/approvals/approvals.notify";
import { approvals } from "@/modules/approvals/approvals.schema";
import { recordAudit } from "@/modules/audit/audit.service";
import { outgoingDocuments } from "@/modules/documents/documents.schema";
import { recallOutgoingDocument } from "@/modules/documents/documents.recall";
import { notifyUsers } from "@/modules/notifications/notifications.service";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { ActionError, authedProcedure, roleProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { formatDate } from "@/shared/libs/format.lib";
import { logger } from "@/shared/libs/logger.lib";
import { flushMailOutbox, isMailConfigured } from "@/shared/libs/mail.lib";
import { addDays, vnDateOf, vnMidnight } from "@/shared/libs/work-calendar.lib";
import { delegations } from "@/modules/delegations/delegations.schema";

import { LEAVE_FORM_KEYS } from "./leave.constant";
import { leaveCancelConfirmers, loadHolidaySet } from "./leave.query";
import { holidays, leaveBalances, leaveRecords } from "./leave.schema";
import { formatDays, leavePeriodText, shortenedLeave, shortenLeaveProblem } from "./leave.service";
import { cancelLeaveInput, decideLeaveCancelInput, holidayDateInput, holidayInput, leaveBalanceInput, shortenLeaveInput } from "./leave.validation";

const adminProcedure = roleProcedure(ROLES.ADMIN);

const flushMail = () => {
  if (isMailConfigured) after(() => flushMailOutbox().catch((error) => logger.error("mail.flush_failed", { error })));
};

export const saveLeaveBalance = adminProcedure
  .createServerAction()
  .input(leaveBalanceInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const [person] = await tx
        .update(user)
        .set({ hiredOn: input.hiredOn, seniorityFrom: input.seniorityFrom })
        .where(eq(user.id, input.userId))
        .returning({ name: user.name });
      if (!person) throw new ActionError("NOT_FOUND", "Không tìm thấy nhân viên");
      const values = {
        entitledDays: input.entitledDays,
        carriedDays: input.carriedDays,
        adjustment: input.adjustment,
        note: input.note,
      };
      await tx
        .insert(leaveBalances)
        .values({ userId: input.userId, year: input.year, ...values })
        .onConflictDoUpdate({ target: [leaveBalances.userId, leaveBalances.year], set: values });
      await recordAudit(tx, ctx.user, {
        action: "LEAVE_BALANCE_SAVED",
        targetType: "user",
        targetId: input.userId,
        summary: `${person.name} · năm ${input.year}${input.note ? `: ${input.note}` : ""}`,
        changes: { ...values, hiredOn: input.hiredOn, seniorityFrom: input.seniorityFrom, year: input.year },
      });
    });
  });

export const saveHoliday = adminProcedure
  .createServerAction()
  .input(holidayInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      await tx
        .insert(holidays)
        .values(input)
        .onConflictDoUpdate({ target: holidays.date, set: { name: input.name, confirmed: input.confirmed } });
      await recordAudit(tx, ctx.user, {
        action: "HOLIDAY_SAVED",
        targetType: "holiday",
        targetId: input.date,
        summary: `${formatDate(input.date)} · ${input.name}`,
      });
    });
  });

export const deleteHoliday = adminProcedure
  .createServerAction()
  .input(holidayDateInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const [removed] = await tx.delete(holidays).where(eq(holidays.date, input.date)).returning({ name: holidays.name });
      if (!removed) throw new ActionError("NOT_FOUND", "Không tìm thấy ngày nghỉ lễ");
      await recordAudit(tx, ctx.user, {
        action: "HOLIDAY_DELETED",
        targetType: "holiday",
        targetId: input.date,
        summary: `${formatDate(input.date)} · ${removed.name}`,
      });
    });
  });

export const cancelApprovedLeave = authedProcedure
  .createServerAction()
  .input(cancelLeaveInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const [request] = await tx.select().from(requests).where(eq(requests.id, input.requestId)).for("update");
      if (!request || request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (request.status !== "APPROVED") throw new ActionError("CONFLICT", "Chỉ hủy được đơn nghỉ đã được duyệt");
      const [record] = await tx.select().from(leaveRecords).where(eq(leaveRecords.requestId, request.id));
      if (!record) throw new ActionError("PRECONDITION_FAILED", "Đơn này không phải đơn nghỉ");
      if (record.startDate <= vnDateOf(new Date())) {
        throw new ActionError("CONFLICT", "Kỳ nghỉ đã bắt đầu, không tự hủy được; vui lòng liên hệ bộ phận nhân sự");
      }
      await tx
        .update(requests)
        .set({ status: "CANCELLED", completedAt: new Date(), cancelReason: input.reason })
        .where(eq(requests.id, request.id));
      await onClosed(tx, request.id, "CANCELLED", ctx.user.id);
      const approvers = await tx
        .select({ id: approvals.actedById })
        .from(approvals)
        .where(and(eq(approvals.requestId, request.id), eq(approvals.result, "APPROVED")));
      const outbox: Outbox = [];
      const recipients = [...approvers.map((a) => a.id), ...(await followersOf(tx, request.id))].filter(
        (id): id is string => Boolean(id) && id !== ctx.user.id,
      );
      await notify(tx, outbox, recipients, {
        type: "REQUEST_CANCELLED",
        title: `${request.code} (nghỉ ${leavePeriodText({ from: record.startDate, to: record.endDate, ...record })}) đã được người đề xuất hủy: ${input.reason}`,
        href: `/workspace/approvals/${request.id}`,
      });
      await queueNotificationMails(tx, outbox);
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_CANCELLED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · hủy đơn nghỉ đã duyệt: ${input.reason}`,
        changes: { from: "APPROVED", reason: input.reason, restoredDays: record.annual ? record.days : 0 },
      });
    });
    flushMail();
  });

export const shortenApprovedLeave = authedProcedure
  .createServerAction()
  .input(shortenLeaveInput)
  .handler(async ({ input, ctx }) => {
    const result = await db.transaction(async (tx) => {
      const [request] = await tx.select().from(requests).where(eq(requests.id, input.requestId)).for("update");
      if (!request || request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (request.status === "COMPLETED") {
        throw new ActionError("CONFLICT", "Đơn đã cấp giấy nghỉ phép nên không rút ngắn trực tiếp được; vui lòng xin hủy kỳ nghỉ rồi lập đơn mới, hoặc liên hệ bộ phận nhân sự");
      }
      if (request.status !== "APPROVED") throw new ActionError("CONFLICT", "Chỉ rút ngắn được đơn nghỉ đã được duyệt");
      const [record] = await tx.select().from(leaveRecords).where(eq(leaveRecords.requestId, request.id)).for("update");
      if (!record) throw new ActionError("PRECONDITION_FAILED", "Đơn này không phải đơn nghỉ");
      if (record.cancelRequestedAt) throw new ActionError("CONFLICT", "Kỳ nghỉ đang chờ xác nhận hủy");
      const problem = shortenLeaveProblem({ from: record.startDate, to: record.endDate, newEnd: input.endDate, today: vnDateOf(new Date()) });
      if (problem) throw new ActionError("UNPROCESSABLE_CONTENT", problem);
      const before = { from: record.startDate, to: record.endDate, startsAfternoon: record.startsAfternoon, endsMorning: record.endsMorning };
      const next = shortenedLeave(before, input.endDate, await loadHolidaySet(tx));
      if (next.days <= 0) throw new ActionError("UNPROCESSABLE_CONTENT", "Khoảng nghỉ sau khi rút ngắn không còn ngày làm việc nào; vui lòng hủy kỳ nghỉ");
      const oldPeriod = leavePeriodText(before);
      const newPeriod = leavePeriodText(next.period);
      await tx
        .update(leaveRecords)
        .set({ endDate: input.endDate, endsMorning: false, days: next.days })
        .where(eq(leaveRecords.requestId, request.id));
      const formData: Record<string, unknown> = { ...request.formData, [LEAVE_FORM_KEYS.dates]: [record.startDate, input.endDate] };
      delete formData[LEAVE_FORM_KEYS.endHalf];
      await tx.update(requests).set({ formData }).where(eq(requests.id, request.id));
      if (record.delegationId) {
        const endsAt = vnMidnight(addDays(input.endDate, 1));
        const [moved] = await tx
          .update(delegations)
          .set({ endsAt })
          .where(and(eq(delegations.id, record.delegationId), eq(delegations.status, "ACTIVE"), gt(delegations.endsAt, endsAt), lt(delegations.startsAt, endsAt)))
          .returning({ delegateId: delegations.delegateId });
        if (moved) {
          await notifyUsers(tx, [moved.delegateId], {
            type: "REQUEST_CANCELLED",
            title: `Ủy quyền duyệt thay ${ctx.user.name} được rút ngắn, kết thúc hết ngày ${formatDate(input.endDate)}`,
            href: "/workspace/delegations",
          });
        }
      }
      const approvers = await tx
        .select({ id: approvals.actedById })
        .from(approvals)
        .where(and(eq(approvals.requestId, request.id), eq(approvals.result, "APPROVED")));
      const outbox: Outbox = [];
      const recipients = [...new Set([...approvers.map((a) => a.id), ...(await followersOf(tx, request.id))])].filter(
        (id): id is string => Boolean(id) && id !== ctx.user.id,
      );
      await notify(tx, outbox, recipients, {
        type: "REQUEST_CANCELLED",
        title: `${request.code}: ${ctx.user.name} rút ngắn kỳ nghỉ còn ${newPeriod} (${formatDays(next.days)} ngày, hoàn lại ${formatDays(next.restored)} ngày): ${input.reason}`,
        href: `/workspace/approvals/${request.id}`,
      });
      await queueNotificationMails(tx, outbox);
      await recordAudit(tx, ctx.user, {
        action: "LEAVE_SHORTENED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · rút ngắn kỳ nghỉ ${oldPeriod} còn ${newPeriod}: ${input.reason}`,
        changes: { fromEnd: record.endDate, toEnd: input.endDate, days: next.days, restoredDays: record.annual ? next.restored : 0, reason: input.reason },
      });
      return { days: next.days, restored: record.annual ? next.restored : 0 };
    });
    flushMail();
    return result;
  });

async function lockCompletedLeave(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], requestId: string) {
  const [request] = await tx.select().from(requests).where(eq(requests.id, requestId)).for("update");
  if (!request) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn");
  const [record] = await tx.select().from(leaveRecords).where(eq(leaveRecords.requestId, request.id));
  if (!record) throw new ActionError("PRECONDITION_FAILED", "Đơn này không phải đơn nghỉ");
  if (request.status !== "COMPLETED") throw new ActionError("CONFLICT", "Chỉ áp dụng cho đơn nghỉ đã hoàn thành (đã cấp giấy nghỉ phép)");
  return { request, record, period: leavePeriodText({ from: record.startDate, to: record.endDate, ...record }) };
}

export const requestLeaveCancellation = authedProcedure
  .createServerAction()
  .input(cancelLeaveInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const { request, record, period } = await lockCompletedLeave(tx, input.requestId);
      if (request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (record.startDate <= vnDateOf(new Date())) {
        throw new ActionError("CONFLICT", "Kỳ nghỉ đã bắt đầu, không xin hủy được; vui lòng liên hệ bộ phận nhân sự");
      }
      if (record.cancelRequestedAt) throw new ActionError("CONFLICT", "Bạn đã xin hủy kỳ nghỉ này, đang chờ xác nhận");
      const confirmers = await leaveCancelConfirmers(tx, request.id);
      if (confirmers.length === 0) throw new ActionError("PRECONDITION_FAILED", "Không xác định được người xác nhận hủy; vui lòng liên hệ bộ phận nhân sự");
      await tx
        .update(leaveRecords)
        .set({ cancelRequestedAt: new Date(), cancelReason: input.reason })
        .where(eq(leaveRecords.requestId, request.id));
      await notifyUsers(tx, confirmers, {
        type: "APPROVAL_NEEDED",
        title: `${request.code}: ${ctx.user.name} xin hủy kỳ nghỉ ${period} (đã cấp giấy nghỉ phép), cần bạn xác nhận. Lý do: ${input.reason}`,
        href: `/workspace/approvals/${request.id}`,
      });
      await recordAudit(tx, ctx.user, {
        action: "LEAVE_CANCEL_REQUESTED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · xin hủy kỳ nghỉ ${period}: ${input.reason}`,
        changes: { reason: input.reason, confirmers },
      });
    });
    flushMail();
  });

export const decideLeaveCancellation = authedProcedure
  .createServerAction()
  .input(decideLeaveCancelInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const { request, record, period } = await lockCompletedLeave(tx, input.requestId);
      if (!record.cancelRequestedAt || !record.cancelReason) throw new ActionError("CONFLICT", "Không có yêu cầu hủy kỳ nghỉ đang chờ xác nhận");
      if (!(await leaveCancelConfirmers(tx, request.id)).includes(ctx.user.id)) {
        throw new ActionError("FORBIDDEN", "Chỉ người duyệt cuối hoặc trưởng phòng của người đề xuất được xác nhận hủy");
      }
      const reason = record.cancelReason;
      if (!input.accept) {
        await tx.update(leaveRecords).set({ cancelRequestedAt: null, cancelReason: null }).where(eq(leaveRecords.requestId, request.id));
        await notifyUsers(tx, [request.requesterId], {
          type: "REQUEST_REJECTED",
          title: `${request.code}: ${ctx.user.name} không đồng ý hủy kỳ nghỉ ${period}: ${input.comment}`,
          href: `/workspace/requests/${request.id}`,
        });
        await recordAudit(tx, ctx.user, {
          action: "LEAVE_CANCEL_REJECTED",
          targetType: "request",
          targetId: request.id,
          summary: `${request.code} · không đồng ý hủy kỳ nghỉ: ${input.comment}`,
          changes: { reason, comment: input.comment },
        });
        return;
      }
      if (record.startDate <= vnDateOf(new Date())) {
        throw new ActionError("CONFLICT", "Kỳ nghỉ đã bắt đầu, không hủy được nữa; vui lòng chọn Không đồng ý và liên hệ bộ phận nhân sự");
      }
      const issued = await tx
        .select()
        .from(outgoingDocuments)
        .where(and(eq(outgoingDocuments.requestId, request.id), eq(outgoingDocuments.status, "ISSUED")))
        .for("update");
      const recallReason = `Hủy kỳ nghỉ theo đơn ${request.code ?? ""}, ${ctx.user.name} xác nhận: ${reason}`.slice(0, 500);
      for (const doc of issued) await recallOutgoingDocument(tx, doc, ctx.user.id, recallReason);
      await tx
        .update(requests)
        .set({ status: "CANCELLED", completedAt: new Date(), cancelReason: reason })
        .where(eq(requests.id, request.id));
      await onClosed(tx, request.id, "CANCELLED", ctx.user.id);
      await notifyUsers(
        tx,
        [request.requesterId, ...(await followersOf(tx, request.id))],
        {
          type: "REQUEST_CANCELLED",
          title: `${request.code}: ${ctx.user.name} đã xác nhận hủy kỳ nghỉ ${period}, giấy nghỉ phép đã thu hồi`,
          href: `/workspace/requests/${request.id}`,
        },
        ctx.user.id,
      );
      await recordAudit(tx, ctx.user, {
        action: "LEAVE_CANCEL_CONFIRMED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · xác nhận hủy kỳ nghỉ ${period}: ${reason}`,
        changes: {
          from: "COMPLETED",
          reason,
          recalledDocuments: issued.map((d) => d.symbol),
          restoredDays: record.annual ? record.days : 0,
        },
      });
    });
    flushMail();
  });
