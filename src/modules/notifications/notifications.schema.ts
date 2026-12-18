import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

import { user } from "@/modules/users/users.schema";
import { id, timestamps } from "@/shared/libs/schema.lib";

export const notificationType = pgEnum("notification_type", [
  "APPROVAL_NEEDED",
  "REQUEST_APPROVED",
  "REQUEST_REJECTED",
  "REQUEST_CANCELLED",
  "REQUEST_RETURNED",
  "APPROVAL_OVERDUE",
  "SIGNING_NEEDED",
  "SIGNING_REFUSED",
  "SIGNING_COMPLETED",
  "APPROVAL_ESCALATED",
  "REQUEST_PROGRESS",
  "CONSULT_REQUESTED",
  "CONSULT_ANSWERED",
  "REQUEST_COMMENTED",
]);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: notificationType().notNull(),
    title: varchar({ length: 200 }).notNull(),
    href: varchar({ length: 300 }),
    readAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.userId, t.readAt), index().on(t.userId, t.createdAt)],
);

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: id(),
    recipient: varchar({ length: 320 }).notNull(),
    subject: varchar({ length: 300 }).notNull(),
    body: text().notNull(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp({ withTimezone: true }),
    lastError: text(),
    ...timestamps,
  },
  (t) => [index().on(t.sentAt, t.nextAttemptAt)],
);

export const reminderLog = pgTable(
  "reminder_log",
  {
    id: id(),
    kind: varchar({ length: 40 }).notNull(),
    itemId: text().notNull(),
    day: date({ mode: "string" }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.kind, t.itemId, t.day)],
);
