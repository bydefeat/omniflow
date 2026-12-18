import { readFileSync } from "node:fs";
import path from "node:path";

import { sql } from "drizzle-orm";

import type { db } from "@/shared/libs/db.lib";

export const BOOKING_GUARDS_SQL = readFileSync(path.join(process.cwd(), "docs", "v3", "sql", "bookings_no_overlap.sql"), "utf8");

export async function ensureBookingGuards(executor: Pick<typeof db, "execute">) {
  await executor.execute(sql.raw(`set client_min_messages = warning;\n${BOOKING_GUARDS_SQL}`));
}
