import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { getActiveDelegates } from "@/modules/delegations/delegations.query";
import { loadHolidaySet } from "@/modules/leave/leave.query";
import { notifications } from "@/modules/notifications/notifications.schema";
import { requestFollowers, requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { FUNCTIONAL_ROLES, ROLE_LABELS } from "@/shared/constants/role.constant";
import { db } from "@/shared/libs/db.lib";
import { env } from "@/shared/libs/env.lib";
import { isMailConfigured, queueMail } from "@/shared/libs/mail.lib";

import type { HookTx } from "./approvals.hooks";
import { approvals, stepInstances } from "./approvals.schema";
import { computeDueAt } from "./approvals.service";

export type Tx = HookTx;
type NotificationType = (typeof notifications.$inferInsert)["type"];

export const roleLabel = (role: string) =>
  role === "department_head"
    ? "Trưởng phòng"
    : (FUNCTIONAL_ROLES.find((r) => r.value === role)?.label ?? ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role);

export type Outbox = { userIds: string[]; title: string; href: string }[];

export async function notify(
  tx: Tx,
  outbox: Outbox,
  userIds: string[],
  payload: { type: NotificationType; title: string; href: string },
) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  const active = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(inArray(user.id, unique), sql`${user.banned} is not true`));
  if (active.length === 0) return;
  const title = payload.title.slice(0, 200);
  await tx.insert(notifications).values(active.map((r) => ({ userId: r.id, ...payload, title })));
  outbox.push({ userIds: active.map((r) => r.id), title, href: payload.href });
}

export async function queueNotificationMails(tx: Tx, outbox: Outbox) {
  if (!isMailConfigured || outbox.length === 0) return;
  const recipients = await tx
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(and(inArray(user.id, [...new Set(outbox.flatMap((m) => m.userIds))]), sql`${user.banned} is not true`));
  await queueMail(
    tx,
    outbox.flatMap((message) =>
      recipients
        .filter((r) => message.userIds.includes(r.id))
        .map((recipient) => ({
          to: recipient.email,
          subject: message.title,
          text: `Chào ${recipient.name},\n\n${message.title}\n\nXem chi tiết: ${new URL(message.href, env.DEFEAT_BETTER_AUTH_PUBLIC_APPLICATION_BASE_URL)}`,
        })),
    ),
  );
}

export async function withDelegates(tx: Tx, userIds: string[], requesterId: string) {
  const delegates = await getActiveDelegates(userIds, tx);
  return [...userIds, ...delegates.map((d) => d.delegateId)].filter((id) => id !== requesterId);
}

export async function followersOf(tx: Tx, requestId: string) {
  const rows = await tx
    .select({ userId: requestFollowers.userId })
    .from(requestFollowers)
    .where(eq(requestFollowers.requestId, requestId));
  return rows.map((r) => r.userId);
}

export async function notifyProgress(
  tx: Tx,
  outbox: Outbox,
  request: { id: string; requesterId: string },
  title: string,
  type: NotificationType = "REQUEST_PROGRESS",
) {
  const followers = await followersOf(tx, request.id);
  await notify(tx, outbox, [request.requesterId], { type, title, href: `/workspace/requests/${request.id}` });
  await notify(
    tx,
    outbox,
    followers.filter((id) => id !== request.requesterId),
    { type, title, href: `/workspace/approvals/${request.id}` },
  );
}

const BATCH = 50;

export async function sendOverdueReminders() {
  let reminded = 0;
  for (;;) {
    const batch = await db.transaction(async (tx) => {
      const rows = await tx
        .select({
          id: approvals.id,
          approverId: approvals.approverId,
          stepName: approvals.stepName,
          requestId: requests.id,
          requesterId: requests.requesterId,
          code: requests.code,
          title: requests.title,
        })
        .from(approvals)
        .innerJoin(requests, eq(requests.id, approvals.requestId))
        .where(
          and(
            eq(approvals.result, "WAITING"),
            eq(requests.status, "IN_REVIEW"),
            isNull(approvals.remindedAt),
            sql`${approvals.dueAt} < now()`,
          ),
        )
        .orderBy(asc(approvals.dueAt))
        .limit(BATCH)
        .for("update", { of: approvals, skipLocked: true });
      if (rows.length === 0) return 0;

      const outbox: Outbox = [];
      for (const row of rows) {
        if (!row.approverId) continue;
        await notify(tx, outbox, await withDelegates(tx, [row.approverId], row.requesterId), {
          type: "APPROVAL_OVERDUE",
          title: `${row.code} đã quá hạn xử lý ở bước ${row.stepName}: ${row.title}`,
          href: `/workspace/approvals/${row.requestId}`,
        });
      }
      await tx
        .update(approvals)
        .set({ remindedAt: new Date() })
        .where(inArray(approvals.id, rows.map((r) => r.id)));
      await queueNotificationMails(tx, outbox);
      return rows.length;
    });
    reminded += batch;
    if (batch < BATCH) return reminded;
  }
}

async function overdueForEscalation(tx: Tx) {
  const rows = await tx
    .select({
      id: approvals.id,
      requestId: approvals.requestId,
      createdAt: approvals.createdAt,
      hours: sql<number>`(${stepInstances.config} ->> 'escalateAfterHours')::int`,
    })
    .from(approvals)
    .innerJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
    .innerJoin(requests, eq(requests.id, approvals.requestId))
    .where(
      and(
        eq(approvals.result, "WAITING"),
        eq(stepInstances.status, "ACTIVE"),
        eq(requests.status, "IN_REVIEW"),
        sql`(${stepInstances.config} ->> 'escalateAfterHours') is not null`,
      ),
    );
  const holidays = await loadHolidaySet(tx);
  const now = Date.now();
  return rows.filter((r) => computeDueAt(r.createdAt, r.hours, holidays).getTime() < now);
}

export async function escalateOverdueApprovals() {
  return db.transaction(async (tx) => {
    const overdue = await overdueForEscalation(tx);
    const overdueIds = overdue.map((r) => r.id);
    const requestIds = [...new Set(overdue.map((r) => r.requestId))];
    if (requestIds.length === 0) return 0;
    const locked = await tx
      .select({
        id: requests.id,
        code: requests.code,
        title: requests.title,
        requesterId: requests.requesterId,
        snapshot: requests.snapshot,
      })
      .from(requests)
      .where(and(inArray(requests.id, requestIds), eq(requests.status, "IN_REVIEW")))
      .for("update", { skipLocked: true });

    const outbox: Outbox = [];
    const holidays = await loadHolidaySet(tx);
    let count = 0;
    for (const request of locked) {
      const rows = await tx
        .select({
          id: approvals.id,
          stepInstanceId: approvals.stepInstanceId,
          round: approvals.round,
          stepOrder: approvals.stepOrder,
          stepName: approvals.stepName,
          approverId: approvals.approverId,
          required: approvals.required,
          managerId: user.managerId,
          approverName: user.name,
          slaHours: sql<number | null>`(${stepInstances.config} ->> 'slaHours')::int`,
        })
        .from(approvals)
        .innerJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
        .innerJoin(user, eq(user.id, approvals.approverId))
        .where(
          and(
            eq(approvals.requestId, request.id),
            eq(approvals.result, "WAITING"),
            eq(stepInstances.status, "ACTIVE"),
            inArray(approvals.id, overdueIds),
          ),
        )
        .for("update", { of: approvals });
      for (const row of rows) {
        if (!row.managerId || row.managerId === request.requesterId || !row.stepInstanceId) continue;
        const [manager] = await tx
          .select({ id: user.id, name: user.name, banned: user.banned })
          .from(user)
          .where(eq(user.id, row.managerId));
        if (!manager || manager.banned) continue;
        const [already] = await tx
          .select({ id: approvals.id })
          .from(approvals)
          .where(
            and(
              eq(approvals.stepInstanceId, row.stepInstanceId),
              eq(approvals.approverId, manager.id),
              eq(approvals.result, "WAITING"),
            ),
          );
        const now = new Date();
        await tx.update(approvals).set({ result: "ESCALATED", decidedAt: now }).where(eq(approvals.id, row.id));
        if (!already) {
          await tx.insert(approvals).values({
            requestId: request.id,
            stepInstanceId: row.stepInstanceId,
            round: row.round,
            stepOrder: row.stepOrder,
            stepName: row.stepName,
            approverId: manager.id,
            required: row.required,
            escalatedFromId: row.id,
            dueAt: computeDueAt(now, row.slaHours ?? request.snapshot?.slaHours ?? 24, holidays),
          });
        }
        await notify(tx, outbox, await withDelegates(tx, [manager.id], request.requesterId), {
          type: "APPROVAL_ESCALATED",
          title: `${request.code} quá hạn ở bước ${row.stepName} của ${row.approverName}, chuyển lên bạn duyệt: ${request.title}`,
          href: `/workspace/approvals/${request.id}`,
        });
        await notify(tx, outbox, [row.approverId!], {
          type: "APPROVAL_ESCALATED",
          title: `${request.code} quá hạn ở bước ${row.stepName}, đã chuyển lên ${manager.name}`,
          href: `/workspace/approvals/${request.id}`,
        });
        await notifyProgress(tx, outbox, request, `${request.code} quá hạn ở bước ${row.stepName}, đã leo thang lên ${manager.name}`);
        count++;
      }
    }
    await queueNotificationMails(tx, outbox);
    return count;
  });
}
