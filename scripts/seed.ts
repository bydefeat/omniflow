import { eq } from "drizzle-orm";

import type { ApprovalStepConfig, AssigneeKind, FormField, Urgency } from "@/modules/request-types/request-types.validation";
import { seedAssets } from "@/modules/assets/assets.seed";
import { seedBookings } from "@/modules/bookings/bookings.seed";
import { ensureFinanceGuards } from "@/modules/finance/finance.guards";
import { seedRecords } from "@/modules/records/records.seed";
import { seedFinance } from "@/modules/finance/finance.seed";
import type { DocumentKind } from "@/modules/documents/documents.constant";
import { seedDocuments } from "@/modules/documents/documents.seed";
import { LEAVE_HALF_FIELDS, LEAVE_KINDS } from "@/modules/leave/leave.constant";
import { seedHolidays, seedLeave } from "@/modules/leave/leave.seed";
import { seedSignatures } from "@/modules/signatures/signatures.seed";
import {
  approvalLimits,
  approvalStepAssignees,
  approvalSteps,
  delegations,
  departments,
  requestTypes,
  user,
} from "@/modules/schema";
import { ROLES } from "@/shared/constants/role.constant";
import { auth } from "@/shared/libs/auth.lib";
import { db } from "@/shared/libs/db.lib";

async function ensureDepartment(code: string, name: string) {
  const [existing] = await db.select().from(departments).where(eq(departments.code, code));
  if (existing) return existing.id;
  const [created] = await db.insert(departments).values({ code, name }).returning();
  return created.id;
}

async function ensureUser(input: {
  email: string;
  password: string;
  name: string;
  employeeCode: string;
  departmentId: string;
  managerId?: string | null;
  roles: string[];
}) {
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, input.email));
  if (existing) return existing.id;

  const result = await auth.api.createUser({
    body: {
      email: input.email,
      password: input.password,
      name: input.name,
      data: {
        role: [ROLES.EMPLOYEE, ...input.roles],
        employeeCode: input.employeeCode,
        departmentId: input.departmentId,
        managerId: input.managerId ?? null,
      },
    },
  });
  console.info(`  + ${input.email}`);
  return result.user.id;
}

type StepSeed = Partial<Omit<ApprovalStepConfig, "name" | "assignees">> & {
  name: string;
  assignees: { kind: AssigneeKind; role?: string; userId?: string; required?: boolean }[];
};

async function ensureRequestType(input: {
  code: string;
  name: string;
  description: string;
  slaHours: number;
  hasLineItems: boolean;
  defaultUrgency?: Urgency;
  allowOverBudget?: boolean;
  requiresRequesterSignature?: boolean;
  outputDocumentKind?: DocumentKind | null;
  formSchema: FormField[];
  steps: StepSeed[];
}) {
  const [existing] = await db.select().from(requestTypes).where(eq(requestTypes.code, input.code));
  if (existing) return;
  const { steps, ...values } = input;
  await db.transaction(async (tx) => {
    const [created] = await tx.insert(requestTypes).values(values).returning();
    for (const [index, { assignees, ...step }] of steps.entries()) {
      const [saved] = await tx
        .insert(approvalSteps)
        .values({ mode: "ONE", ...step, requestTypeId: created.id, stepOrder: index + 1 })
        .returning({ id: approvalSteps.id });
      await tx.insert(approvalStepAssignees).values(
        assignees.map((a, sortOrder) => ({
          stepId: saved.id,
          sortOrder,
          kind: a.kind,
          role: a.role ?? null,
          userId: a.userId ?? null,
          required: a.required ?? false,
        })),
      );
    }
  });
  console.info(`  + loại đơn ${input.code}`);
}

async function ensureLimit(values: { role?: string; userId?: string; maxAmount: string | null }) {
  const existing = values.role
    ? await db.select().from(approvalLimits).where(eq(approvalLimits.role, values.role))
    : await db.select().from(approvalLimits).where(eq(approvalLimits.userId, values.userId!));
  if (existing.length === 0) await db.insert(approvalLimits).values(values);
}

async function seedAdmin(departmentId: string) {
  const email = process.env.DEFEAT_SEED_ADMIN_EMAIL;
  const password = process.env.DEFEAT_SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Thiếu DEFEAT_SEED_ADMIN_EMAIL hoặc DEFEAT_SEED_ADMIN_PASSWORD trong .env");
  }
  await ensureUser({
    email,
    password,
    name: "Quản trị viên",
    employeeCode: "ADMIN",
    departmentId,
    roles: [ROLES.ADMIN],
  });
}

async function seedDemo(boardId: string) {
  const password = process.env.DEFEAT_SEED_DEMO_PASSWORD || "Omniflow@123";
  const itId = await ensureDepartment("PB_IT", "Công nghệ thông tin");
  const accountingId = await ensureDepartment("PB_KT", "Kế toán");

  const ceo = await ensureUser({
    email: "ceo@omniflow.local",
    password,
    name: "Trần Minh Quân",
    employeeCode: "NV0001",
    departmentId: boardId,
    roles: [ROLES.APPROVER, "ceo"],
  });
  const cfo = await ensureUser({
    email: "cfo@omniflow.local",
    password,
    name: "Lê Thu Hà",
    employeeCode: "NV0002",
    departmentId: boardId,
    managerId: ceo,
    roles: [ROLES.APPROVER, "cfo"],
  });
  const itLead = await ensureUser({
    email: "truongphong.it@omniflow.local",
    password,
    name: "Phạm Đức Anh",
    employeeCode: "NV0003",
    departmentId: itId,
    managerId: ceo,
    roles: [ROLES.APPROVER],
  });
  await ensureUser({
    email: "ketoan@omniflow.local",
    password,
    name: "Ngô Thị Lan",
    employeeCode: "NV0004",
    departmentId: accountingId,
    managerId: cfo,
    roles: ["accountant"],
  });
  await ensureUser({
    email: "nhanvien.it@omniflow.local",
    password,
    name: "Võ Hoàng Nam",
    employeeCode: "NV0005",
    departmentId: itId,
    managerId: itLead,
    roles: [],
  });
  const itDeputy = await ensureUser({
    email: "phophong.it@omniflow.local",
    password,
    name: "Đặng Thu Trang",
    employeeCode: "NV0006",
    departmentId: itId,
    managerId: itLead,
    roles: [ROLES.APPROVER],
  });
  await ensureUser({
    email: "ketoan2@omniflow.local",
    password,
    name: "Bùi Văn Khánh",
    employeeCode: "NV0007",
    departmentId: accountingId,
    managerId: cfo,
    roles: ["accountant"],
  });
  await ensureUser({
    email: "nhanvien2.it@omniflow.local",
    password,
    name: "Hồ Minh Tú",
    employeeCode: "NV0008",
    departmentId: itId,
    managerId: itLead,
    roles: [],
  });
  await ensureUser({
    email: "nhanvien.moi@omniflow.local",
    password,
    name: "Lý Gia Bảo",
    employeeCode: "NV0009",
    departmentId: itId,
    managerId: null,
    roles: [],
  });
  const locked = await ensureUser({
    email: "nhanvien.khoa@omniflow.local",
    password,
    name: "Trịnh Văn Khoa",
    employeeCode: "NV0010",
    departmentId: itId,
    managerId: itLead,
    roles: [],
  });
  await db.update(user).set({ banned: true, banReason: "Đã nghỉ việc" }).where(eq(user.id, locked));
  const officeId = await ensureDepartment("PB_HC", "Hành chính - Quản trị");
  const officeManager = await ensureUser({
    email: "hanhchinh@omniflow.local",
    password,
    name: "Phan Thị Mai",
    employeeCode: "NV0031",
    departmentId: officeId,
    managerId: ceo,
    roles: ["office_manager"],
  });

  await db.update(departments).set({ headId: itLead }).where(eq(departments.id, itId));
  await db.update(departments).set({ headId: cfo }).where(eq(departments.id, accountingId));
  await db.update(departments).set({ headId: ceo }).where(eq(departments.id, boardId));
  await db.update(departments).set({ headId: officeManager }).where(eq(departments.id, officeId));

  const [delegation] = await db.select({ id: delegations.id }).from(delegations).where(eq(delegations.delegatorId, itLead));
  if (!delegation) {
    const now = Date.now();
    await db.insert(delegations).values({
      delegatorId: itLead,
      delegateId: itDeputy,
      startsAt: new Date(now - 60 * 60 * 1000),
      endsAt: new Date(now + 7 * 24 * 60 * 60 * 1000),
      reason: "Đi công tác",
    });
  }

  await ensureLimit({ role: "department_head", maxAmount: "20000000" });
  await ensureLimit({ role: "cfo", maxAmount: "200000000" });
  await ensureLimit({ role: "ceo", maxAmount: null });

  await ensureRequestType({
    code: "LEAVE",
    outputDocumentKind: "GIAY_NGHI_PHEP",
    name: "Nghỉ phép",
    description: "Gửi trước ít nhất 3 ngày làm việc, trừ trường hợp nghỉ ốm.",
    slaHours: 24,
    hasLineItems: false,
    requiresRequesterSignature: true,
    formSchema: [
      {
        key: "leaveKind",
        label: "Loại nghỉ",
        type: "select",
        required: true,
        options: LEAVE_KINDS.map((k) => k.value),
      },
      { key: "leaveDates", label: "Thời gian nghỉ", type: "dateRange", required: true },
      ...LEAVE_HALF_FIELDS,
      { key: "handover", label: "Người nhận bàn giao", type: "user", required: false },
    ],
    steps: [{ name: "Quản lý trực tiếp duyệt", assignees: [{ kind: "MANAGER" }], escalateAfterHours: 24 }],
  });
  await ensureRequestType({
    code: "OVERTIME",
    name: "Đề nghị làm thêm giờ",
    description:
      "Theo Điều 107 BLLĐ 2019 và NĐ 145/2020: ngày thường không quá 4 giờ, ngày nghỉ/lễ không quá 12 giờ, tối đa 40 giờ/tháng và 200 giờ/năm.",
    slaHours: 16,
    hasLineItems: false,
    formSchema: [
      { key: "overtimeDate", label: "Ngày làm thêm", type: "date", required: true },
      { key: "overtimeFrom", label: "Từ giờ", type: "time", required: true },
      { key: "overtimeTo", label: "Đến giờ", type: "time", required: true },
    ],
    steps: [
      { name: "Quản lý trực tiếp duyệt", assignees: [{ kind: "MANAGER" }] },
      { name: "Trưởng phòng duyệt", assignees: [{ kind: "DEPARTMENT_HEAD" }] },
    ],
  });
  await ensureRequestType({
    code: "EXPENSE",
    outputDocumentKind: "GIAY_DE_NGHI_THANH_TOAN",
    name: "Thanh toán công tác",
    description: "Đính kèm hóa đơn VAT và vé cho từng khoản chi.",
    slaHours: 48,
    hasLineItems: true,
    formSchema: [
      { key: "destination", label: "Nơi công tác", type: "text", required: true },
      { key: "tripDates", label: "Thời gian công tác", type: "dateRange", required: true },
    ],
    steps: [
      { name: "Quản lý trực tiếp duyệt", assignees: [{ kind: "MANAGER" }] },
      { name: "Kế toán kiểm tra chứng từ", mode: "ANY", assignees: [{ kind: "ROLE", role: "accountant" }] },
      { name: "Giám đốc tài chính duyệt", mode: "ANY", assignees: [{ kind: "ROLE", role: "cfo" }] },
    ],
  });
  await ensureRequestType({
    code: "ASSET_BUY",
    outputDocumentKind: "QUYET_DINH",
    name: "Mua sắm thiết bị IT",
    description: "Đính kèm ít nhất một báo giá. Trên 50 triệu cần Tổng giám đốc duyệt.",
    slaHours: 48,
    hasLineItems: true,
    allowOverBudget: true,
    formSchema: [
      { key: "neededBy", label: "Cần trước ngày", type: "date", required: true },
      { key: "supplier", label: "Nhà cung cấp đề xuất", type: "text", required: false },
    ],
    steps: [
      { name: "Trưởng phòng duyệt", assignees: [{ kind: "DEPARTMENT_HEAD" }], escalateAfterHours: 24 },
      { name: "Kế toán kiểm tra", mode: "ANY", assignees: [{ kind: "ROLE", role: "accountant" }] },
      { name: "Giám đốc tài chính duyệt", mode: "ANY", assignees: [{ kind: "ROLE", role: "cfo" }] },
      {
        name: "Tổng giám đốc duyệt",
        mode: "ANY",
        assignees: [{ kind: "ROLE", role: "ceo" }],
        condition: { field: "totalAmount", op: ">", value: "50000000" },
        requiresSignature: true,
        signerTitle: "Tổng giám đốc",
      },
    ],
  });
  await ensureRequestType({
    code: "PAYMENT",
    outputDocumentKind: "GIAY_DE_NGHI_THANH_TOAN",
    name: "Đề nghị thanh toán",
    description: "Đề nghị thanh toán cho nhà cung cấp kèm hóa đơn, hợp đồng.",
    slaHours: 48,
    hasLineItems: true,
    requiresRequesterSignature: true,
    formSchema: [
      { key: "payee", label: "Đơn vị thụ hưởng", type: "text", required: true },
    ],
    steps: [
      { name: "Trưởng phòng xác nhận", assignees: [{ kind: "DEPARTMENT_HEAD" }] },
      {
        name: "Kế toán kiểm tra chứng từ",
        mode: "ANY",
        assignees: [{ kind: "ROLE", role: "accountant" }],
        resumeFrom: "RETURNING_STEP",
        requiresSignature: true,
        signerTitle: "Kế toán",
      },
    ],
  });
  await ensureRequestType({
    code: "CONG_TAC",
    outputDocumentKind: "QUYET_DINH",
    name: "Đề nghị cử đi công tác",
    description: "Đề nghị trước chuyến đi. Duyệt xong hệ thống phát hành Quyết định cử đi công tác và cho phép lập đơn tạm ứng từ đề nghị này.",
    slaHours: 24,
    hasLineItems: false,
    formSchema: [
      { key: "destination", label: "Nơi công tác", type: "text", required: true },
      { key: "purpose", label: "Mục đích, nội dung công việc", type: "textarea", required: true },
      { key: "tripDates", label: "Thời gian công tác", type: "dateRange", required: true },
      { key: "companions", label: "Người đi cùng (họ tên, bộ phận)", type: "textarea", required: false },
      { key: "estimatedCost", label: "Kinh phí dự trù (đi lại, lưu trú, phụ cấp)", type: "money", required: false },
    ],
    steps: [
      { name: "Trưởng bộ phận đề xuất", assignees: [{ kind: "DEPARTMENT_HEAD" }], escalateAfterHours: 24 },
      { name: "Tổng giám đốc quyết định", mode: "ANY", assignees: [{ kind: "ROLE", role: "ceo" }] },
    ],
  });
  await ensureRequestType({
    code: "RECRUIT",
    outputDocumentKind: "QUYET_DINH",
    name: "Tờ trình tuyển dụng",
    description: "Hội đồng 3 người, cần ít nhất 2 phiếu đồng ý.",
    slaHours: 72,
    hasLineItems: false,
    formSchema: [
      { key: "position", label: "Vị trí", type: "text", required: true },
      { key: "headcount", label: "Số lượng", type: "number", required: true },
    ],
    steps: [
      { name: "Quản lý trực tiếp duyệt", assignees: [{ kind: "MANAGER" }] },
      {
        name: "Hội đồng tuyển dụng biểu quyết",
        mode: "QUORUM",
        quorum: 2,
        assignees: [
          { kind: "USER", userId: itLead },
          { kind: "ROLE", role: "cfo" },
          { kind: "ROLE", role: "ceo" },
        ],
      },
    ],
  });

  await ensureRequestType({
    code: "VEHICLE",
    name: "Đề nghị sử dụng xe",
    description: "Tạo tự động khi đặt xe ở mục Phòng họp & xe; xe chỉ được giữ lịch sau khi hành chính duyệt.",
    slaHours: 8,
    hasLineItems: false,
    formSchema: [
      { key: "vehicle", label: "Xe", type: "text", required: true },
      { key: "tripTime", label: "Thời gian sử dụng", type: "text", required: true },
      { key: "destination", label: "Nơi đến", type: "text", required: true },
      { key: "passengers", label: "Số người đi", type: "number", required: true },
    ],
    steps: [{ name: "Hành chính duyệt điều xe", mode: "ANY", assignees: [{ kind: "ROLE", role: "office_manager" }] }],
  });

  await seedFinance({ ensureUser, password, adminEmail: process.env.DEFEAT_SEED_ADMIN_EMAIL ?? "" });
  await seedDocuments({ password, demo: true });
  await seedSignatures();
  await seedLeave();
  await seedBookings();
  const { requestIds } = await seedAssets();
  await seedRecords({ requestIds });

  console.info(`Tài khoản demo dùng mật khẩu: ${password}`);
}

async function main() {
  const boardId = await ensureDepartment("PB_BGD", "Ban Giám đốc");
  await seedAdmin(boardId);
  await ensureFinanceGuards(db);
  await seedHolidays();
  if (process.argv.includes("--demo")) await seedDemo(boardId);
  else await seedDocuments({ password: "", demo: false });
  console.info("Seed xong");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
