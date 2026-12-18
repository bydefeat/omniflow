import { z } from "zod";

import { DOCUMENT_KINDS } from "@/modules/documents/documents.constant";
import { FUNCTIONAL_ROLES } from "@/shared/constants/role.constant";

export const FIELD_TYPES = ["text", "textarea", "number", "money", "date", "dateRange", "time", "select", "user"] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

const FUNCTIONAL_ROLE_VALUES: readonly string[] = FUNCTIONAL_ROLES.map((r) => r.value);

export const formFieldSchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(/^[a-z][a-zA-Z0-9_]{0,39}$/, "Mã trường bắt đầu bằng chữ thường, chỉ gồm chữ, số, _"),
    label: z.string().trim().min(1, "Vui lòng nhập nhãn").max(100),
    type: z.enum(FIELD_TYPES),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1)).max(50).optional(),
  })
  .refine((f) => f.type !== "select" || (f.options?.length ?? 0) > 0, {
    message: "Trường lựa chọn cần ít nhất một giá trị",
    path: ["options"],
  });

export type FormField = z.infer<typeof formFieldSchema>;

export const formSchemaInput = z.object({
  requestTypeId: z.string().min(1),
  fields: z
    .array(formFieldSchema)
    .max(30, "Tối đa 30 trường")
    .refine((fields) => new Set(fields.map((f) => f.key)).size === fields.length, {
      message: "Mã trường bị trùng",
    }),
});

export const requestTypeInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, "Vui lòng nhập mã")
    .max(30)
    .regex(/^[A-Z0-9_]+$/, "Chỉ gồm chữ in hoa, số và dấu _"),
  name: z.string().trim().min(1, "Vui lòng nhập tên").max(100),
  description: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
  slaHours: z.number().int().min(1, "Tối thiểu 1 giờ").max(720, "Tối đa 720 giờ"),
  hasLineItems: z.boolean(),
  defaultUrgency: z.enum(["NORMAL", "URGENT", "VERY_URGENT", "FLASH"]).default("NORMAL"),
  allowOverBudget: z.boolean().default(false),
  requiresRequesterSignature: z.boolean().default(false),
  outputDocumentKind: z.enum(DOCUMENT_KINDS).nullish().transform((v) => v ?? null),
});

export const requestTypeUpdateInput = requestTypeInput.extend({ id: z.string().min(1) });

export const requestTypeActiveInput = z.object({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export const STEP_MODES = ["ONE", "ANY", "ALL", "QUORUM"] as const;
export type StepMode = (typeof STEP_MODES)[number];

export const ASSIGNEE_KINDS = ["MANAGER", "DEPARTMENT_HEAD", "ROLE", "USER"] as const;
export type AssigneeKind = (typeof ASSIGNEE_KINDS)[number];

export const URGENCIES = ["NORMAL", "URGENT", "VERY_URGENT", "FLASH"] as const;
export type Urgency = (typeof URGENCIES)[number];

export const CONDITION_OPS = ["=", "!=", ">", ">=", "<", "<=", "in"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export type ConditionLeaf = { field: string; op: ConditionOp; value: string | string[] };
export type Condition = ConditionLeaf | { all: Condition[] } | { any: Condition[] };

const FIELD_PATTERN = /^(totalAmount|departmentCode|urgency|form\.[a-z][a-zA-Z0-9_]{0,39})$/;

const conditionLeaf = z
  .object({
    field: z.string().regex(FIELD_PATTERN, "Trường điều kiện không hợp lệ"),
    op: z.enum(CONDITION_OPS),
    value: z.union([z.string().trim().min(1, "Nhập giá trị so sánh").max(200), z.array(z.string().trim().min(1).max(100)).min(1).max(30)]),
  })
  .superRefine((leaf, ctx) => {
    const list = Array.isArray(leaf.value);
    if ((leaf.op === "in") !== list) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "Phép \"thuộc\" cần danh sách giá trị, các phép khác cần một giá trị" });
      return;
    }
    if (leaf.field === "totalAmount") {
      if (list || !/^\d{1,18}$/.test(leaf.value as string)) {
        ctx.addIssue({ code: "custom", path: ["value"], message: "Tổng tiền phải là số nguyên đồng" });
      }
    }
    if (leaf.field === "departmentCode" && !["=", "!=", "in"].includes(leaf.op)) {
      ctx.addIssue({ code: "custom", path: ["op"], message: "Phòng ban chỉ so sánh bằng, khác hoặc thuộc" });
    }
    if (leaf.field === "urgency") {
      const values = list ? (leaf.value as string[]) : [leaf.value as string];
      if (!values.every((v) => (URGENCIES as readonly string[]).includes(v))) {
        ctx.addIssue({ code: "custom", path: ["value"], message: "Độ khẩn không hợp lệ" });
      }
    }
  });

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    conditionLeaf,
    z.object({ all: z.array(conditionSchema).min(1).max(10) }).strict(),
    z.object({ any: z.array(conditionSchema).min(1).max(10) }).strict(),
  ]),
);

const ASSIGNABLE_ROLE_VALUES: readonly string[] = [...FUNCTIONAL_ROLE_VALUES, "approver"];

export const stepAssigneeInput = z
  .object({
    kind: z.enum(ASSIGNEE_KINDS),
    role: z
      .string()
      .nullish()
      .transform((v) => v || null),
    userId: z
      .string()
      .nullish()
      .transform((v) => v || null),
    required: z.boolean().default(false),
  })
  .refine((a) => (a.kind === "ROLE") === (a.role !== null && ASSIGNABLE_ROLE_VALUES.includes(a.role)), {
    message: "Người duyệt theo vai trò cần chọn vai trò",
    path: ["role"],
  })
  .refine((a) => (a.kind === "USER") === (a.userId !== null), {
    message: "Người duyệt cụ thể cần chọn người",
    path: ["userId"],
  })
  .transform((a) => ({
    kind: a.kind,
    role: a.kind === "ROLE" ? a.role : null,
    userId: a.kind === "USER" ? a.userId : null,
    required: a.required,
  }));

const optionalHours = z
  .number()
  .int()
  .min(1, "Tối thiểu 1 giờ")
  .max(720, "Tối đa 720 giờ")
  .nullish()
  .transform((v) => v ?? null);

export const approvalStepInput = z
  .object({
    name: z.string().trim().min(1, "Vui lòng nhập tên bước").max(100),
    mode: z.enum(STEP_MODES),
    quorum: z
      .number()
      .int()
      .min(1)
      .max(20)
      .nullish()
      .transform((v) => v ?? null),
    assignees: z.array(stepAssigneeInput).min(1, "Mỗi bước cần ít nhất một người duyệt").max(10),
    condition: conditionSchema.nullish().transform((v) => v ?? null),
    returnTarget: z.enum(["REQUESTER", "PREVIOUS_STEP"]).default("REQUESTER"),
    resumeFrom: z.enum(["RETURNING_STEP", "FIRST_STEP"]).default("RETURNING_STEP"),
    requiresSignature: z.boolean().default(false),
    signerTitle: z
      .string()
      .trim()
      .max(100)
      .nullish()
      .transform((v) => v || null),
    slaHours: optionalHours,
    escalateAfterHours: optionalHours,
  })
  .superRefine((s, ctx) => {
    if (s.mode === "ONE" && (s.assignees.length !== 1 || s.assignees[0].kind === "ROLE")) {
      ctx.addIssue({
        code: "custom",
        path: ["assignees"],
        message: "Chế độ một người cần đúng một người duyệt (quản lý, trưởng phòng hoặc người cụ thể); nhóm theo vai trò hãy chọn \"Ai duyệt trước\"",
      });
    }
    if (s.mode === "QUORUM" && s.quorum === null) {
      ctx.addIssue({ code: "custom", path: ["quorum"], message: "Chế độ biểu quyết cần số phiếu tối thiểu" });
    }
    if (s.mode !== "QUORUM" && s.quorum !== null) {
      ctx.addIssue({ code: "custom", path: ["quorum"], message: "Chỉ chế độ biểu quyết mới có số phiếu tối thiểu" });
    }
  })
  .transform((s) => ({ ...s, assignees: s.assignees.map((a) => ({ ...a, required: s.mode === "QUORUM" && a.required })) }));

export const approvalStepsInput = z.object({
  requestTypeId: z.string().min(1),
  steps: z.array(approvalStepInput).min(1, "Cần ít nhất một bước duyệt").max(10),
});

export type StepAssignee = z.output<typeof stepAssigneeInput>;
export type ApprovalStepConfig = z.output<typeof approvalStepInput>;

export type FormSchemaInput = z.infer<typeof formSchemaInput>;
export type ApprovalStepsInput = z.infer<typeof approvalStepsInput>;
export type RequestTypeFormValues = z.input<typeof requestTypeInput>;
export type ApprovalStepValues = z.input<typeof approvalStepInput>;

const requiredMessage = "Vui lòng nhập trường này";

export function buildFormValidator(fields: FormField[], options: { partial?: boolean } = {}) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of fields) {
    const required = field.required && !options.partial;
    let schema: z.ZodType;
    switch (field.type) {
      case "text":
      case "textarea": {
        const base = z.string().trim().max(field.type === "text" ? 500 : 5000);
        schema = required ? base.min(1, requiredMessage) : base.nullish();
        break;
      }
      case "number":
        schema = required ? z.number(requiredMessage) : z.number().nullish();
        break;
      case "money": {
        const amount = z.string(requiredMessage).regex(/^\d{1,15}$/, "Số tiền là số nguyên đồng, không âm");
        schema = required ? amount : amount.nullish();
        break;
      }
      case "date":
        schema = required ? z.iso.date(requiredMessage) : z.iso.date().nullish();
        break;
      case "dateRange": {
        const range = z
          .tuple([z.iso.date(), z.iso.date()])
          .refine(([from, to]) => from <= to, "Ngày kết thúc phải sau ngày bắt đầu");
        schema = required ? range : range.nullish();
        break;
      }
      case "time": {
        const time = z.string(requiredMessage).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ phải theo dạng HH:mm");
        schema = required ? time : time.nullish();
        break;
      }
      case "user": {
        const person = z.string(requiredMessage).min(1, requiredMessage).max(100);
        schema = required ? person : person.nullish();
        break;
      }
      case "select": {
        const choice = z.enum((field.options ?? [""]) as [string, ...string[]]);
        schema = required ? choice : choice.nullish();
        break;
      }
    }
    shape[field.key] = schema;
  }
  return z.object(shape);
}
