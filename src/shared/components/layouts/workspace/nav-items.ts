import { type NavItem, WORKSPACE_NAV } from "@/shared/constants/navigation.constant";

export type WorkspaceAccess = {
  canApprove: boolean;
  canDelegate: boolean;
  canFinance?: boolean;
  canManage?: boolean;
};

export function visibleWorkspaceNav({ canApprove, canDelegate, canFinance, canManage }: WorkspaceAccess): NavItem[] {
  return WORKSPACE_NAV.filter(
    (item) =>
      !item.access ||
      (item.access === "approvals" && canApprove) ||
      (item.access === "delegations" && canDelegate) ||
      (item.access === "finance" && canFinance) ||
      (item.access === "manager" && canManage),
  );
}
