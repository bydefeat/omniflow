import { and, inArray, or, sql } from "drizzle-orm";

import { user } from "@/modules/users/users.schema";
import type { db } from "@/shared/libs/db.lib";
import { env } from "@/shared/libs/env.lib";
import { queueMail } from "@/shared/libs/mail.lib";

import { notifications, reminderLog } from "./notifications.schema";

type Executor = Pick<typeof db, "select" | "insert">;
export type NotificationKind = (typeof notifications.$inferInsert)["type"];

export function mailText(name: string, title: string, href: string) {
  return `Chào ${name},\n\n${title}\n\nXem chi tiết: ${new URL(href, env.DEFEAT_BETTER_AUTH_PUBLIC_APPLICATION_BASE_URL)}`;
}

export async function notifyUsers(
  executor: Executor,
  userIds: (string | null | undefined)[],
  payload: { type: NotificationKind; title: string; href: string },
  exceptId?: string,
) {
  const unique = [...new Set(userIds.filter((id): id is string => Boolean(id) && id !== exceptId))];
  if (unique.length === 0) return [];
  const active = await executor
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(and(inArray(user.id, unique), sql`${user.banned} is not true`));
  if (active.length === 0) return [];
  const title = payload.title.slice(0, 200);
  await executor.insert(notifications).values(active.map((r) => ({ userId: r.id, type: payload.type, title, href: payload.href })));
  await queueMail(
    executor,
    active.map((r) => ({ to: r.email, subject: title, text: mailText(r.name, title, payload.href) })),
  );
  return active.map((r) => r.id);
}

export async function usersWithRoles(executor: Executor, roles: string[]) {
  const rows = await executor
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        or(...roles.map((role) => sql`(',' || coalesce(${user.role}, '') || ',') like ${`%,${role},%`}`)),
        sql`${user.banned} is not true`,
      ),
    );
  return rows.map((r) => r.id);
}

export async function claimReminder(executor: Executor, kind: string, itemId: string, day: string) {
  const rows = await executor
    .insert(reminderLog)
    .values({ kind, itemId, day })
    .onConflictDoNothing()
    .returning({ id: reminderLog.id });
  return rows.length > 0;
}
