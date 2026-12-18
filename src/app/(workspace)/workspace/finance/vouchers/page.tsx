import type { Metadata } from "next";

import { VouchersTable } from "@/modules/finance/components/reports";
import { listVouchers } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Sổ phiếu chi" };

export default async function VouchersPage({ searchParams }: PageProps<"/workspace/finance/vouchers">) {
  await requireFinance();
  const { status, year } = await searchParams;
  const rows = await listVouchers({
    status: typeof status === "string" ? status : undefined,
    year: typeof year === "string" && /^\d{4}$/.test(year) ? Number(year) : undefined,
  });
  return (
    <>
      <PageHeader title="Sổ phiếu chi" subtitle="Phiếu chi tiền mặt (PC) và ủy nhiệm chi (UNC), đánh số liên tục theo năm" />
      <VouchersTable rows={rows} />
    </>
  );
}
