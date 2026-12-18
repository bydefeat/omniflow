"use client";

import { ArrowDownOutlined, FlagOutlined, SendOutlined } from "@ant-design/icons";
import { Card, Tag } from "antd";

import { ROLE_LABELS } from "@/shared/constants/role.constant";

import { RETURN_TARGET_LABELS, STEP_MODE_META } from "../request-types.constant";
import { describeCondition } from "../request-types.service";
import type { ApprovalStepConfig, FormField, StepAssignee } from "../request-types.validation";

type UserChoice = { id: string; name: string };

function assigneeText(a: StepAssignee, users: UserChoice[]) {
  switch (a.kind) {
    case "MANAGER":
      return "Quản lý trực tiếp";
    case "DEPARTMENT_HEAD":
      return "Trưởng phòng của người làm đơn";
    case "ROLE":
      return ROLE_LABELS[a.role as keyof typeof ROLE_LABELS] ?? a.role ?? "";
    case "USER":
      return users.find((u) => u.id === a.userId)?.name ?? "Người cụ thể";
  }
}

function Arrow() {
  return (
    <div className="flex justify-center py-1 text-black/30">
      <ArrowDownOutlined />
    </div>
  );
}

export function FlowDiagram({
  steps,
  users,
  formFields,
  slaHours,
  allowOverBudget,
}: {
  steps: ApprovalStepConfig[];
  users: UserChoice[];
  formFields: FormField[];
  slaHours: number;
  allowOverBudget: boolean;
}) {
  const labels = Object.fromEntries(formFields.map((f) => [f.key, f.label]));
  return (
    <Card title="Sơ đồ quy trình" size="small">
      <div className="mx-auto max-w-md">
        <div className="flex items-center justify-center gap-2 rounded-full border border-dashed border-black/20 px-4 py-2 text-sm">
          <SendOutlined /> Người làm đơn nộp
        </div>
        {steps.map((step, index) => (
          <div key={index}>
            <Arrow />
            <div
              className={`rounded-lg border px-4 py-3 text-sm ${step.condition ? "border-dashed border-amber-400" : "border-black/15"}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {index + 1}. {step.name}
                </span>
                <Tag color={STEP_MODE_META[step.mode].color}>
                  {STEP_MODE_META[step.mode].label}
                  {step.mode === "QUORUM" ? ` ${step.quorum}/${step.assignees.length}` : ""}
                </Tag>
                {step.requiresSignature && <Tag color="gold">Ký {step.signerTitle ?? ""}</Tag>}
              </div>
              <div className="mt-1 text-black/65">
                {step.assignees
                  .map((a) => `${assigneeText(a, users)}${a.required ? " (bắt buộc)" : ""}`)
                  .join(", ")}
              </div>
              <div className="mt-1 text-xs text-black/45">
                {step.condition ? `Chỉ khi: ${describeCondition(step.condition, labels)}` : "Luôn áp dụng"} · Trả lại:{" "}
                {RETURN_TARGET_LABELS[step.returnTarget].toLowerCase()} · Hạn {step.slaHours ?? slaHours} giờ
                {step.escalateAfterHours ? ` · leo thang sau ${step.escalateAfterHours} giờ` : ""}
              </div>
            </div>
          </div>
        ))}
        <Arrow />
        <div className="rounded-lg border border-dashed border-black/15 px-4 py-2 text-xs text-black/55">
          Hệ thống tự thêm cấp trên nếu tổng tiền vượt hạn mức phê duyệt
          {allowOverBudget ? ", và thêm Tổng giám đốc nếu vượt ngân sách" : ""}. Bước có cùng người duyệt liền nhau được
          bỏ qua; người làm đơn không tự duyệt đơn của mình.
        </div>
        <Arrow />
        <div className="flex items-center justify-center gap-2 rounded-full bg-green-50 px-4 py-2 text-sm text-green-700">
          <FlagOutlined /> Đơn được duyệt
        </div>
      </div>
    </Card>
  );
}
