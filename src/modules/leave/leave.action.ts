"use server";

import { and, eq } from "drizzle-orm";
import { after } from "next/server";

import { onClosed } from "@/modules/approvals/approvals.hooks";
import { followersOf, notify, type Outbox, queueNotificationMails } from "@/modules/approvals/approvals.notify";
import { approvals } from "@/modules/approvals/approvals.schema";
import { recordAudit } from "@/modules/audit/audit.service";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { ActionError, authedProcedure, roleProcedure } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { formatDate } from "@/shared/libs/format.lib";
import { logger } from "@/shared/libs/logger.lib";
import { flushMailOutbox, isMailConfigured } from "@/shared/libs/mail.lib";
import { vnDateOf } from "@/shared/libs/work-calendar.lib";

import { holidays, leaveBalances, leaveRecords } from "./leave.schema";
import { cancelLeaveInput, holidayDateInput, holidayInput, leaveBalanceInput } from "./leave.validation";

const adminProcedure = roleProcedure(ROLES.ADMIN);

export const saveLeaveBalance = adminProcedure
  .createServerAction()
  .input(leaveBalanceInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const [person] = await tx
        .update(user)
        .set({ hiredOn: input.hiredOn })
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
        changes: { ...values, hiredOn: input.hiredOn, year: input.year },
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
        title: `${request.code} (nghỉ ${formatDate(record.startDate)} – ${formatDate(record.endDate)}) đã được người đề xuất hủy: ${input.reason}`,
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
    if (isMailConfigured) after(() => flushMailOutbox().catch((error) => logger.error("mail.flush_failed", { error })));
  });
