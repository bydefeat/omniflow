import type { Metadata } from "next";

import { PayablesTable } from "@/modules/finance/components/payables";
import { loadSettings } from "@/modules/finance/finance.ledger";
import { listPayables } from "@/modules/finance/finance.query";
import { db } from "@/shared/libs/db.lib";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Hàng chờ chi" };

export default async function PayablesPage() {
  const { user } = await requireFinance();
  const [rows, settings] = await Promise.all([listPayables(user.id), loadSettings(db)]);
  return (
    <>
      <PageHeader title="Hàng chờ chi" subtitle="Đơn đã duyệt, còn phải chi" />
      <PayablesTable rows={rows} regime={settings.accountingRegime} />
    </>
  );
}
