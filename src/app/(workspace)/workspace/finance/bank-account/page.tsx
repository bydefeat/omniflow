import type { Metadata } from "next";

import { BankAccountForm } from "@/modules/finance/components/bank-account-form";
import { BANK_CONSENT_TEXT } from "@/modules/finance/finance.constant";
import { loadSettings } from "@/modules/finance/finance.ledger";
import { getMyBankAccount } from "@/modules/finance/finance.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { db } from "@/shared/libs/db.lib";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tài khoản nhận tiền" };

export default async function BankAccountPage() {
  const { user } = await requireSession();
  const [account, settings] = await Promise.all([getMyBankAccount(user.id), loadSettings(db)]);
  return (
    <>
      <PageHeader title="Tài khoản nhận tiền" subtitle="Dùng khi công ty chuyển khoản tạm ứng, hoàn ứng cho bạn" />
      <BankAccountForm account={account} consentText={BANK_CONSENT_TEXT} consentVersion={settings.bankConsentVersion} />
    </>
  );
}
