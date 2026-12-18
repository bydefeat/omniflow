import type { Metadata } from "next";

import { ReconciliationReport } from "@/modules/finance/components/reports";
import { getReconciliation } from "@/modules/finance/finance.query";
import { vnYear } from "@/modules/finance/finance.service";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Đối soát" };

export default async function ReconciliationPage({ searchParams }: PageProps<"/workspace/finance/reconciliation">) {
  await requireFinance();
  const { year } = await searchParams;
  const selected = typeof year === "string" && /^\d{4}$/.test(year) ? Number(year) : vnYear();
  const data = await getReconciliation(selected);
  return (
    <>
      <PageHeader title="Đối soát tiền" subtitle="Đã duyệt, đã chi, còn phải chi và các chỗ lệch giữa đơn, phiếu chi, sổ ngân sách" />
      <ReconciliationReport data={data} year={selected} />
    </>
  );
}
