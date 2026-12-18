import { and, eq } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { approvalSteps, requestTypes } from "@/modules/request-types/request-types.schema";
import type { FormField } from "@/modules/request-types/request-types.validation";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { ensureFinanceGuards } from "./finance.guards";
import { loadActor } from "./finance.ledger";
import { setBudgetPlan } from "./finance.operations";
import { budgets, expenseCategories, financeTypeSettings, spendingAuthorizations } from "./finance.schema";
import { vnYear } from "./finance.service";

type EnsureUser = (input: {
  email: string;
  password: string;
  name: string;
  employeeCode: string;
  departmentId: string;
  managerId?: string | null;
  roles: string[];
}) => Promise<string>;

const CATEGORIES = [
  { code: "CTP", name: "Công tác phí" },
  { code: "MSTB", name: "Mua sắm thiết bị" },
  { code: "VPP", name: "Văn phòng phẩm" },
  { code: "TK", name: "Tiếp khách" },
  { code: "DT", name: "Đào tạo" },
];

const PLANS: Record<string, Record<string, string>> = {
  PB_IT: { CTP: "100000000", MSTB: "300000000", VPP: "20000000", TK: "30000000", DT: "50000000" },
  PB_KT: { CTP: "60000000", MSTB: "80000000", VPP: "15000000", TK: "20000000", DT: "30000000" },
};

type StepSeed = { name: string; approverType: "MANAGER" | "ROLE"; approverRole?: string };

async function ensureType(input: {
  code: string;
  name: string;
  description: string;
  formSchema: FormField[];
  steps: StepSeed[];
}) {
  const [existing] = await db.select({ id: requestTypes.id }).from(requestTypes).where(eq(requestTypes.code, input.code));
  if (existing) return existing.id;
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(requestTypes)
      .values({
        code: input.code,
        name: input.name,
        description: input.description,
        slaHours: 48,
        hasLineItems: true,
        formSchema: input.formSchema,
      })
      .returning({ id: requestTypes.id });
    await tx.insert(approvalSteps).values(
      input.steps.map((step, index) => ({
        requestTypeId: created.id,
        stepOrder: index + 1,
        name: step.name,
        approverType: step.approverType,
        approverRole: step.approverRole ?? null,
      })),
    );
    console.info(`  + loại đơn ${input.code}`);
    return created.id;
  });
}

async function typeId(code: string) {
  const [row] = await db.select({ id: requestTypes.id }).from(requestTypes).where(eq(requestTypes.code, code));
  return row?.id ?? null;
}

export async function seedFinance(options: { ensureUser: EnsureUser; password: string; adminEmail: string }) {
  await ensureFinanceGuards(db);
  const [board] = await db.select({ id: departments.id }).from(departments).where(eq(departments.code, "PB_BGD"));
  const [accounting] = await db.select({ id: departments.id }).from(departments).where(eq(departments.code, "PB_KT"));
  const [cfo] = await db.select({ id: user.id }).from(user).where(eq(user.email, "cfo@omniflow.local"));
  const [ceo] = await db.select({ id: user.id }).from(user).where(eq(user.email, "ceo@omniflow.local"));
  const [admin] = await db.select({ id: user.id }).from(user).where(eq(user.email, options.adminEmail));
  if (!board || !accounting || !cfo || !ceo || !admin) throw new Error("Chạy seed demo gốc trước seed tài chính");

  await options.ensureUser({
    email: "ketoantruong@omniflow.local",
    password: options.password,
    name: "Đỗ Minh Châu",
    employeeCode: "NV0020",
    departmentId: accounting.id,
    managerId: cfo.id,
    roles: ["approver", "chief_accountant"],
  });
  await options.ensureUser({
    email: "thuquy@omniflow.local",
    password: options.password,
    name: "Phan Thị Hồng",
    employeeCode: "NV0021",
    departmentId: accounting.id,
    managerId: cfo.id,
    roles: ["cashier"],
  });

  for (const category of CATEGORIES) {
    await db.insert(expenseCategories).values(category).onConflictDoNothing();
  }
  const categoryIds = Object.fromEntries(
    (await db.select({ id: expenseCategories.id, code: expenseCategories.code }).from(expenseCategories)).map((c) => [c.code, c.id]),
  );

  const steps: StepSeed[] = [
    { name: "Quản lý trực tiếp duyệt", approverType: "MANAGER" },
    { name: "Kế toán kiểm tra chứng từ", approverType: "ROLE", approverRole: "accountant" },
    { name: "Giám đốc tài chính duyệt", approverType: "ROLE", approverRole: "cfo" },
  ];
  await ensureType({
    code: "ADVANCE",
    name: "Tạm ứng",
    description: "Ghi mục đích và hạn hoàn ứng. Phải quyết toán xong khoản tạm ứng cũ mới được tạm ứng tiếp.",
    formSchema: [{ key: "purpose", label: "Mục đích tạm ứng", type: "text", required: true }],
    steps,
  });
  await ensureType({
    code: "SETTLEMENT",
    name: "Thanh toán hoàn ứng",
    description: "Chọn khoản tạm ứng, kê chi phí thực tế và nhập đủ hóa đơn. Chênh lệch được chi bù hoặc nộp lại.",
    formSchema: [],
    steps,
  });
  await ensureType({
    code: "PAYMENT",
    name: "Đề nghị thanh toán",
    description: "Kê từng khoản chi kèm thuế suất và nhập hóa đơn GTGT; tổng hóa đơn phải khớp tổng đề nghị.",
    formSchema: [],
    steps,
  });

  const settings: [string, typeof financeTypeSettings.$inferInsert extends infer T ? Omit<T, "requestTypeId"> : never][] = [
    ["ADVANCE", { kind: "ADVANCE", expenseCategoryId: categoryIds.CTP, overBudgetPolicy: "BLOCK", requireInvoices: false, minAttachments: 0 }],
    ["SETTLEMENT", { kind: "SETTLEMENT", expenseCategoryId: categoryIds.CTP, overBudgetPolicy: "BLOCK", requireInvoices: true, minAttachments: 0 }],
    ["PAYMENT", { kind: "PAYMENT", expenseCategoryId: categoryIds.CTP, overBudgetPolicy: "BLOCK", requireInvoices: true, minAttachments: 0 }],
    ["EXPENSE", { kind: "PAYMENT", expenseCategoryId: categoryIds.CTP, overBudgetPolicy: "BLOCK", requireInvoices: true, minAttachments: 0 }],
    ["ASSET_BUY", { kind: "PURCHASE", expenseCategoryId: categoryIds.MSTB, overBudgetPolicy: "REQUIRE_CEO", requireInvoices: false, minAttachments: 1 }],
  ];
  for (const [code, values] of settings) {
    const id = await typeId(code);
    if (id) await db.insert(financeTypeSettings).values({ requestTypeId: id, ...values }).onConflictDoNothing();
  }

  const year = vnYear();
  for (const [deptCode, plans] of Object.entries(PLANS)) {
    const [dept] = await db.select({ id: departments.id }).from(departments).where(eq(departments.code, deptCode));
    if (!dept) continue;
    for (const [categoryCode, amount] of Object.entries(plans)) {
      const [existing] = await db
        .select({ id: budgets.id })
        .from(budgets)
        .where(and(eq(budgets.departmentId, dept.id), eq(budgets.year, year), eq(budgets.categoryId, categoryIds[categoryCode])));
      if (existing) continue;
      await db.transaction(async (tx) => {
        await setBudgetPlan(tx, await loadActor(tx, admin.id), {
          departmentId: dept.id,
          year,
          categoryId: categoryIds[categoryCode],
          planAmount: amount,
          note: `Dự toán năm ${year} theo kế hoạch tài chính được duyệt`,
        });
      });
    }
  }

  const [authorization] = await db
    .select({ id: spendingAuthorizations.id })
    .from(spendingAuthorizations)
    .where(and(eq(spendingAuthorizations.granteeId, cfo.id), eq(spendingAuthorizations.scope, "DIRECTOR")));
  if (!authorization) {
    await db.insert(spendingAuthorizations).values({
      scope: "DIRECTOR",
      grantorId: ceo.id,
      granteeId: cfo.id,
      maxAmount: "200000000",
      validFrom: `${year}-01-01`,
      validTo: `${year}-12-31`,
      documentNo: `01/${year}/UQ-OMF`,
      documentDate: `${year}-01-01`,
      createdById: admin.id,
    });
  }
  console.info("  + dữ liệu tài chính (khoản mục, ngân sách, loại đơn tạm ứng/hoàn ứng/thanh toán, ủy quyền ký chi)");
}
