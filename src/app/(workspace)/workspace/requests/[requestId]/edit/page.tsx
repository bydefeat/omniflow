import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { previewRoute, resubmitRequest, submitRequest } from "@/modules/approvals/approvals.action";
import { getLatestReturn } from "@/modules/approvals/approvals.query";
import { CancelRequestButton } from "@/modules/approvals/components/cancel-request-button";
import { ReturnNotice } from "@/modules/approvals/components/return-notice";
import { getLeaveFormContext } from "@/modules/leave/leave.query";
import { type ActiveRequestType, listActiveRequestTypes } from "@/modules/request-types/request-types.query";
import { DeleteDraftButton } from "@/modules/requests/components/delete-draft-button";
import { RequestForm } from "@/modules/requests/components/request-form";
import { getDraftForEdit } from "@/modules/requests/requests.query";
import { listUserOptions } from "@/modules/users/users.query";
import { FinanceLink } from "@/modules/finance/components/finance-link";
import { RequestLinks } from "@/modules/finance/components/request-links";
import { getRequestLinks, hasFinanceSettings } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Sửa đơn" };

export default async function EditDraftPage({ params }: PageProps<"/workspace/requests/[requestId]/edit">) {
  const { requestId } = await params;
  const { user } = await requireSession();
  const draft = await getDraftForEdit(requestId, user.id);
  if (!draft) notFound();
  const [users, finance, leave, links] = await Promise.all([
    listUserOptions({ excludeId: user.id }),
    hasFinanceSettings(draft.requestTypeId),
    getLeaveFormContext(user.id),
    getRequestLinks(draft.id, user.id),
  ]);
  const financeLink = finance && <FinanceLink requestId={draft.id} />;
  const linksCard = links && (
    <div className="mb-6">
      <RequestLinks links={links} hrefBase="/workspace/requests" />
    </div>
  );

  if (draft.status === "RETURNED" && draft.snapshot) {
    const returned = await getLatestReturn(draft.id);
    const type: ActiveRequestType = {
      id: draft.requestTypeId,
      code: "",
      name: draft.typeName,
      description: null,
      slaHours: draft.snapshot.slaHours,
      hasLineItems: draft.snapshot.hasLineItems,
      formSchema: draft.snapshot.formSchema,
      defaultUrgency: draft.urgency,
      requiresRequesterSignature: draft.snapshot.requiresRequesterSignature,
      steps: draft.snapshot.steps.map((s) => ({ requestTypeId: draft.requestTypeId, stepOrder: s.stepOrder, name: s.name })),
    };
    return (
      <>
        <PageHeader
          title="Bổ sung đơn"
          subtitle={draft.typeName}
          backHref={`/workspace/requests/${draft.id}`}
          extra={
            <>
              {financeLink}
              <CancelRequestButton requestId={draft.id} redirectTo={`/workspace/requests/${draft.id}`} />
            </>
          }
        />
        {returned && <ReturnNotice info={returned} />}
        {linksCard}
        <RequestForm types={[type]} draft={draft} users={users} submitAction={resubmitRequest} previewAction={previewRoute} resubmit leave={leave} />
      </>
    );
  }

  const types = await listActiveRequestTypes();
  return (
    <>
      <PageHeader title="Sửa đơn nháp" backHref="/workspace/requests" extra={
          <>
            {financeLink}
            <DeleteDraftButton requestId={draft.id} />
          </>
        }
      />
      {linksCard}
      <RequestForm types={types} draft={draft} users={users} submitAction={submitRequest} previewAction={previewRoute} leave={leave} />
    </>
  );
}
