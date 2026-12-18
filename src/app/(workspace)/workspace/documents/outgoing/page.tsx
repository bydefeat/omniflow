import type { Metadata } from "next";
import { Button } from "antd";
import Link from "next/link";

import { OutgoingList } from "@/modules/documents/components/document-lists";
import { readOutgoingFilters } from "@/modules/documents/documents.constant";
import { isClerk, searchOutgoing } from "@/modules/documents/documents.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Văn bản đi" };

export default async function OutgoingPage({ searchParams }: PageProps<"/workspace/documents/outgoing">) {
  const filters = readOutgoingFilters(await searchParams);
  const { user } = await requireSession();
  const clerk = isClerk(user.role);
  const { rows, total } = await searchOutgoing(user, filters);
  return (
    <>
      <PageHeader
        title="Văn bản đi"
        subtitle={`${total} văn bản`}
        extra={
          <>
            {clerk && (
              <Link href="/workspace/documents/registers">
                <Button>Sổ văn bản</Button>
              </Link>
            )}
            <Link href="/workspace/documents/outgoing/new">
              <Button type="primary">Soạn văn bản</Button>
            </Link>
          </>
        }
      />
      <OutgoingList rows={rows} total={total} filters={filters} clerk={clerk} />
    </>
  );
}
