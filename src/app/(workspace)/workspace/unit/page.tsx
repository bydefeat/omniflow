import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { vietnamYear } from "@/modules/documents/documents.service";
import { UnitOverviewView } from "@/modules/insights/components/unit-overview";
import { getUnitOverview, getUnitScope, resolveUnitDepartments } from "@/modules/insights/insights.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { readParam } from "@/shared/libs/list-params.lib";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tổng quan đơn vị" };

function readUnitYear(value: string | undefined, current: number) {
  const year = Number(value);
  return Number.isInteger(year) && year >= current - 5 && year <= current ? year : current;
}

export default async function UnitOverviewPage({ searchParams }: PageProps<"/workspace/unit">) {
  const { user } = await requireSession();
  const scope = await getUnitScope(user.id);
  if (!scope) forbidden();
  const params = await searchParams;
  const current = vietnamYear();
  const year = readUnitYear(readParam(params, "year"), current);
  const departmentId = readParam(params, "departmentId");
  const departmentIds = resolveUnitDepartments(scope, departmentId);
  const data = await getUnitOverview(departmentIds, year);
  const scopeLabel = departmentIds?.length === 1
    ? scope.departments.find((d) => d.id === departmentIds[0])?.name
    : scope.all
      ? "Toàn công ty"
      : scope.departments.map((d) => d.name).join(", ");

  return (
    <>
      <PageHeader title="Tổng quan đơn vị" subtitle={`${scopeLabel} · năm ${year}`} />
      <UnitOverviewView
        data={data}
        filters={{ year, departmentId: departmentIds?.length === 1 ? departmentIds[0] : undefined }}
        departments={scope.departments}
        all={scope.all}
        years={Array.from({ length: 6 }, (_, i) => current - i)}
      />
    </>
  );
}
