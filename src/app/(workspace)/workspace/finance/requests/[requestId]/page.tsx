import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RequestFinancePanel } from "@/modules/finance/components/request-finance-panel";
import { RequestLinks } from "@/modules/finance/components/request-links";
import {
  canReduceItems,
  canViewRequestFinance,
  getFinanceAccess,
  getRequestFinancePanel,
  getRequestLinks,
  listOpenAdvancesOf,
  listSuppliers,
} from "@/modules/finance/finance.query";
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
  const [canReduce, openAdvances, suppliers, links] = await Promise.all([
    canReduceItems(user.id, requestId),
    isRequester && data.kind === "SETTLEMENT" ? listOpenAdvancesOf(user.id) : [],
    data.kind === "PURCHASE" || data.kind === "PAYMENT" ? listSuppliers() : [],
    access.canFinance ? getRequestLinks(requestId, user.id) : null,
  ]);
  return (
    <>
      <PageHeader title={data.code ?? "Đơn nháp"} subtitle={`${data.typeName} · ${data.title} · ${data.requesterName}`} backHref={access.canFinance ? "/workspace/finance/payables" : "/workspace/requests"} />
      {links?.acceptance && (
        <div className="mb-4">
          <RequestLinks links={{ ...links, create: null }} hrefBase="/workspace/finance/requests" />
        </div>
      )}
      <RequestFinancePanel
        data={data}
        openAdvances={openAdvances}
        suppliers={suppliers}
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
