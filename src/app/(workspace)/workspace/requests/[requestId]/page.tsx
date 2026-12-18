import type { Metadata } from "next";
import { Button } from "antd";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getLatestReturn, getRequestDiscussion, getRequestFlow } from "@/modules/approvals/approvals.query";
import { getWhereabouts } from "@/modules/approvals/approvals.tracking";
import { ApprovalTimeline } from "@/modules/approvals/components/approval-timeline";
import { CancelRequestButton, WithdrawRequestButton } from "@/modules/approvals/components/cancel-request-button";
import { RequestDiscussion } from "@/modules/approvals/components/request-discussion";
import { ReturnNotice } from "@/modules/approvals/components/return-notice";
import { WhereaboutsNotice } from "@/modules/approvals/components/whereabouts";
import { RequestDocumentCard } from "@/modules/documents/components/request-document-card";
import { getRequestOutgoing } from "@/modules/documents/documents.query";
import { CloneRequestButton } from "@/modules/requests/components/clone-request-button";
import { FinanceLink } from "@/modules/finance/components/finance-link";
import { RequestPaymentCard } from "@/modules/finance/components/request-payment-card";
import { getRequestPayment, hasFinanceSettings } from "@/modules/finance/finance.query";
import { RequestDetail } from "@/modules/requests/components/request-detail";
import { getRequestDetail } from "@/modules/requests/requests.query";
import { listUserOptions } from "@/modules/users/users.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { PrintButton } from "@/shared/components/ui/print-button";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Chi tiết đơn" };

export default async function RequestPage({ params }: PageProps<"/workspace/requests/[requestId]">) {
  const { requestId } = await params;
  const { user } = await requireSession();
  const request = await getRequestDetail(requestId);
  if (!request || request.requesterId !== user.id) notFound();
  const [flow, returned, discussion, users, finance, whereabouts, document, payment] = await Promise.all([
    getRequestFlow(requestId),
    request.status === "RETURNED" ? getLatestReturn(requestId) : null,
    getRequestDiscussion(requestId),
    listUserOptions({ excludeId: user.id }),
    hasFinanceSettings(request.requestTypeId),
    getWhereabouts([requestId]),
    getRequestOutgoing(requestId, user),
    getRequestPayment(requestId),
  ]);
  if (!flow) notFound();
  const open = request.status === "IN_REVIEW" || request.status === "RETURNED";

  return (
    <>
      <PageHeader
        title={request.code ?? "Đơn nháp"}
        subtitle={request.typeName}
        backHref="/workspace/requests"
        extra={
          <>
            {finance && <FinanceLink requestId={request.id} />}
            {request.status !== "DRAFT" && <PrintButton />}
            {request.status === "DRAFT" && (
              <Link href={`/workspace/requests/${request.id}/edit`}>
                <Button type="primary">Tiếp tục soạn</Button>
              </Link>
            )}
            {request.status === "RETURNED" && (
              <Link href={`/workspace/requests/${request.id}/edit`}>
                <Button type="primary">Sửa & trình lại</Button>
              </Link>
            )}
            {request.status === "IN_REVIEW" && <WithdrawRequestButton requestId={request.id} />}
            {(request.status === "REJECTED" || request.status === "CANCELLED") && (
              <CloneRequestButton requestId={request.id} />
            )}
            {open && <CancelRequestButton requestId={request.id} />}
          </>
        }
      />
      {returned && <ReturnNotice info={returned} />}
      {!returned && <WhereaboutsNotice where={whereabouts.get(requestId) ?? null} />}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RequestDetail request={request} />
        </div>
        <div className="space-y-6">
          {payment && <RequestPaymentCard payment={payment} />}
          {document && <RequestDocumentCard document={document} />}
          <ApprovalTimeline flow={flow} />
          {request.status !== "DRAFT" && (
            <RequestDiscussion
              requestId={request.id}
              discussion={discussion}
              users={users}
              canEditFollowers
            />
          )}
        </div>
      </div>
    </>
  );
}
