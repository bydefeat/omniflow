import { and, asc, eq, gte, lte, ne, sql } from "drizzle-orm";

import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { type HolidaySet, vnDateOf } from "@/shared/libs/work-calendar.lib";

import { holidays, leaveBalances, leaveRecords } from "./leave.schema";
import { annualEntitlement, type Balance, computeBalance } from "./leave.service";

type Reader = Pick<typeof db, "select">;

export async function loadHolidaySet(ex: Reader = db): Promise<HolidaySet> {
  const rows = await ex.select({ date: holidays.date }).from(holidays);
  return new Set(rows.map((r) => r.date));
}

export async function listHolidays(year: number) {
  return db
    .select()
    .from(holidays)
    .where(and(gte(holidays.date, `${year}-01-01`), lte(holidays.date, `${year}-12-31`)))
    .orderBy(asc(holidays.date));
}

export type HolidayRow = Awaited<ReturnType<typeof listHolidays>>[number];

export async function getLeaveBalance(
  ex: Reader,
  userId: string,
  year: number,
  options: { excludeRequestId?: string } = {},
): Promise<Balance & { hiredOn: string | null; autoEntitled: number }> {
  const [[person], [row], [usage]] = await Promise.all([
    ex.select({ hiredOn: user.hiredOn }).from(user).where(eq(user.id, userId)),
    ex
      .select()
      .from(leaveBalances)
      .where(and(eq(leaveBalances.userId, userId), eq(leaveBalances.year, year))),
    ex
      .select({
        used: sql<number>`coalesce(sum(${leaveRecords.days}) filter (where ${leaveRecords.status} = 'APPROVED'), 0)`.mapWith(Number),
        pending: sql<number>`coalesce(sum(${leaveRecords.days}) filter (where ${leaveRecords.status} = 'PENDING'), 0)`.mapWith(Number),
      })
      .from(leaveRecords)
      .where(
        and(
          eq(leaveRecords.userId, userId),
          eq(leaveRecords.year, year),
          eq(leaveRecords.annual, true),
          options.excludeRequestId ? ne(leaveRecords.requestId, options.excludeRequestId) : undefined,
        ),
      ),
  ]);
  const hiredOn = person?.hiredOn ?? null;
  const autoEntitled = annualEntitlement(hiredOn, year);
  return {
    hiredOn,
    autoEntitled,
    ...computeBalance({
      year,
      entitled: row?.entitledDays ?? autoEntitled,
      carried: row?.carriedDays ?? 0,
      adjustment: row?.adjustment ?? 0,
      used: usage?.used ?? 0,
      pending: usage?.pending ?? 0,
    }),
  };
}

export type LeaveBalance = Awaited<ReturnType<typeof getLeaveBalance>>;

export async function listLeaveBalances(year: number) {
  const people = await db
    .select({ id: user.id, name: user.name, employeeCode: user.employeeCode, hiredOn: user.hiredOn })
    .from(user)
    .where(sql`${user.banned} is not true`)
    .orderBy(asc(user.name));
  const [rows, usage] = await Promise.all([
    db.select().from(leaveBalances).where(eq(leaveBalances.year, year)),
    db
      .select({
        userId: leaveRecords.userId,
        used: sql<number>`coalesce(sum(${leaveRecords.days}) filter (where ${leaveRecords.status} = 'APPROVED'), 0)`.mapWith(Number),
        pending: sql<number>`coalesce(sum(${leaveRecords.days}) filter (where ${leaveRecords.status} = 'PENDING'), 0)`.mapWith(Number),
      })
      .from(leaveRecords)
      .where(and(eq(leaveRecords.year, year), eq(leaveRecords.annual, true)))
      .groupBy(leaveRecords.userId),
  ]);
  return people.map((p) => {
    const row = rows.find((r) => r.userId === p.id);
    const use = usage.find((u) => u.userId === p.id);
    const autoEntitled = annualEntitlement(p.hiredOn, year);
    return {
      ...p,
      autoEntitled,
      overridden: row?.entitledDays != null,
      note: row?.note ?? null,
      ...computeBalance({
        year,
        entitled: row?.entitledDays ?? autoEntitled,
        carried: row?.carriedDays ?? 0,
        adjustment: row?.adjustment ?? 0,
        used: use?.used ?? 0,
        pending: use?.pending ?? 0,
      }),
    };
  });
}

export type LeaveBalanceRow = Awaited<ReturnType<typeof listLeaveBalances>>[number];

export async function getRequestLeave(requestId: string) {
  const [record] = await db
    .select({
      kind: leaveRecords.kind,
      annual: leaveRecords.annual,
      startDate: leaveRecords.startDate,
      endDate: leaveRecords.endDate,
      days: leaveRecords.days,
      status: leaveRecords.status,
      year: leaveRecords.year,
      userId: leaveRecords.userId,
      delegationId: leaveRecords.delegationId,
      requestStatus: requests.status,
    })
    .from(leaveRecords)
    .innerJoin(requests, eq(requests.id, leaveRecords.requestId))
    .where(eq(leaveRecords.requestId, requestId));
  if (!record) return null;
  return { ...record, balance: await getLeaveBalance(db, record.userId, record.year) };
}

export type RequestLeave = NonNullable<Awaited<ReturnType<typeof getRequestLeave>>>;

export async function getLeaveFormContext(userId: string) {
  const year = Number(vnDateOf(new Date()).slice(0, 4));
  const [current, next, holidaySet] = await Promise.all([
    getLeaveBalance(db, userId, year),
    getLeaveBalance(db, userId, year + 1),
    loadHolidaySet(),
  ]);
  return { balances: [current, next], holidays: [...holidaySet] };
}

export type LeaveFormContext = Awaited<ReturnType<typeof getLeaveFormContext>>;

export async function getCurrentLeaveBalance(userId: string) {
  return getLeaveBalance(db, userId, Number(vnDateOf(new Date()).slice(0, 4)));
}
