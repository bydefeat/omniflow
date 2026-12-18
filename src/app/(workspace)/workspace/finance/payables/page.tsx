import type { Metadata } from "next";

import { PayablesTable } from "@/modules/finance/components/payables";
import { listPayables } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Hàng chờ chi" };

export default async function PayablesPage() {
  const { user } = await requireFinance();
  const rows = await listPayables(user.id);
  return (
    <>
      <PageHeader title="Hàng chờ chi" subtitle="Đơn đã duyệt, còn phải chi" />
      <PayablesTable rows={rows} />
    </>
  );
}
