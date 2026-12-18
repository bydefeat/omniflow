import { forbidden } from "next/navigation";

import { getFinanceAccess } from "@/modules/finance/finance.query";
import { requireSession } from "@/shared/libs/session.lib";

export async function requireFinance() {
  const { user } = await requireSession();
  const access = await getFinanceAccess(user.id);
  if (!access.canFinance) forbidden();
  return { user, access };
}
