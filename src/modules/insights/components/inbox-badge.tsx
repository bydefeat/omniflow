"use client";

import { useQuery } from "@tanstack/react-query";
import { Badge } from "antd";
import { usePathname } from "next/navigation";

import { getMyInboxCounts } from "../insights.action";
import type { InboxCounts } from "../insights.inbox";

export function InboxBadge({ kind }: { kind: keyof InboxCounts }) {
  const pathname = usePathname();
  const { data } = useQuery({
    queryKey: ["inbox-counts", pathname],
    queryFn: async () => {
      const [counts] = await getMyInboxCounts();
      return counts;
    },
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    placeholderData: (previous) => previous,
  });

  return <Badge count={data?.[kind] ?? 0} size="small" data-testid={`inbox-badge-${kind}`} />;
}
