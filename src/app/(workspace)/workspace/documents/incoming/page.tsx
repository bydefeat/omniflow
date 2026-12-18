import type { Metadata } from "next";
import { Button } from "antd";
import Link from "next/link";

import { IncomingList, IncomingReportCards } from "@/modules/documents/components/document-lists";
import { readIncomingFilters } from "@/modules/documents/documents.constant";
import { getIncomingReport, isClerk, searchIncoming } from "@/modules/documents/documents.query";
import { vietnamYear } from "@/modules/documents/documents.service";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Văn bản đến" };

export default async function IncomingPage({ searchParams }: PageProps<"/workspace/documents/incoming">) {
  const filters = readIncomingFilters(await searchParams);
  const { user } = await requireSession();
  const clerk = isClerk(user.role);
  const year = vietnamYear();
  const [{ rows, total }, report] = await Promise.all([searchIncoming(user, filters), getIncomingReport(year)]);
  return (
    <>
      <PageHeader
        title="Văn bản đến"
        subtitle={`${total} văn bản`}
        extra={
          clerk && (
            <>
              <Link href="/workspace/documents/registers">
                <Button>Sổ văn bản</Button>
              </Link>
              <Link href="/workspace/documents/incoming/new">
                <Button type="primary">Vào sổ văn bản đến</Button>
              </Link>
            </>
          )
        }
      />
      <IncomingReportCards report={report} year={year} />
      <IncomingList rows={rows} total={total} filters={filters} clerk={clerk} />
    </>
  );
}
