import type { Metadata } from "next";

import { listDocumentPeople } from "@/modules/documents/documents.query";
import { vietnamYear } from "@/modules/documents/documents.service";
import { CaseFileList } from "@/modules/records/components/case-file-list";
import { isRecordsDirector, listCaseFileYears, listCaseFiles, overdueArchiveCount, recordsAccess } from "@/modules/records/records.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Hồ sơ lưu trữ" };

export default async function RecordsPage({ searchParams }: PageProps<"/workspace/records">) {
  const { user } = await requireSession();
  const requested = Number((await searchParams).year);
  const year = Number.isInteger(requested) && requested >= 2000 && requested <= 2100 ? requested : vietnamYear();
  const access = await recordsAccess(user);
  const [rows, years, overdue, directory] = await Promise.all([
    listCaseFiles(user, access, year),
    listCaseFileYears(),
    overdueArchiveCount(access),
    access.canCreate ? listDocumentPeople() : null,
  ]);
  const departments = directory ? directory.departments.filter((d) => access.clerk || access.headed.includes(d.id)) : [];
  return (
    <CaseFileList
      year={year}
      years={years}
      rows={rows}
      canCreate={access.canCreate}
      clerk={access.clerk}
      canDestroy={access.clerk || isRecordsDirector(user.role)}
      overdue={overdue}
      departments={departments}
      people={directory?.people ?? []}
    />
  );
}
