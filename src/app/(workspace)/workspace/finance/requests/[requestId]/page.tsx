import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RequestFinancePanel } from "@/modules/finance/components/request-finance-panel";
import { canReduceItems, canViewRequestFinance, getFinanceAccess, getRequestFinancePanel, listOpenAdvancesOf } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tài chính của đơn" };

export default async function RequestFinancePage({ params }: PageProps<"/workspace/finance/requests/[requestId]">) {
  const { requestId } = await params;
  const { user } = await requireSession();
  const access = await getFinanceAccess(user.id);
  if (!(await canViewRequestFinance(user.id, access, requestId))) notFound();
  const data = await getRequestFinancePanel(requestId);
  if (!data) notFound();
  const isRequester = data.requesterId === user.id;
  const [canReduce, openAdvances] = await Promise.all([
    canReduceItems(user.id, requestId),
    isRequester && data.kind === "SETTLEMENT" ? listOpenAdvancesOf(user.id) : [],
  ]);
  return (
    <>
      <PageHeader title={data.code ?? "Đơn nháp"} subtitle={`${data.typeName} · ${data.title} · ${data.requesterName}`} backHref={access.canFinance ? "/workspace/finance/payables" : "/workspace/requests"} />
      <RequestFinancePanel
        data={data}
        openAdvances={openAdvances}
        viewer={{
          isRequester,
          canPrepare: access.canPrepare,
          canSettle: !isRequester && (access.canPrepare || access.isCashier),
          canReduce,
        }}
      />
    </>
  );
}
