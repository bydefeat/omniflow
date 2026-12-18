import type { Metadata } from "next";
import { DepartmentsManager } from "@/modules/departments/components/departments-manager";
import { listDepartments } from "@/modules/departments/departments.query";
import { listUserOptions } from "@/modules/users/users.query";
import { ROLES } from "@/shared/constants/role.constant";
import { requireRole } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Phòng ban" };

export default async function DepartmentsPage() {
  await requireRole(ROLES.ADMIN);
  const [departments, users] = await Promise.all([listDepartments(), listUserOptions()]);
  return <DepartmentsManager departments={departments} users={users} />;
}
