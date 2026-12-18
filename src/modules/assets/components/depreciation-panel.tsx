"use client";

import { Alert, App, Button, Card, Input, Popconfirm, Space, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { postDepreciation, runDepreciation } from "../assets.action";
import { ASSET_CLASS_META, DEPRECIATION_STATUS_META } from "../assets.constant";
import type { DepreciationLineRow, DepreciationRunRow } from "../assets.query";

type Props = { period: string; runs: DepreciationRunRow[]; lines: DepreciationLineRow[]; canPost: boolean };

export function DepreciationPanel({ period, runs, lines, canPost }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const run = runs.find((r) => r.period === period);

  async function act(action: typeof runDepreciation | typeof postDepreciation, success: string) {
    setBusy(true);
    const [, error] = await action({ period });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(success);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <Card
        title="Bảng tính khấu hao TSCĐ và phân bổ CCDC"
        extra={
          <Space wrap>
            <Input
              type="month"
              aria-label="Kỳ khấu hao"
              value={period}
              style={{ width: 160 }}
              onChange={(e) => e.target.value && router.replace(`/workspace/assets?tab=depreciation&period=${e.target.value}`)}
            />
            {run?.status !== "POSTED" && (
              <Button loading={busy} onClick={() => act(runDepreciation, `Đã tính khấu hao kỳ ${period}`)}>
                {run ? "Tính lại" : "Tính khấu hao kỳ này"}
              </Button>
            )}
            {run?.status === "DRAFT" && canPost && (
              <Popconfirm title={`Khóa sổ kỳ ${period}? Sau khi khóa không tính lại được.`} okText="Khóa sổ" cancelText="Không" onConfirm={() => act(postDepreciation, `Đã khóa sổ kỳ ${period}`)}>
                <Button type="primary" loading={busy}>
                  Khóa sổ
                </Button>
              </Popconfirm>
            )}
            {run && (
              <a href={`/api/assets/depreciation?period=${period}`}>
                <Button>Tải CSV</Button>
              </a>
            )}
          </Space>
        }
      >
        {run ? (
          <Alert
            className="mb-4"
            showIcon
            type={run.status === "POSTED" ? "success" : "info"}
            title={
              <span>
                Kỳ {period}: <Tag color={DEPRECIATION_STATUS_META[run.status].color}>{DEPRECIATION_STATUS_META[run.status].label}</Tag>
                {run.assetCount} tài sản, tổng {formatVnd(run.totalAmount)}
                {run.postedAt && ` · khóa lúc ${formatDateTime(run.postedAt)} bởi ${run.postedByName}`}
              </span>
            }
          />
        ) : (
          <Alert className="mb-4" showIcon type="warning" title={`Chưa tính khấu hao kỳ ${period}`} />
        )}
        <Table
          rowKey="assetId"
          size="small"
          dataSource={lines}
          pagination={{ pageSize: 50, hideOnSinglePage: true }}
          scroll={{ x: 1100 }}
          columns={[
            { title: "Mã", dataIndex: "code", width: 130, render: (code: string, row) => <Link href={`/workspace/assets/${row.assetId}`}>{code}</Link> },
            { title: "Tên tài sản", dataIndex: "name" },
            {
              title: "Loại",
              dataIndex: "assetClass",
              width: 80,
              render: (c: DepreciationLineRow["assetClass"]) => <Tag color={ASSET_CLASS_META[c].color}>{ASSET_CLASS_META[c].short}</Tag>,
            },
            { title: "Ngày sử dụng", dataIndex: "purchaseDate", width: 110, render: (d: string) => formatDate(d) },
            { title: "Nguyên giá", dataIndex: "cost", width: 130, align: "right", render: (v: string) => formatVnd(v) },
            { title: "Kỳ này", dataIndex: "amount", width: 130, align: "right", render: (v: string) => formatVnd(v) },
            { title: "Lũy kế", dataIndex: "accumulated", width: 130, align: "right", render: (v: string) => formatVnd(v) },
            { title: "Còn lại", dataIndex: "remaining", width: 130, align: "right", render: (v: string) => formatVnd(v) },
          ]}
        />
      </Card>
      <Card title="Các kỳ đã tính" size="small">
        <Table
          rowKey="id"
          size="small"
          dataSource={runs}
          pagination={false}
          columns={[
            {
              title: "Kỳ",
              dataIndex: "period",
              width: 100,
              render: (p: string) => <Link href={`/workspace/assets?tab=depreciation&period=${p}`}>{p}</Link>,
            },
            {
              title: "Trạng thái",
              dataIndex: "status",
              width: 130,
              render: (s: DepreciationRunRow["status"]) => <Tag color={DEPRECIATION_STATUS_META[s].color}>{DEPRECIATION_STATUS_META[s].label}</Tag>,
            },
            { title: "Số tài sản", dataIndex: "assetCount", width: 100, align: "right" },
            { title: "Tổng", dataIndex: "totalAmount", align: "right", render: (v: string) => formatVnd(v) },
          ]}
        />
      </Card>
    </div>
  );
}
