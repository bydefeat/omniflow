import type { Metadata } from "next";

import { BudgetReport } from "@/modules/finance/components/reports";
import { getBudgetReport, listBudgetDimensions } from "@/modules/finance/finance.query";
import { vnYear } from "@/modules/finance/finance.service";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Ngân sách" };

export default async function BudgetsPage({ searchParams }: PageProps<"/workspace/finance/budgets">) {
  const { access } = await requireFinance();
  const { year } = await searchParams;
  const selected = typeof year === "string" && /^\d{4}$/.test(year) ? Number(year) : vnYear();
  const [rows, dims] = await Promise.all([getBudgetReport(selected), listBudgetDimensions()]);
  return (
    <>
      <PageHeader title="Ngân sách" subtitle="Dự toán, giữ chỗ, đã chi và còn lại theo phòng ban, khoản mục" />
      <BudgetReport year={selected} rows={rows} canEdit={access.canBudget} departments={dims.departments} categories={dims.categories} />
    </>
  );
}
