import { eq } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { auth } from "@/shared/libs/auth.lib";
import { db } from "@/shared/libs/db.lib";

import { CLERK_ROLE } from "./documents.constant";
import { documentRegisters, organizationSettings } from "./documents.schema";
import { vietnamYear } from "./documents.service";

export async function seedDocuments(options: { password: string; demo: boolean }) {
  const [ceo] = await db.select({ id: user.id }).from(user).where(eq(user.email, "ceo@omniflow.local"));
  await db
    .insert(organizationSettings)
    .values({
      id: "default",
      name: "Công ty Cổ phần OmniFlow",
      abbreviation: "OMF",
      place: "Hà Nội",
      address: "Số 1 Đại Cồ Việt, phường Bạch Mai, Hà Nội",
      phone: "024 3868 0000",
      email: "vanthu@omniflow.local",
      website: "omniflow.defeat.vn",
      legalRepresentativeId: ceo?.id ?? null,
      legalRepresentativeTitle: ceo ? "Tổng giám đốc" : null,
    })
    .onConflictDoNothing();

  const year = vietnamYear();
  await db
    .insert(documentRegisters)
    .values([
      { year, direction: "OUT", code: "VBDI", name: "Sổ văn bản đi" },
      { year, direction: "IN", code: "VBDEN", name: "Sổ văn bản đến" },
    ])
    .onConflictDoNothing();

  if (!options.demo) return;
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, "vanthu@omniflow.local"));
  if (existing) return;
  const [board] = await db.select({ id: departments.id }).from(departments).where(eq(departments.code, "PB_BGD"));
  if (!board) return;
  await auth.api.createUser({
    body: {
      email: "vanthu@omniflow.local",
      password: options.password,
      name: "Nguyễn Thị Vân",
      data: {
        role: [ROLES.EMPLOYEE, CLERK_ROLE],
        employeeCode: "NV0030",
        departmentId: board.id,
        managerId: ceo?.id ?? null,
      },
    },
  });
  console.info("  + vanthu@omniflow.local (Văn thư)");
}
