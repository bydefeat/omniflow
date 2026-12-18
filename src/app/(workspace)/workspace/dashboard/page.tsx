import type { Metadata } from "next";
import { InboxCard } from "@/modules/insights/components/inbox-card";
import { getInbox } from "@/modules/insights/insights.inbox";
import { LeaveBalanceCard } from "@/modules/leave/components/leave-balance-card";
import { getCurrentLeaveBalance } from "@/modules/leave/leave.query";
import { MyRequestsSummary } from "@/modules/requests/components/my-requests-summary";
import { countMyRequestsByStatus, listMyRequests } from "@/modules/requests/requests.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tổng quan" };

export default async function DashboardPage() {
  const { user } = await requireSession();
  const [counts, recent, inbox, leave] = await Promise.all([
    countMyRequestsByStatus(user.id),
    listMyRequests(user.id, 5),
    getInbox(user),
    getCurrentLeaveBalance(user.id),
  ]);

  return (
    <>
      <PageHeader title={`Xin chào, ${user.name}`} subtitle="Việc đang chờ bạn và tình hình các đề xuất của bạn" />
      <div className="space-y-6">
        <InboxCard inbox={inbox} />
        <MyRequestsSummary counts={counts} recent={recent} />
        <LeaveBalanceCard balance={leave} />
      </div>
    </>
  );
}
