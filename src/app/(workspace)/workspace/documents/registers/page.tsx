import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { RegistersManager } from "@/modules/documents/components/document-admin";
import { isClerk, listRegisters } from "@/modules/documents/documents.query";
import { vietnamYear } from "@/modules/documents/documents.service";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Sổ văn bản" };

export default async function RegistersPage() {
  const { user } = await requireSession();
  if (!isClerk(user.role)) forbidden();
  const registers = await listRegisters();
  return (
    <>
      <PageHeader title="Sổ đăng ký văn bản đi, đến" backHref="/workspace/documents/outgoing" />
      <RegistersManager registers={registers} year={vietnamYear()} />
    </>
  );
}
