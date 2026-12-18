"use client";

import { PlusOutlined } from "@ant-design/icons";
import { Button, Card, Segmented, Table, Tag } from "antd";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDateTime } from "@/shared/libs/format.lib";

import { ENVELOPE_STATUS_META } from "../signing.constant";
import type { EnvelopeListRow } from "../signing.query";

export function EnvelopeList({ rows }: { rows: EnvelopeListRow[] }) {
  const waiting = rows.filter((r) => r.waitingForMe).length;
  const [view, setView] = useState<"waiting" | "all">(waiting ? "waiting" : "all");
  const data = view === "waiting" ? rows.filter((r) => r.waitingForMe) : rows;
  return (
    <>
      <PageHeader
        title="Trình ký tài liệu"
        extra={
          <Link href="/workspace/signing/new">
            <Button type="primary" icon={<PlusOutlined />}>
              Trình ký mới
            </Button>
          </Link>
        }
      />
      <Card>
        <Segmented
          className="!mb-4"
          value={view}
          onChange={(v) => setView(v as "waiting" | "all")}
          options={[
            { value: "waiting", label: `Chờ tôi ký (${waiting})` },
            { value: "all", label: "Tất cả" },
          ]}
        />
        <Table
          rowKey="id"
          dataSource={data}
          scroll={{ x: 700 }}
          locale={{ emptyText: "Không có hồ sơ" }}
          columns={[
            { title: "Tiêu đề", render: (_, r) => <Link href={`/workspace/signing/${r.id}`}>{r.title}</Link> },
            { title: "Người trình", dataIndex: "createdByName" },
            { title: "Ngày trình", dataIndex: "createdAt", render: (d) => formatDateTime(d) },
            {
              title: "Trạng thái",
              render: (_, r) => (
                <>
                  <Tag color={ENVELOPE_STATUS_META[r.status].color}>{ENVELOPE_STATUS_META[r.status].label}</Tag>
                  {r.waitingForMe && <Tag color="orange">Đến lượt bạn</Tag>}
                </>
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
