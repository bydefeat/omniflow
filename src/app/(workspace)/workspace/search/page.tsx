import type { Metadata } from "next";

import { SearchResults } from "@/modules/search/components/search-results";
import { globalSearch } from "@/modules/search/search.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { readParam } from "@/shared/libs/list-params.lib";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tìm kiếm" };

export default async function SearchPage({ searchParams }: PageProps<"/workspace/search">) {
  const { user } = await requireSession();
  const q = readParam(await searchParams, "q");
  const result = q && q.length >= 2 ? await globalSearch(user, q) : null;
  const total = result ? result.requests.length + result.outgoing.length + result.incoming.length + result.vouchers.length : 0;

  return (
    <>
      <PageHeader
        title="Tìm kiếm"
        subtitle={!q ? "Nhập từ khóa ở ô tìm kiếm phía trên" : q.length < 2 ? "Nhập ít nhất 2 ký tự" : `${total} kết quả cho “${q}”`}
      />
      {result && <SearchResults result={result} />}
    </>
  );
}
