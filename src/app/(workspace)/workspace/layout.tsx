import { type ReactNode, Suspense } from "react";

import { canAccessApprovals } from "@/modules/approvals/approvals.query";
import { canDelegate, hasReceivedDelegations } from "@/modules/delegations/delegations.query";
import { getFinanceAccess } from "@/modules/finance/finance.query";
import { InboxBadge } from "@/modules/insights/components/inbox-badge";
import { getUnitScope } from "@/modules/insights/insights.query";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";
import { GlobalSearchBox } from "@/modules/search/components/global-search-box";
import { WorkspaceLayout } from "@/shared/components/layouts/workspace";
import { PageSkeleton } from "@/shared/components/ui/page-skeleton";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

async function WorkspaceShell({ children }: { children: ReactNode }) {
  const { user } = await requireRole(ROLES.EMPLOYEE);
  const [canApprove, delegate, received, finance, unit] = await Promise.all([
    canAccessApprovals(user.id),
    canDelegate(user.id),
    hasReceivedDelegations(user.id),
    getFinanceAccess(user.id),
    getUnitScope(user.id),
  ]);

  return (
    <WorkspaceLayout
      user={{ name: user.name, email: user.email, role: user.role, image: user.image }}
      access={{ canApprove, canDelegate: delegate || received, canFinance: finance.canFinance, canManage: unit !== null }}
      headerStart={<GlobalSearchBox />}
      headerExtra={<NotificationBell />}
      badges={{
        approvals: <InboxBadge kind="approvals" />,
        "outgoing-documents": <InboxBadge kind="outgoing" />,
        "incoming-documents": <InboxBadge kind="incoming" />,
        signing: <InboxBadge kind="signing" />,
        "finance-vouchers": <InboxBadge kind="vouchers" />,
      }}
    >
      {children}
    </WorkspaceLayout>
  );
}

export default function Layout({ children }: LayoutProps<"/workspace">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WorkspaceShell>{children}</WorkspaceShell>
    </Suspense>
  );
}
