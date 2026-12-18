import type { Metadata } from "next";

import { listApprovalLimits } from "@/modules/approvals/approvals.query";
import { ApprovalLimitsManager } from "@/modules/approvals/components/approval-limits-manager";
import { listUserOptions } from "@/modules/users/users.query";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Hạn mức phê duyệt" };

export default async function ApprovalLimitsPage() {
  await requireRole(ROLES.ADMIN);
  const [rows, users] = await Promise.all([listApprovalLimits(), listUserOptions()]);
  return <ApprovalLimitsManager rows={rows} users={users} />;
}
