"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { App, Button, Card, Checkbox, Collapse, Input, InputNumber, Radio, Select, Switch, Tag } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SortableList } from "@/shared/components/ui/sortable-list";
import { FUNCTIONAL_ROLES } from "@/shared/constants/role.constant";

import { saveApprovalSteps } from "../request-types.action";
import {
  ASSIGNEE_KIND_LABELS,
  CONDITION_FIELD_LABELS,
  CONDITION_OP_LABELS,
  RESUME_FROM_LABELS,
  RETURN_TARGET_LABELS,
  STEP_MODE_META,
  URGENCY_META,
} from "../request-types.constant";
import { describeCondition } from "../request-types.service";
import {
  type ApprovalStepConfig,
  type AssigneeKind,
  type Condition,
  CONDITION_OPS,
  type ConditionLeaf,
  type ConditionOp,
  type FormField,
  type StepAssignee,
  type StepMode,
} from "../request-types.validation";

type EditorStep = Omit<ApprovalStepConfig, "condition"> & {
  join: "all" | "any";
  leaves: ConditionLeaf[];
  complex: Condition | null;
};

type Row = { id: string; step: EditorStep };

type UserChoice = { id: string; name: string; employeeCode: string };

const ROLE_CHOICES = [{ value: "approver", label: "Người phê duyệt" }, ...FUNCTIONAL_ROLES];

function toEditor(step: ApprovalStepConfig): EditorStep {
  const { condition, ...rest } = step;
  const base = { ...rest, join: "all" as const, leaves: [] as ConditionLeaf[], complex: null };
  if (!condition) return base;
  if ("field" in condition) return { ...base, leaves: [condition] };
  const join = "all" in condition ? "all" : "any";
  const children = "all" in condition ? condition.all : condition.any;
  if (children.every((c) => "field" in c)) return { ...base, join, leaves: children as ConditionLeaf[] };
  return { ...base, complex: condition };
}

function fromEditor(step: EditorStep): ApprovalStepConfig {
  const { join, leaves, complex, ...rest } = step;
  const condition: Condition | null =
    complex ?? (leaves.length === 0 ? null : leaves.length === 1 ? leaves[0] : join === "all" ? { all: leaves } : { any: leaves });
  return { ...rest, condition };
}

const emptyStep = (): EditorStep => ({
  name: "",
  mode: "ONE",
  quorum: null,
  assignees: [{ kind: "MANAGER", role: null, userId: null, required: false }],
  returnTarget: "REQUESTER",
  resumeFrom: "RETURNING_STEP",
  requiresSignature: false,
  signerTitle: null,
  slaHours: null,
  escalateAfterHours: null,
  join: "all",
  leaves: [],
  complex: null,
});

export function StepsEditor({
  typeId,
  steps,
  users,
  formFields,
}: {
  typeId: string;
  steps: ApprovalStepConfig[];
  users: UserChoice[];
  formFields: FormField[];
}) {
  const router = useRouter();
  const { message } = App.useApp();
  const [rows, setRows] = useState<Row[]>(() => steps.map((step) => ({ id: crypto.randomUUID(), step: toEditor(step) })));
  const [saving, setSaving] = useState(false);
  const labels = Object.fromEntries(formFields.map((f) => [f.key, f.label]));

  const fieldOptions = [
    ...Object.entries(CONDITION_FIELD_LABELS).map(([value, label]) => ({ value, label })),
    ...formFields.map((f) => ({ value: `form.${f.key}`, label: `Biểu mẫu: ${f.label}` })),
  ];

  function update(id: string, patch: Partial<EditorStep>) {
    setRows((current) => current.map((r) => (r.id === id ? { ...r, step: { ...r.step, ...patch } } : r)));
  }

  function updateAssignee(row: Row, index: number, patch: Partial<StepAssignee>) {
    update(row.id, { assignees: row.step.assignees.map((a, i) => (i === index ? { ...a, ...patch } : a)) });
  }

  function updateLeaf(row: Row, index: number, patch: Partial<ConditionLeaf>) {
    update(row.id, { leaves: row.step.leaves.map((l, i) => (i === index ? { ...l, ...patch } : l)) });
  }

  async function save() {
    setSaving(true);
    const [, error] = await saveApprovalSteps({ requestTypeId: typeId, steps: rows.map((r) => fromEditor(r.step)) });
    setSaving(false);
    if (error) {
      const detail = error.fieldErrors ? Object.values(error.fieldErrors).flat().find(Boolean) : null;
      return message.error(detail ?? error.message);
    }
    message.success("Đã lưu quy trình duyệt. Đơn đang chạy vẫn theo quy trình lúc nộp.");
    router.refresh();
  }

  function valueInput(row: Row, leaf: ConditionLeaf, index: number) {
    if (leaf.op === "in") {
      return (
        <Select
          mode="tags"
          className="min-w-40 flex-1"
          value={Array.isArray(leaf.value) ? leaf.value : leaf.value ? [leaf.value] : []}
          onChange={(value) => updateLeaf(row, index, { value })}
          options={
            leaf.field === "urgency"
              ? Object.entries(URGENCY_META).map(([value, m]) => ({ value, label: m.label }))
              : (formFields.find((f) => `form.${f.key}` === leaf.field)?.options ?? []).map((o) => ({ value: o, label: o }))
          }
          placeholder="Các giá trị"
        />
      );
    }
    const value = Array.isArray(leaf.value) ? (leaf.value[0] ?? "") : leaf.value;
    if (leaf.field === "urgency") {
      return (
        <Select
          className="min-w-32 flex-1"
          value={value || undefined}
          onChange={(v) => updateLeaf(row, index, { value: v })}
          options={Object.entries(URGENCY_META).map(([v, m]) => ({ value: v, label: m.label }))}
        />
      );
    }
    const options = formFields.find((f) => `form.${f.key}` === leaf.field)?.options;
    if (options) {
      return (
        <Select
          className="min-w-32 flex-1"
          value={value || undefined}
          onChange={(v) => updateLeaf(row, index, { value: v })}
          options={options.map((o) => ({ value: o, label: o }))}
        />
      );
    }
    return (
      <Input
        className="min-w-32 flex-1"
        value={value}
        inputMode={leaf.field === "totalAmount" ? "numeric" : undefined}
        placeholder={leaf.field === "totalAmount" ? "VD: 50000000" : "Giá trị"}
        suffix={leaf.field === "totalAmount" ? "đ" : undefined}
        onChange={(e) =>
          updateLeaf(row, index, {
            value: leaf.field === "totalAmount" ? e.target.value.replace(/\D/g, "") : e.target.value,
          })
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <SortableList
        items={rows}
        getId={(r) => r.id}
        onChange={setRows}
        renderItem={(row, index, handle) => {
          const step = row.step;
          return (
            <Card size="small">
              <div className="flex items-start gap-2">
                <div className="pt-1">{handle}</div>
                <Tag color="blue" className="!mt-1.5">
                  Bước {index + 1}
                </Tag>
                <div className="flex-1 space-y-3">
                  <div className="grid gap-3 md:grid-cols-12">
                    <Input
                      className="md:col-span-5"
                      value={step.name}
                      maxLength={100}
                      placeholder="VD: Trưởng phòng duyệt"
                      onChange={(e) => update(row.id, { name: e.target.value })}
                    />
                    <Select<StepMode>
                      className="md:col-span-4"
                      value={step.mode}
                      onChange={(mode) => update(row.id, { mode, quorum: mode === "QUORUM" ? (step.quorum ?? 2) : null })}
                      options={Object.entries(STEP_MODE_META).map(([value, m]) => ({
                        value: value as StepMode,
                        label: `${m.label} — ${m.hint}`,
                      }))}
                    />
                    <div className="flex gap-2 md:col-span-3">
                      {step.mode === "QUORUM" && (
                        <InputNumber
                          min={1}
                          max={20}
                          value={step.quorum ?? 2}
                          addonBefore="Cần"
                          addonAfter="phiếu"
                          onChange={(quorum) => update(row.id, { quorum: quorum ?? 1 })}
                        />
                      )}
                      <Button
                        type="text"
                        danger
                        className="ms-auto"
                        icon={<DeleteOutlined />}
                        aria-label="Xóa bước"
                        onClick={() => setRows((current) => current.filter((r) => r.id !== row.id))}
                      />
                    </div>
                  </div>

                  <div className="rounded-md bg-black/[0.02] p-3">
                    <div className="mb-2 text-sm font-medium">Người duyệt</div>
                    <div className="space-y-2">
                      {step.assignees.map((assignee, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <Select<AssigneeKind>
                            className="min-w-64"
                            value={assignee.kind}
                            onChange={(kind) =>
                              updateAssignee(row, i, {
                                kind,
                                role: kind === "ROLE" ? FUNCTIONAL_ROLES[0].value : null,
                                userId: null,
                              })
                            }
                            options={Object.entries(ASSIGNEE_KIND_LABELS).map(([value, label]) => ({
                              value: value as AssigneeKind,
                              label,
                            }))}
                          />
                          {assignee.kind === "ROLE" && (
                            <Select
                              className="min-w-48"
                              value={assignee.role ?? undefined}
                              onChange={(role) => updateAssignee(row, i, { role })}
                              options={ROLE_CHOICES.map((r) => ({ value: r.value, label: r.label }))}
                            />
                          )}
                          {assignee.kind === "USER" && (
                            <Select
                              className="min-w-56"
                              showSearch
                              optionFilterProp="label"
                              placeholder="Chọn người"
                              value={assignee.userId ?? undefined}
                              onChange={(userId) => updateAssignee(row, i, { userId })}
                              options={users.map((u) => ({ value: u.id, label: `${u.name} (${u.employeeCode})` }))}
                            />
                          )}
                          {step.mode === "QUORUM" && (
                            <Checkbox
                              checked={assignee.required}
                              onChange={(e) => updateAssignee(row, i, { required: e.target.checked })}
                            >
                              Bắt buộc đồng ý
                            </Checkbox>
                          )}
                          {step.assignees.length > 1 && (
                            <Button
                              type="text"
                              size="small"
                              icon={<DeleteOutlined />}
                              aria-label="Bỏ người duyệt"
                              onClick={() => update(row.id, { assignees: step.assignees.filter((_, j) => j !== i) })}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                    {step.mode !== "ONE" && (
                      <Button
                        size="small"
                        type="link"
                        icon={<PlusOutlined />}
                        className="!px-0"
                        onClick={() =>
                          update(row.id, {
                            assignees: [...step.assignees, { kind: "ROLE", role: FUNCTIONAL_ROLES[0].value, userId: null, required: false }],
                          })
                        }
                      >
                        Thêm người duyệt
                      </Button>
                    )}
                  </div>

                  <div className="rounded-md bg-black/[0.02] p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">Điều kiện áp dụng</span>
                      {step.leaves.length > 1 && (
                        <Radio.Group
                          size="small"
                          value={step.join}
                          onChange={(e) => update(row.id, { join: e.target.value })}
                          options={[
                            { value: "all", label: "Thỏa tất cả" },
                            { value: "any", label: "Thỏa một trong các" },
                          ]}
                          optionType="button"
                        />
                      )}
                      {step.leaves.length === 0 && !step.complex && <span className="text-black/45">Luôn áp dụng</span>}
                    </div>
                    {step.complex ? (
                      <div className="flex items-center gap-2 text-sm">
                        <span>{describeCondition(step.complex, labels)}</span>
                        <Button size="small" onClick={() => update(row.id, { complex: null })}>
                          Xóa điều kiện
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {step.leaves.map((leaf, i) => (
                          <div key={i} className="flex flex-wrap items-center gap-2">
                            <Select
                              className="min-w-48"
                              value={leaf.field}
                              onChange={(field) => updateLeaf(row, i, { field, value: leaf.op === "in" ? [] : "" })}
                              options={fieldOptions}
                            />
                            <Select<ConditionOp>
                              className="w-28"
                              value={leaf.op}
                              onChange={(op) => updateLeaf(row, i, { op, value: op === "in" ? [] : "" })}
                              options={CONDITION_OPS.filter(
                                (op) => leaf.field !== "departmentCode" || ["=", "!=", "in"].includes(op),
                              )
                                .filter((op) => leaf.field !== "totalAmount" || op !== "in")
                                .map((op) => ({ value: op, label: CONDITION_OP_LABELS[op] }))}
                            />
                            {valueInput(row, leaf, i)}
                            <Button
                              type="text"
                              size="small"
                              icon={<DeleteOutlined />}
                              aria-label="Bỏ điều kiện"
                              onClick={() => update(row.id, { leaves: step.leaves.filter((_, j) => j !== i) })}
                            />
                          </div>
                        ))}
                        <Button
                          size="small"
                          type="link"
                          icon={<PlusOutlined />}
                          className="!px-0"
                          onClick={() =>
                            update(row.id, { leaves: [...step.leaves, { field: "totalAmount", op: ">", value: "" }] })
                          }
                        >
                          Thêm điều kiện
                        </Button>
                      </div>
                    )}
                  </div>

                  <Collapse
                    size="small"
                    items={[
                      {
                        key: "more",
                        label: "Trả lại, ký duyệt, thời hạn",
                        children: (
                          <div className="grid gap-3 md:grid-cols-2">
                            <label className="space-y-1 text-sm">
                              <div>Khi trả lại</div>
                              <Select
                                className="w-full"
                                value={step.returnTarget}
                                onChange={(returnTarget) => update(row.id, { returnTarget })}
                                options={Object.entries(RETURN_TARGET_LABELS).map(([value, label]) => ({
                                  value: value as EditorStep["returnTarget"],
                                  label,
                                }))}
                              />
                            </label>
                            <label className="space-y-1 text-sm">
                              <div>Sau khi người làm đơn trình lại</div>
                              <Select
                                className="w-full"
                                value={step.resumeFrom}
                                onChange={(resumeFrom) => update(row.id, { resumeFrom })}
                                options={Object.entries(RESUME_FROM_LABELS).map(([value, label]) => ({
                                  value: value as EditorStep["resumeFrom"],
                                  label,
                                }))}
                              />
                            </label>
                            <div className="space-y-1 text-sm">
                              <div className="flex items-center gap-2">
                                <Switch
                                  size="small"
                                  checked={step.requiresSignature}
                                  onChange={(requiresSignature) => update(row.id, { requiresSignature })}
                                />
                                Bước này phải ký (nhập lại mật khẩu, lưu mã băm nội dung)
                              </div>
                              {step.requiresSignature && (
                                <Input
                                  value={step.signerTitle ?? ""}
                                  maxLength={100}
                                  placeholder="Chức danh in ở khối chữ ký, VD: KẾ TOÁN TRƯỞNG"
                                  onChange={(e) => update(row.id, { signerTitle: e.target.value })}
                                />
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2 text-sm">
                              <InputNumber
                                min={1}
                                max={720}
                                value={step.slaHours}
                                placeholder="Theo loại đơn"
                                addonBefore="Hạn xử lý"
                                addonAfter="giờ"
                                onChange={(slaHours) => update(row.id, { slaHours })}
                              />
                              <InputNumber
                                min={1}
                                max={720}
                                value={step.escalateAfterHours}
                                placeholder="Không"
                                addonBefore="Leo thang sau"
                                addonAfter="giờ"
                                onChange={(escalateAfterHours) => update(row.id, { escalateAfterHours })}
                              />
                            </div>
                          </div>
                        ),
                      },
                    ]}
                  />
                </div>
              </div>
            </Card>
          );
        }}
      />

      <div className="flex flex-wrap justify-between gap-2">
        <Button
          icon={<PlusOutlined />}
          disabled={rows.length >= 10}
          onClick={() => setRows((current) => [...current, { id: crypto.randomUUID(), step: emptyStep() }])}
        >
          Thêm bước
        </Button>
        <Button type="primary" onClick={save} loading={saving}>
          Lưu quy trình
        </Button>
      </div>
    </div>
  );
}
