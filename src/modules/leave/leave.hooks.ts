import { and, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";

import type { HookTx } from "@/modules/approvals/approvals.hooks";
import { hasApproverRole } from "@/modules/approvals/approvals.service";
import { delegations } from "@/modules/delegations/delegations.schema";
import { notifications } from "@/modules/notifications/notifications.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { PG_ERRORS, pgErrorCode } from "@/shared/libs/db-error.lib";
import { parseRoles } from "@/shared/libs/role.lib";
import { addDays, isWorkingDay, vnMidnight } from "@/shared/libs/work-calendar.lib";

import { getLeaveBalance, loadHolidaySet } from "./leave.query";
import { leaveRecords } from "./leave.schema";
import {
  type LeaveInput,
  leaveDays,
  leaveKindOf,
  leavePeriodText,
  leaveProblem,
  type OvertimeInput,
  overtimeHours,
  overtimeProblem,
  rangesOverlap,
  readLeave,
  readOvertime,
} from "./leave.service";

type RequestRow = { id: string; code: string | null; requesterId: string; formData: Record<string, unknown> };

function fail(message: string): never {
  throw new ActionError("UNPROCESSABLE_CONTENT", message);
}

async function loadRequest(tx: HookTx, requestId: string): Promise<RequestRow | undefined> {
  const [row] = await tx
    .select({ id: requests.id, code: requests.code, requesterId: requests.requesterId, formData: requests.formData })
    .from(requests)
    .where(eq(requests.id, requestId));
  return row;
}

async function lockPerson(tx: HookTx, userId: string) {
  await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
}

async function evaluateLeave(tx: HookTx, request: RequestRow, leave: LeaveInput) {
  await lockPerson(tx, request.requesterId);
  const holidays = await loadHolidaySet(tx);
  const days = leaveDays(leave, holidays);
  const year = Number(leave.from.slice(0, 4));
  const kind = leaveKindOf(leave.kind);
  const balance = kind.annual ? await getLeaveBalance(tx, request.requesterId, year, { excludeRequestId: request.id }) : null;
  const problem = leaveProblem({ ...leave, workingDays: days, available: balance?.available ?? 0 });
  if (problem) fail(problem);

  const candidates = await tx
    .select({
      code: requests.code,
      from: leaveRecords.startDate,
      to: leaveRecords.endDate,
      startsAfternoon: leaveRecords.startsAfternoon,
      endsMorning: leaveRecords.endsMorning,
    })
    .from(leaveRecords)
    .innerJoin(requests, eq(requests.id, leaveRecords.requestId))
    .where(
      and(
        eq(leaveRecords.userId, request.requesterId),
        ne(leaveRecords.requestId, request.id),
        lte(leaveRecords.startDate, leave.to),
        gte(leaveRecords.endDate, leave.from),
      ),
    );
  const clash = candidates.find((c) => rangesOverlap(c, leave));
  if (clash) fail(`Trùng thời gian với đơn nghỉ ${clash.code} (${leavePeriodText(clash)})`);

  if (leave.handoverId) {
    if (leave.handoverId === request.requesterId) fail("Người nhận bàn giao không thể là chính bạn");
    const [handover] = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, leave.handoverId), sql`${user.banned} is not true`));
    if (!handover) fail("Người nhận bàn giao không tồn tại hoặc đã bị khóa");
  }

  return {
    requestId: request.id,
    userId: request.requesterId,
    kind: leave.kind,
    annual: kind.annual,
    startDate: leave.from,
    endDate: leave.to,
    startsAfternoon: leave.startsAfternoon,
    endsMorning: leave.endsMorning,
    year,
    days,
  };
}

async function validateOvertime(tx: HookTx, request: RequestRow, overtime: OvertimeInput) {
  await lockPerson(tx, request.requesterId);
  const hours = overtimeHours(overtime.from, overtime.to);
  const holidays = await loadHolidaySet(tx);
  const year = overtime.date.slice(0, 4);
  const others = await tx
    .select({ formData: requests.formData })
    .from(requests)
    .where(
      and(
        eq(requests.requesterId, request.requesterId),
        ne(requests.id, request.id),
        inArray(requests.status, ["IN_REVIEW", "APPROVED", "COMPLETED"]),
        sql`left(${requests.formData} ->> 'overtimeDate', 4) = ${year}`,
      ),
    );
  let sameDay = 0;
  let month = 0;
  let total = 0;
  for (const other of others) {
    const entry = readOvertime(other.formData);
    if (!entry) continue;
    const h = overtimeHours(entry.from, entry.to);
    if (!Number.isFinite(h)) continue;
    total += h;
    if (entry.date.slice(0, 7) === overtime.date.slice(0, 7)) month += h;
    if (entry.date === overtime.date) sameDay += h;
  }
  const problem = overtimeProblem({ hours, restDay: !isWorkingDay(overtime.date, holidays), sameDay, month, year: total });
  if (problem) fail(problem);
}

export async function beforeSubmitValidate(tx: HookTx, requestId: string) {
  const request = await loadRequest(tx, requestId);
  if (!request) return;
  const leave = readLeave(request.formData);
  if (leave) await evaluateLeave(tx, request, leave);
  const overtime = readOvertime(request.formData);
  if (overtime) await validateOvertime(tx, request, overtime);
}

export async function onSubmitted(tx: HookTx, requestId: string) {
  const request = await loadRequest(tx, requestId);
  const leave = request && readLeave(request.formData);
  if (!request || !leave) return;
  const values = await evaluateLeave(tx, request, leave);
  await tx
    .insert(leaveRecords)
    .values({ ...values, status: "PENDING" })
    .onConflictDoUpdate({ target: leaveRecords.requestId, set: { ...values, status: "PENDING", delegationId: null } });
}

async function inform(tx: HookTx, userIds: string[], title: string, href: string) {
  if (userIds.length === 0) return;
  await tx
    .insert(notifications)
    .values(userIds.map((userId) => ({ userId, type: "REQUEST_PROGRESS" as const, title: title.slice(0, 200), href })));
}

async function isApprover(tx: HookTx, userId: string) {
  const [person] = await tx
    .select({
      role: user.role,
      leads: sql<boolean>`exists (select 1 from departments d where d.head_id = ${user.id})
        or exists (select 1 from "user" s where s.manager_id = ${user.id} and s.banned is not true)`,
    })
    .from(user)
    .where(eq(user.id, userId));
  return Boolean(person && (hasApproverRole(parseRoles(person.role)) || person.leads));
}

async function delegateForLeave(tx: HookTx, request: RequestRow, leave: LeaveInput) {
  if (!(await isApprover(tx, request.requesterId))) return;
  const href = `/workspace/requests/${request.id}`;
  const period = leavePeriodText(leave);
  if (!leave.handoverId) {
    await inform(tx, [request.requesterId], `${request.code}: chưa chọn người nhận bàn giao nên chưa tạo ủy quyền duyệt thay khi nghỉ`, href);
    return;
  }
  const now = new Date();
  const start = vnMidnight(leave.from);
  const startsAt = start > now ? start : now;
  const endsAt = vnMidnight(addDays(leave.to, 1));
  if (endsAt <= startsAt) return;
  const [delegate] = await tx
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(and(eq(user.id, leave.handoverId), sql`${user.banned} is not true`));
  if (!delegate) {
    await inform(tx, [request.requesterId], `${request.code}: người nhận bàn giao đã bị khóa, chưa tạo ủy quyền duyệt thay`, href);
    return;
  }
  try {
    const [created] = await tx.transaction((sp) =>
      sp
        .insert(delegations)
        .values({
          delegatorId: request.requesterId,
          delegateId: delegate.id,
          startsAt,
          endsAt,
          reason: `Nghỉ phép theo đơn ${request.code ?? ""}`.trim(),
        })
        .returning({ id: delegations.id }),
    );
    await tx.update(leaveRecords).set({ delegationId: created.id }).where(eq(leaveRecords.requestId, request.id));
    const [delegator] = await tx.select({ name: user.name }).from(user).where(eq(user.id, request.requesterId));
    await inform(tx, [delegate.id], `Bạn được ủy quyền duyệt thay ${delegator?.name ?? ""} trong thời gian nghỉ ${period}`, "/workspace/delegations");
    await inform(tx, [request.requesterId], `${request.code}: đã tự động ủy quyền duyệt thay cho ${delegate.name} trong thời gian nghỉ ${period}`, "/workspace/delegations");
  } catch (error) {
    if (pgErrorCode(error) !== PG_ERRORS.EXCLUSION) throw error;
    await inform(
      tx,
      [request.requesterId],
      `${request.code}: bạn đã có ủy quyền khác trùng thời gian nghỉ nên hệ thống không tự tạo ủy quyền cho ${delegate.name}`,
      "/workspace/delegations",
    );
  }
}

export async function onFinalApproved(tx: HookTx, requestId: string) {
  const request = await loadRequest(tx, requestId);
  const leave = request && readLeave(request.formData);
  if (!request || !leave) return;
  const approved = await tx
    .update(leaveRecords)
    .set({ status: "APPROVED" })
    .where(eq(leaveRecords.requestId, requestId))
    .returning({ requestId: leaveRecords.requestId });
  if (approved.length === 0) {
    const days = leaveDays(leave, await loadHolidaySet(tx));
    if (days > 0) {
      await tx.insert(leaveRecords).values({
        requestId,
        userId: request.requesterId,
        kind: leave.kind,
        annual: leaveKindOf(leave.kind).annual,
        startDate: leave.from,
        endDate: leave.to,
        startsAfternoon: leave.startsAfternoon,
        endsMorning: leave.endsMorning,
        year: Number(leave.from.slice(0, 4)),
        days,
        status: "APPROVED",
      });
    }
  }
  await delegateForLeave(tx, request, leave);
}

export async function onClosed(tx: HookTx, requestId: string) {
  const [record] = await tx
    .delete(leaveRecords)
    .where(eq(leaveRecords.requestId, requestId))
    .returning({ delegationId: leaveRecords.delegationId });
  if (!record?.delegationId) return;
  const [cancelled] = await tx
    .update(delegations)
    .set({ status: "CANCELLED" })
    .where(and(eq(delegations.id, record.delegationId), eq(delegations.status, "ACTIVE")))
    .returning({ delegateId: delegations.delegateId });
  if (cancelled) {
    await inform(tx, [cancelled.delegateId], "Ủy quyền duyệt thay theo đơn nghỉ phép đã bị hủy do đơn nghỉ bị hủy", "/workspace/delegations");
  }
}
