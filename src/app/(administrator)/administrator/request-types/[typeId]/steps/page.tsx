import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FlowDiagram } from "@/modules/request-types/components/flow-diagram";
import { StepsEditor } from "@/modules/request-types/components/steps-editor";
import { getRequestType } from "@/modules/request-types/request-types.query";
import { listUserOptions } from "@/modules/users/users.query";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Bước duyệt" };

export default async function RequestTypeStepsPage({ params }: PageProps<"/administrator/request-types/[typeId]/steps">) {
  await requireRole(ROLES.ADMIN);
  const { typeId } = await params;
  const [type, users] = await Promise.all([getRequestType(typeId), listUserOptions()]);
  if (!type) notFound();
  const steps = type.steps.map((s) => ({
    name: s.name,
    mode: s.mode,
    quorum: s.quorum,
    assignees: s.assignees,
    condition: s.condition,
    returnTarget: s.returnTarget,
    resumeFrom: s.resumeFrom,
    requiresSignature: s.requiresSignature,
    signerTitle: s.signerTitle,
    slaHours: s.slaHours,
    escalateAfterHours: s.escalateAfterHours,
  }));
  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <div className="xl:col-span-3">
        <StepsEditor
          key={type.steps.map((s) => `${s.id}:${s.updatedAt.toISOString()}`).join()}
          typeId={type.id}
          steps={steps}
          users={users}
          formFields={type.formSchema}
        />
      </div>
      <div className="xl:col-span-2">
        <FlowDiagram
          steps={steps}
          users={users}
          formFields={type.formSchema}
          slaHours={type.slaHours}
          allowOverBudget={type.allowOverBudget}
        />
      </div>
    </div>
  );
}
