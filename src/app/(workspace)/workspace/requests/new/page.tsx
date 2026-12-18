import type { Metadata } from "next";

import { previewRoute, submitRequest } from "@/modules/approvals/approvals.action";
import { getLeaveFormContext } from "@/modules/leave/leave.query";
import { listActiveRequestTypes } from "@/modules/request-types/request-types.query";
import { RequestForm } from "@/modules/requests/components/request-form";
import { listUserOptions } from "@/modules/users/users.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tạo đề xuất" };

export default async function NewRequestPage() {
  const { user } = await requireSession();
  const [types, users, leave] = await Promise.all([
    listActiveRequestTypes(),
    listUserOptions({ excludeId: user.id }),
    getLeaveFormContext(user.id),
  ]);
  return (
    <>
      <PageHeader title="Tạo đề xuất mới" backHref="/workspace/requests" />
      <RequestForm types={types} users={users} submitAction={submitRequest} previewAction={previewRoute} leave={leave} />
    </>
  );
}
