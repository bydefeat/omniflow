import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getRequestDiscussion, getRequestFlow, getWaitingRounds } from "@/modules/approvals/approvals.query";
import { getWhereabouts } from "@/modules/approvals/approvals.tracking";
import { ApprovalTimeline } from "@/modules/approvals/components/approval-timeline";
import { ReassignApproval } from "@/modules/approvals/components/reassign-approval";
import { RequestDiscussion } from "@/modules/approvals/components/request-discussion";
import { WhereaboutsNotice } from "@/modules/approvals/components/whereabouts";
import { RequestDocumentCard } from "@/modules/documents/components/request-document-card";
import { getRequestOutgoing } from "@/modules/documents/documents.query";
import { RequestLinks } from "@/modules/finance/components/request-links";
import { getRequestLinks } from "@/modules/finance/finance.query";
import { RequestDetail } from "@/modules/requests/components/request-detail";
import { getRequestDetail } from "@/modules/requests/requests.query";
import { listUserOptions } from "@/modules/users/users.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { PrintButton } from "@/shared/components/ui/print-button";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Chi tiết đơn" };

export default async function AdminRequestPage({ params }: PageProps<"/administrator/requests/[requestId]">) {
  const { user } = await requireRole(ROLES.ADMIN);
  const { requestId } = await params;
  const [request, flow, waiting, discussion, users, whereabouts, document, links] = await Promise.all([
    getRequestDetail(requestId),
    getRequestFlow(requestId),
    getWaitingRounds(requestId),
    getRequestDiscussion(requestId),
    listUserOptions(),
    getWhereabouts([requestId]),
    getRequestOutgoing(requestId, user),
    getRequestLinks(requestId, user.id),
  ]);
  if (!request || !flow || request.status === "DRAFT") notFound();

  return (
    <>
      <PageHeader title={request.code} subtitle={request.typeName} backHref="/administrator/requests" extra={<PrintButton />} />
      <WhereaboutsNotice where={whereabouts.get(requestId) ?? null} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <RequestDetail request={request} />
        </div>
        <div className="min-w-0 space-y-6">
          {document && <RequestDocumentCard document={document} />}
          {links && <RequestLinks links={{ ...links, create: null }} hrefBase="/administrator/requests" />}
          <ApprovalTimeline flow={flow} />
          {waiting.map((round) => (
            <div key={round.approvalId} data-print-hidden>
              <ReassignApproval round={round} users={users} />
            </div>
          ))}
          <RequestDiscussion requestId={request.id} discussion={discussion} canComment={false} />
        </div>
      </div>
    </>
  );
}
