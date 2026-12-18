import type { Metadata } from "next";

import { LeaveAdmin } from "@/modules/leave/components/leave-admin";
import { listHolidays, listLeaveBalances } from "@/modules/leave/leave.query";
import { ROLES } from "@/shared/constants/role.constant";
import { readParam } from "@/shared/libs/list-params.lib";
import { requireRole } from "@/shared/libs/session.lib";
import { vnDateOf } from "@/shared/libs/work-calendar.lib";

export const metadata: Metadata = { title: "Nghỉ phép & ngày lễ" };

export default async function AdminLeavePage({ searchParams }: PageProps<"/administrator/leave">) {
  await requireRole(ROLES.ADMIN);
  const current = Number(vnDateOf(new Date()).slice(0, 4));
  const requested = Number(readParam(await searchParams, "year"));
  const year = Number.isInteger(requested) && Math.abs(requested - current) <= 5 ? requested : current;
  const [rows, holidays] = await Promise.all([listLeaveBalances(year), listHolidays(year)]);
  return <LeaveAdmin year={year} rows={rows} holidays={holidays} />;
}
