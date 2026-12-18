import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { VoucherDetail } from "@/modules/finance/components/voucher-detail";
import { getFinanceAccess, getVoucher } from "@/modules/finance/finance.query";
import { hasActivePersonalCertificate } from "@/modules/signatures/signatures.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Phiếu chi" };

export default async function VoucherPage({ params }: PageProps<"/workspace/finance/vouchers/[voucherId]">) {
  const { voucherId } = await params;
  const { user } = await requireSession();
  const [access, data, hasCertificate] = await Promise.all([getFinanceAccess(user.id), getVoucher(voucherId), hasActivePersonalCertificate(user.id)]);
  if (!data || (!access.canFinance && data.v.payeeUserId !== user.id && data.v.requesterId !== user.id)) notFound();
  return <VoucherDetail data={data} access={access} viewerId={user.id} hasCertificate={hasCertificate} />;
}
