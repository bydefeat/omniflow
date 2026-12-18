import { and, eq } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { documentRegisters, incomingDocuments } from "@/modules/documents/documents.schema";
import { takeNextNumber, vietnamToday, vietnamYear } from "@/modules/documents/documents.service";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { caseFileItems, caseFiles } from "./records.schema";

export async function seedRecords(input: { requestIds: string[] }) {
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
