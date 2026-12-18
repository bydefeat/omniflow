import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  canViewRequest,
  getActionableApproval,
  getRequestDiscussion,
  getRequestFlow,
  listMyOpenConsultations,
} from "@/modules/approvals/approvals.query";
import { getWhereabouts } from "@/modules/approvals/approvals.tracking";
import { ApprovalActions } from "@/modules/approvals/components/approval-actions";
import { ApprovalTimeline } from "@/modules/approvals/components/approval-timeline";
import { RequestDiscussion } from "@/modules/approvals/components/request-discussion";
import { WhereaboutsNotice } from "@/modules/approvals/components/whereabouts";
import { RequestDocumentCard } from "@/modules/documents/components/request-document-card";
import { getRequestOutgoing } from "@/modules/documents/documents.query";
import { RequestDetail } from "@/modules/requests/components/request-detail";
import { getRequestDetail } from "@/modules/requests/requests.query";
import { listUserOptions } from "@/modules/users/users.query";
import { FinanceLink } from "@/modules/finance/components/finance-link";
import { LeaveCancelDecision, RequestLeaveInfo } from "@/modules/leave/components/request-leave-info";
import { getRequestLeave } from "@/modules/leave/leave.query";
import { RequestLinks } from "@/modules/finance/components/request-links";
import { getRequestLinks, hasFinanceSettings } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { PrintButton } from "@/shared/components/ui/print-button";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Duyệt đơn" };

export default async function ApprovalDetailPage({ params }: PageProps<"/workspace/approvals/[requestId]">) {
  const { requestId } = await params;
  const { user } = await requireSession();
  if (!(await canViewRequest(requestId, user.id))) notFound();
  const [request, flow, actionable, discussion, consultations, users, leave, whereabouts, document] = await Promise.all([
    getRequestDetail(requestId),
    getRequestFlow(requestId),
    getActionableApproval(requestId, user.id),
    getRequestDiscussion(requestId),
    listMyOpenConsultations(requestId, user.id),
    listUserOptions({ excludeId: user.id }),
    getRequestLeave(requestId),
    getWhereabouts([requestId]),
    getRequestOutgoing(requestId, user),
  ]);
  if (!request || !flow || request.status === "DRAFT") notFound();
  const [finance, links] = await Promise.all([hasFinanceSettings(request.requestTypeId), getRequestLinks(requestId, user.id)]);

  return (
    <>
      <PageHeader title={request.code} subtitle={request.typeName} backHref="/workspace/approvals" extra={
          <>
            {finance && <FinanceLink requestId={request.id} label="Hóa đơn, duyệt số tiền" />}
            <PrintButton />
          </>
        }
      />
      <WhereaboutsNotice where={whereabouts.get(requestId) ?? null} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {leave && <RequestLeaveInfo leave={leave} owner={false} />}
          {leave?.cancelConfirmerIds.includes(user.id) && (
            <div data-print-hidden>
              <LeaveCancelDecision requestId={request.id} />
            </div>
          )}
          <RequestDetail request={request} />
          {actionable && (
            <div data-print-hidden>
              <ApprovalActions requestId={request.id} actionable={actionable} users={users} />
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-6">
          {document && <RequestDocumentCard document={document} />}
          {links && <RequestLinks links={links} hrefBase="/workspace/approvals" />}
          <ApprovalTimeline flow={flow} />
          <RequestDiscussion requestId={request.id} discussion={discussion} openConsultations={consultations} />
        </div>
      </div>
    </>
  );
}
