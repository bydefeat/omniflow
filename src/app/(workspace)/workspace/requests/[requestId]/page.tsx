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
import { CancelApprovedLeaveButton, RequestLeaveInfo, ShortenLeaveButton } from "@/modules/leave/components/request-leave-info";
import { getRequestLeave } from "@/modules/leave/leave.query";
import { RequestPaymentCard } from "@/modules/finance/components/request-payment-card";
import { getRequestLinks, getRequestPayment, hasFinanceSettings } from "@/modules/finance/finance.query";
import { RequestLinks } from "@/modules/finance/components/request-links";
import { RequestDetail } from "@/modules/requests/components/request-detail";
import { getRequestDetail } from "@/modules/requests/requests.query";
import { listUserOptions } from "@/modules/users/users.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { PrintButton } from "@/shared/components/ui/print-button";
import { requireSession } from "@/shared/libs/session.lib";
import { vnDateOf } from "@/shared/libs/work-calendar.lib";

export const metadata: Metadata = { title: "Chi tiết đơn" };

export default async function RequestPage({ params }: PageProps<"/workspace/requests/[requestId]">) {
  const { requestId } = await params;
  const { user } = await requireSession();
  const request = await getRequestDetail(requestId);
  if (!request || request.requesterId !== user.id) notFound();
  const [flow, returned, discussion, users, finance, leave, whereabouts, document, payment, links] = await Promise.all([
    getRequestFlow(requestId),
    request.status === "RETURNED" ? getLatestReturn(requestId) : null,
    getRequestDiscussion(requestId),
    listUserOptions({ excludeId: user.id }),
    hasFinanceSettings(request.requestTypeId),
    getRequestLeave(requestId),
    getWhereabouts([requestId]),
    getRequestOutgoing(requestId, user),
    getRequestPayment(requestId),
    getRequestLinks(requestId, user.id),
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
            {request.status === "APPROVED" && leave && leave.startDate > vnDateOf(new Date()) && (
              <CancelApprovedLeaveButton requestId={request.id} />
            )}
            {request.status === "APPROVED" && leave && leave.endDate > vnDateOf(new Date()) && leave.endDate > leave.startDate && (
              <ShortenLeaveButton requestId={request.id} startDate={leave.startDate} endDate={leave.endDate} />
            )}
            {request.status === "COMPLETED" && leave && !leave.cancelRequestedAt && leave.startDate > vnDateOf(new Date()) && (
              <CancelApprovedLeaveButton requestId={request.id} completed />
            )}
          </>
        }
      />
      {returned && <ReturnNotice info={returned} />}
      {!returned && <WhereaboutsNotice where={whereabouts.get(requestId) ?? null} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {leave && <RequestLeaveInfo leave={leave} owner />}
          <RequestDetail request={request} />
        </div>
        <div className="min-w-0 space-y-6">
          {payment && <RequestPaymentCard payment={payment} />}
          {document && <RequestDocumentCard document={document} />}
          {links && <RequestLinks links={links} hrefBase="/workspace/requests" />}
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
