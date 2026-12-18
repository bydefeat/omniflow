import { and, asc, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";

import { approvals } from "@/modules/approvals/approvals.schema";
import { departments } from "@/modules/departments/departments.schema";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { type HolidaySet, vnDateOf } from "@/shared/libs/work-calendar.lib";

import { COUNTED_ABSENCE_MONTHS } from "./leave.constant";
import { holidays, leaveBalances, leaveRecords } from "./leave.schema";
import { type Absence, annualEntitlement, type Balance, computeBalance } from "./leave.service";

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

async function loadAbsences(ex: Reader, userId?: string): Promise<(Absence & { userId: string })[]> {
  return ex
    .select({
      userId: leaveRecords.userId,
      year: leaveRecords.year,
      kind: leaveRecords.kind,
      days: sql<number>`sum(${leaveRecords.days})`.mapWith(Number),
    })
    .from(leaveRecords)
    .where(
      and(
        eq(leaveRecords.status, "APPROVED"),
        inArray(leaveRecords.kind, Object.keys(COUNTED_ABSENCE_MONTHS)),
        userId ? eq(leaveRecords.userId, userId) : undefined,
      ),
    )
    .groupBy(leaveRecords.userId, leaveRecords.year, leaveRecords.kind);
}

export async function getLeaveBalance(
  ex: Reader,
  userId: string,
  year: number,
  options: { excludeRequestId?: string } = {},
): Promise<Balance & { hiredOn: string | null; seniorityFrom: string | null; autoEntitled: number }> {
  const [[person], [row], [usage], absences] = await Promise.all([
    ex.select({ hiredOn: user.hiredOn, seniorityFrom: user.seniorityFrom }).from(user).where(eq(user.id, userId)),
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
    loadAbsences(ex, userId),
  ]);
  const hiredOn = person?.hiredOn ?? null;
  const seniorityFrom = person?.seniorityFrom ?? null;
  const autoEntitled = annualEntitlement(hiredOn, year, absences, seniorityFrom);
  return {
    hiredOn,
    seniorityFrom,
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
    .select({ id: user.id, name: user.name, employeeCode: user.employeeCode, hiredOn: user.hiredOn, seniorityFrom: user.seniorityFrom })
    .from(user)
    .where(sql`${user.banned} is not true`)
    .orderBy(asc(user.name));
  const [rows, usage, absences] = await Promise.all([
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
    loadAbsences(db),
  ]);
  return people.map((p) => {
    const row = rows.find((r) => r.userId === p.id);
    const use = usage.find((u) => u.userId === p.id);
    const autoEntitled = annualEntitlement(
      p.hiredOn,
      year,
      absences.filter((a) => a.userId === p.id),
      p.seniorityFrom,
    );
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
      startsAfternoon: leaveRecords.startsAfternoon,
      endsMorning: leaveRecords.endsMorning,
      days: leaveRecords.days,
      status: leaveRecords.status,
      year: leaveRecords.year,
      userId: leaveRecords.userId,
      delegationId: leaveRecords.delegationId,
      cancelRequestedAt: leaveRecords.cancelRequestedAt,
      cancelReason: leaveRecords.cancelReason,
      requestStatus: requests.status,
    })
    .from(leaveRecords)
    .innerJoin(requests, eq(requests.id, leaveRecords.requestId))
    .where(eq(leaveRecords.requestId, requestId));
  if (!record) return null;
  const [balance, cancelConfirmerIds] = await Promise.all([
    getLeaveBalance(db, record.userId, record.year),
    record.cancelRequestedAt ? leaveCancelConfirmers(db, requestId) : Promise.resolve<string[]>([]),
  ]);
  return { ...record, balance, cancelConfirmerIds };
}

export async function leaveCancelConfirmers(ex: Reader, requestId: string) {
  const [[finalApproval], [request]] = await Promise.all([
    ex
      .select({ id: approvals.actedById })
      .from(approvals)
      .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "APPROVED")))
      .orderBy(desc(approvals.decidedAt))
      .limit(1),
    ex
      .select({ requesterId: requests.requesterId, headId: departments.headId })
      .from(requests)
      .leftJoin(departments, eq(departments.id, requests.departmentId))
      .where(eq(requests.id, requestId)),
  ]);
  const ids = [finalApproval?.id, request?.headId].filter((id): id is string => Boolean(id) && id !== request?.requesterId);
  return [...new Set(ids)];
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
