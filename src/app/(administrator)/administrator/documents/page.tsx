import type { Metadata } from "next";

import { OrganizationSettingsForm, RegistersManager } from "@/modules/documents/components/document-admin";
import { getOrganizationSettings, listDocumentPeople, listRegisters } from "@/modules/documents/documents.query";
import { vietnamYear } from "@/modules/documents/documents.service";
import { PageHeader } from "@/shared/components/ui/page-header";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Văn thư" };

export default async function DocumentSettingsPage() {
  await requireRole(ROLES.ADMIN);
  const [settings, registers, { people }] = await Promise.all([getOrganizationSettings(), listRegisters(), listDocumentPeople()]);
  return (
    <>
      <PageHeader title="Văn thư" subtitle="Cơ quan ban hành, người đại diện theo pháp luật và sổ văn bản" />
      <div className="space-y-4">
        <OrganizationSettingsForm settings={settings} people={people.map((p) => ({ id: p.id, name: `${p.name} – ${p.title}` }))} />
        <RegistersManager registers={registers} year={vietnamYear()} />
      </div>
    </>
  );
}
