"use client";

import { Card, Empty, List, Segmented, Tag } from "antd";
import Link from "next/link";
import { useState } from "react";

import { formatDateTime } from "@/shared/libs/format.lib";

import type { Inbox, InboxCategory } from "../insights.inbox";

const CATEGORY_META: Record<InboxCategory, { label: string; color: string; more: string }> = {
  approvals: { label: "Duyệt đơn", color: "processing", more: "/workspace/approvals" },
  consultations: { label: "Xin ý kiến", color: "purple", more: "/workspace/approvals" },
  outgoing: { label: "Văn bản đi", color: "gold", more: "/workspace/documents/outgoing" },
  incoming: { label: "Văn bản đến", color: "cyan", more: "/workspace/documents/incoming" },
  signing: { label: "Trình ký", color: "geekblue", more: "/workspace/signing" },
  vouchers: { label: "Phiếu chi", color: "green", more: "/workspace/finance/vouchers" },
  advances: { label: "Tạm ứng", color: "volcano", more: "/workspace/finance/advances" },
};

export function InboxCard({ inbox }: { inbox: Inbox }) {
  const [filter, setFilter] = useState<InboxCategory | "all">("all");
  const total = Object.values(inbox.totals).reduce((a, b) => a + b, 0);
  const categories = (Object.keys(CATEGORY_META) as InboxCategory[]).filter((c) => inbox.totals[c] > 0);
  const items = inbox.items.filter((i) => filter === "all" || i.category === filter);
  const truncated = filter !== "all" && inbox.totals[filter] > items.length ? filter : null;

  return (
    <Card title={`Việc cần làm (${total})`} data-testid="inbox">
      {total === 0 ? (
        <Empty description="Không có việc nào đang chờ bạn" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <>
          <Segmented
            className="mb-3 max-w-full overflow-x-auto"
            value={filter}
            onChange={(v) => setFilter(v as InboxCategory | "all")}
            options={[
              { value: "all", label: `Tất cả (${total})` },
              ...categories.map((c) => ({ value: c, label: `${CATEGORY_META[c].label} (${inbox.totals[c]})` })),
            ]}
          />
          <List
            size="small"
            dataSource={items}
            renderItem={(item) => (
              <List.Item key={item.key}>
                <div className="flex w-full flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Tag color={CATEGORY_META[item.category].color}>{CATEGORY_META[item.category].label}</Tag>
                    <Link href={item.href} className="font-medium">
                      {item.title}
                    </Link>
                    <div className="text-xs text-black/45">{item.detail}</div>
                  </div>
                  <div className="shrink-0 text-xs">
                    {item.overdue && <Tag color="error">Quá hạn</Tag>}
                    {item.at && <span className="text-black/45">{formatDateTime(item.at)}</span>}
                  </div>
                </div>
              </List.Item>
            )}
          />
          {truncated && (
            <Link href={CATEGORY_META[truncated].more} className="mt-2 inline-block text-sm">
              Xem tất cả {inbox.totals[truncated]} việc
            </Link>
          )}
        </>
      )}
    </Card>
  );
}
