import { and, asc, count, desc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { approvals } from "@/modules/approvals/approvals.schema";
import { seesAllRequests } from "@/modules/approvals/approvals.query";
import { departments } from "@/modules/departments/departments.schema";
import { getBudgetReport } from "@/modules/finance/finance.query";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import type { RequestStatus } from "@/modules/requests/requests.constant";
import { requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { APP_TIME_ZONE } from "@/shared/libs/format.lib";
import { parseRoles } from "@/shared/libs/role.lib";

export const UNIT_EXPORT_LIMIT = 10_000;

export async function getUnitScope(userId: string) {
  const [me] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId));
  const all = seesAllRequests(parseRoles(me?.role));
  const rows = await db
    .select({ id: departments.id, name: departments.name })
    .from(departments)
    .where(all ? undefined : eq(departments.headId, userId))
    .orderBy(asc(departments.name));
  if (!all && rows.length === 0) return null;
  return { all, departments: rows };
}

export type UnitScope = NonNullable<Awaited<ReturnType<typeof getUnitScope>>>;
export type UnitFilters = { departmentId?: string; year: number };

export function resolveUnitDepartments(scope: UnitScope, departmentId?: string) {
  if (departmentId && scope.departments.some((d) => d.id === departmentId)) return [departmentId];
  return scope.all ? null : scope.departments.map((d) => d.id);
}

function unitWhere(departmentIds: string[] | null, year: number) {
  const zone = sql.raw(`'${APP_TIME_ZONE}'`);
  return and(
    ne(requests.status, "DRAFT"),
    departmentIds ? inArray(requests.departmentId, departmentIds) : undefined,
    sql`extract(year from ${requests.submittedAt} at time zone ${zone}) = ${year}`,
  ) as SQL;
}

const holder = alias(user, "holder");
const requester = alias(user, "requester");

export async function getUnitOverview(departmentIds: string[] | null, year: number) {
  const where = unitWhere(departmentIds, year);
  const decidedAt = sql`(select max(a.decided_at) from ${approvals} a where a.request_id = ${requests.id})`;
  const [statusRows, overdue, byType, budgets] = await Promise.all([
    db.select({ status: requests.status, total: count() }).from(requests).where(where).groupBy(requests.status),
    db
      .select({
        approvalId: approvals.id,
        requestId: requests.id,
        code: requests.code,
        title: requests.title,
        departmentName: departments.name,
        stepName: approvals.stepName,
        holderName: holder.name,
        dueAt: approvals.dueAt,
        overdueHours: sql<number>`floor(extract(epoch from now() - ${approvals.dueAt}) / 3600)`.mapWith(Number),
      })
      .from(approvals)
      .innerJoin(requests, eq(requests.id, approvals.requestId))
      .leftJoin(holder, eq(holder.id, approvals.approverId))
      .leftJoin(departments, eq(departments.id, requests.departmentId))
      .where(
        and(
          eq(approvals.result, "WAITING"),
          eq(requests.status, "IN_REVIEW"),
          sql`${approvals.dueAt} < now()`,
          departmentIds ? inArray(requests.departmentId, departmentIds) : undefined,
        ),
      )
      .orderBy(asc(approvals.dueAt))
      .limit(100),
    db
      .select({
        typeName: requestTypes.name,
        total: count(),
        pending: sql<number>`count(*) filter (where ${requests.status} = 'IN_REVIEW')`.mapWith(Number),
        decided: sql<number>`count(*) filter (where ${requests.status} in ('APPROVED', 'COMPLETED', 'REJECTED'))`.mapWith(Number),
        avgHours: sql<number | null>`round((avg(extract(epoch from ${decidedAt} - ${requests.submittedAt}) / 3600)
          filter (where ${requests.status} in ('APPROVED', 'COMPLETED', 'REJECTED')))::numeric, 1)`.mapWith((v) =>
          v == null ? null : Number(v),
        ),
      })
      .from(requests)
      .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
      .where(where)
      .groupBy(requestTypes.name)
      .orderBy(desc(count())),
    getBudgetReport(year),
  ]);
  const scopedBudgets = budgets.filter((b) => !departmentIds || departmentIds.includes(b.departmentId));
  const byDepartment = new Map<string, { departmentName: string; plan: bigint; reserved: bigint; consumed: bigint }>();
  for (const b of scopedBudgets) {
    const entry = byDepartment.get(b.departmentId) ?? { departmentName: b.departmentName, plan: 0n, reserved: 0n, consumed: 0n };
    entry.plan += BigInt(b.plan);
    entry.reserved += BigInt(b.reserved);
    entry.consumed += BigInt(b.consumed);
    byDepartment.set(b.departmentId, entry);
  }
  return {
    counts: Object.fromEntries(statusRows.map((r) => [r.status, r.total])) as Partial<Record<RequestStatus, number>>,
    overdue,
    byType,
    budgets: [...byDepartment.entries()].map(([departmentId, b]) => ({
      departmentId,
      departmentName: b.departmentName,
      plan: b.plan.toString(),
      reserved: b.reserved.toString(),
      consumed: b.consumed.toString(),
      available: (b.plan - b.reserved - b.consumed).toString(),
    })),
  };
}

export type UnitOverview = Awaited<ReturnType<typeof getUnitOverview>>;

export async function listUnitRequests(departmentIds: string[] | null, year: number) {
  return db
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      typeName: requestTypes.name,
      requesterName: requester.name,
      departmentName: departments.name,
      status: requests.status,
      totalAmount: requests.totalAmount,
      submittedAt: requests.submittedAt,
      completedAt: requests.completedAt,
    })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .innerJoin(requester, eq(requester.id, requests.requesterId))
    .leftJoin(departments, eq(departments.id, requests.departmentId))
    .where(unitWhere(departmentIds, year))
    .orderBy(desc(requests.submittedAt))
    .limit(UNIT_EXPORT_LIMIT + 1);
}
