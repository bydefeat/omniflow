import type { Metadata } from "next";

import { FinanceAdmin } from "@/modules/finance/components/finance-admin";
import { getFinanceAdminData } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Cấu hình tài chính" };

export default async function FinanceAdminPage() {
  await requireRole(ROLES.ADMIN);
  const data = await getFinanceAdminData();
  return (
    <>
      <PageHeader title="Cấu hình tài chính" subtitle="Ngưỡng pháp lý, khoản mục chi, loại đơn tiền và ủy quyền ký chi" />
      <FinanceAdmin data={data} />
    </>
  );
}
