import { redirect } from "next/navigation";

import { getFinanceAccess } from "@/modules/finance/finance.query";
import { requireSession } from "@/shared/libs/session.lib";

export default async function FinancePage() {
  const { user } = await requireSession();
  const access = await getFinanceAccess(user.id);
  redirect(access.canFinance ? "/workspace/finance/payables" : "/workspace/finance/bank-account");
}
