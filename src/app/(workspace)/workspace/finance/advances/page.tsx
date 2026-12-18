import type { Metadata } from "next";

import { AdvancesReport } from "@/modules/finance/components/reports";
import { listAdvances, listPendingSettlements } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Tạm ứng" };

export default async function AdvancesPage() {
  await requireFinance();
  const [rows, pending] = await Promise.all([listAdvances(), listPendingSettlements()]);
  return (
    <>
      <PageHeader title="Tạm ứng" subtitle="Tạm ứng chưa quyết toán, quá hạn và hoàn ứng chờ xác nhận" />
      <AdvancesReport rows={rows} pending={pending} />
    </>
  );
}
