import { and, eq } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { documentRegisters, incomingDocuments } from "@/modules/documents/documents.schema";
import { takeNextNumber, vietnamToday, vietnamYear } from "@/modules/documents/documents.service";
import { seedSignatures } from "@/modules/signatures/signatures.seed";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { caseFileItems, caseFiles } from "./records.schema";

async function seedExpiredArchive() {
  const [existing] = await db.select({ id: caseFiles.id }).from(caseFiles).where(and(eq(caseFiles.year, 2014), eq(caseFiles.code, "03.HC")));
  if (existing) return;
  const [clerk] = await db.select({ id: user.id }).from(user).where(eq(user.email, "vanthu@omniflow.local"));
  const [office] = await db.select({ id: user.id, departmentId: user.departmentId }).from(user).where(eq(user.email, "hanhchinh@omniflow.local"));
  if (!clerk || !office) return;
  const archived = (year: number, code: string, title: string, retention: string) => ({
    code,
    title,
    year,
    retention,
    ownerDepartmentId: office.departmentId,
    keeperId: office.id,
    createdById: clerk.id,
    status: "ARCHIVED" as const,
    closedAt: new Date(`${year}-12-20T03:00:00Z`),
    closedById: office.id,
    archivedAt: new Date(`${year + 1}-06-01T03:00:00Z`),
    archivedById: clerk.id,
  });
  await db.insert(caseFiles).values([
    archived(2014, "03.HC", "Hồ sơ hợp đồng dịch vụ vệ sinh văn phòng năm 2014", "10 năm"),
    archived(2014, "04.HC", "Hồ sơ mua sắm văn phòng phẩm năm 2014", "5 năm"),
    archived(2014, "01.HC", "Hồ sơ Điều lệ và đăng ký doanh nghiệp năm 2014", "Vĩnh viễn"),
    archived(2019, "05.HC", "Hồ sơ đặt vé, phòng nghỉ công tác năm 2019", "5 năm"),
  ]);
  console.info("  + hồ sơ lưu trữ cũ để xét hủy");
}

export async function seedRecords(input: { requestIds: string[] }) {
  await seedSignatures(["vanthu@omniflow.local", "hanhchinh@omniflow.local"]);
  await seedCaseFiles(input);
  await seedExpiredArchive();
}

async function seedCaseFiles(input: { requestIds: string[] }) {
  const [existing] = await db.select({ id: caseFiles.id }).from(caseFiles).limit(1);
  if (existing) return;
  const year = vietnamYear();
  const [clerk] = await db.select({ id: user.id }).from(user).where(eq(user.email, "vanthu@omniflow.local"));
  const [itLead] = await db.select({ id: user.id }).from(user).where(eq(user.email, "truongphong.it@omniflow.local"));
  const [office] = await db.select({ id: user.id, departmentId: user.departmentId }).from(user).where(eq(user.email, "hanhchinh@omniflow.local"));
  const [it] = await db.select({ id: departments.id }).from(departments).where(eq(departments.code, "PB_IT"));
  const [register] = await db
    .select({ id: documentRegisters.id })
    .from(documentRegisters)
    .where(and(eq(documentRegisters.year, year), eq(documentRegisters.direction, "IN")));
  if (!clerk || !itLead || !office || !it || !register) return;
  await db.transaction(async (tx) => {
    const { number } = await takeNextNumber(tx, register.id);
    const [incoming] = await tx
      .insert(incomingDocuments)
      .values({
        registerId: register.id,
        arrivalNumber: number,
        senderName: "Công ty TNHH Thiết bị Tin học Hà Nội",
        originalSymbol: "125/BG-THHN",
        originalDate: vietnamToday(),
        kindName: "Báo giá",
        subject: "Báo giá máy tính xách tay và màn hình cho phòng Công nghệ thông tin",
        receivedById: clerk.id,
      })
      .returning({ id: incomingDocuments.id });
    const [file] = await tx
      .insert(caseFiles)
      .values({
        code: "05.IT",
        title: `Hồ sơ mua sắm, trang bị thiết bị công nghệ thông tin năm ${year}`,
        year,
        retention: "10 năm",
        ownerDepartmentId: it.id,
        keeperId: itLead.id,
        createdById: clerk.id,
        note: "Gồm báo giá, đơn đề nghị mua sắm và biên bản bàn giao",
      })
      .returning({ id: caseFiles.id });
    await tx.insert(caseFileItems).values([
      { caseFileId: file.id, incomingId: incoming.id, pages: 2, addedById: itLead.id },
      ...input.requestIds.map((requestId) => ({ caseFileId: file.id, requestId, pages: 3, addedById: itLead.id })),
    ]);
    await tx.insert(caseFiles).values({
      code: "01.HC",
      title: `Hồ sơ hội nghị người lao động năm ${year}`,
      year,
      retention: "Vĩnh viễn",
      ownerDepartmentId: office.departmentId,
      keeperId: office.id,
      createdById: clerk.id,
    });
  });
  console.info("  + danh mục hồ sơ mẫu");
}
