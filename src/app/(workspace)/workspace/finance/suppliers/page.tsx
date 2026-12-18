import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { SupplierManager } from "@/modules/finance/components/supplier-manager";
import { getFinanceAccess, listSuppliers } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Nhà cung cấp" };

export default async function SuppliersPage() {
  const { user } = await requireSession();
  const access = await getFinanceAccess(user.id);
  const canEdit = ["accountant", "chief_accountant", "purchaser", "admin"].some((r) => access.roles.includes(r));
  if (!access.canFinance && !canEdit) forbidden();
  const rows = await listSuppliers();
  return (
    <>
      <PageHeader title="Nhà cung cấp" subtitle="Danh mục người bán dùng cho đơn mua sắm, hóa đơn và ủy nhiệm chi" />
      <SupplierManager rows={rows} canEdit={canEdit} />
    </>
  );
}
