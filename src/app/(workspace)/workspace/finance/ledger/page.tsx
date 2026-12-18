import type { Metadata } from "next";

import { GeneralLedgerView } from "@/modules/finance/components/general-ledger";
import { isPeriodMonth } from "@/modules/finance/finance.journal";
import { getGeneralLedger } from "@/modules/finance/finance.query";
import { vnDate } from "@/modules/finance/finance.service";
import { PageHeader } from "@/shared/components/ui/page-header";

import { requireFinance } from "../finance-guard";

export const metadata: Metadata = { title: "Sổ nhật ký chung / Sổ cái" };

export default async function GeneralLedgerPage({ searchParams }: PageProps<"/workspace/finance/ledger">) {
  await requireFinance();
  const params = await searchParams;
  const period = typeof params.period === "string" && isPeriodMonth(params.period) ? params.period : vnDate().slice(0, 7);
  const account = typeof params.account === "string" && /^\d{3,5}$/.test(params.account) ? params.account : "";
  const data = await getGeneralLedger({ period, account: account || undefined });
  return (
    <>
      <PageHeader
        title="Sổ nhật ký chung / Sổ cái"
        subtitle="Định khoản từ phiếu chi đã chi (gồm phiếu hủy chi, ghi đảo Nợ/Có); lọc theo tài khoản để xem sổ cái"
      />
      <GeneralLedgerView period={period} account={account} data={data} />
    </>
  );
}
