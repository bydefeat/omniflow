import type { Metadata } from "next";

import { LedgerTable } from "@/modules/finance/components/reports";
import { listBudgetLedger } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../../finance-guard";

export const metadata: Metadata = { title: "Sổ ngân sách" };

export default async function BudgetLedgerPage({ params }: PageProps<"/workspace/finance/budgets/[budgetId]">) {
  await requireFinance();
  const { budgetId } = await params;
  const rows = await listBudgetLedger(budgetId);
  return (
    <>
      <PageHeader title="Sổ ngân sách" subtitle="Chỉ ghi thêm; điều chỉnh bằng bút toán mới" backHref="/workspace/finance/budgets" />
      <LedgerTable rows={rows} />
    </>
  );
}
