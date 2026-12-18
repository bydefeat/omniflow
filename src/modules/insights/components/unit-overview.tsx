"use client";

import { DownloadOutlined } from "@ant-design/icons";
import { Button, Card, Empty, Progress, Select, Statistic, Table, Tag } from "antd";
import Link from "next/link";

import { REQUEST_STATUS_META, type RequestStatus } from "@/modules/requests/requests.constant";
import { useListFilters } from "@/shared/hooks/list-filters.hook";
import { formatDateTime, formatMoney } from "@/shared/libs/format.lib";

import type { UnitOverview } from "../insights.query";

type Props = {
  data: UnitOverview;
  filters: { departmentId?: string; year: number };
  departments: { id: string; name: string }[];
  all: boolean;
  years: number[];
};

const STATUSES: RequestStatus[] = ["IN_REVIEW", "RETURNED", "APPROVED", "COMPLETED", "REJECTED", "CANCELLED"];

function percent(part: string, whole: string) {
  const plan = Number(whole);
  return plan > 0 ? Math.round((Number(part) / plan) * 1000) / 10 : 0;
}

export function UnitOverviewView({ data, filters, departments, all, years }: Props) {
  const { update, pending } = useListFilters(filters);
  const exportQuery = new URLSearchParams({ year: String(filters.year), ...(filters.departmentId ? { departmentId: filters.departmentId } : {}) });
  const total = STATUSES.reduce((sum, s) => sum + (data.counts[s] ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          className="w-32"
          value={filters.year}
          onChange={(year) => update({ year })}
          options={years.map((y) => ({ value: y, label: `Năm ${y}` }))}
          aria-label="Năm"
        />
        {(all || departments.length > 1) && (
          <Select
            allowClear
            className="w-full sm:w-64"
            placeholder={all ? "Toàn công ty" : "Tất cả đơn vị phụ trách"}
            value={filters.departmentId}
            onChange={(departmentId) => update({ departmentId })}
            options={departments.map((d) => ({ value: d.id, label: d.name }))}
            aria-label="Đơn vị"
          />
        )}
        <Button icon={<DownloadOutlined />} href={`/api/exports/unit-overview?${exportQuery}`} disabled={total === 0}>
          Xuất CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Card size="small" loading={pending}>
          <Statistic title="Tổng số đơn" value={total} />
        </Card>
        {STATUSES.map((status) => (
          <Card size="small" key={status} loading={pending}>
            <Statistic title={REQUEST_STATUS_META[status].label} value={data.counts[status] ?? 0} />
          </Card>
        ))}
      </div>

      <Card size="small" title={`Đang quá hạn xử lý (${data.overdue.length})`}>
        <Table
          rowKey="approvalId"
          size="small"
          dataSource={data.overdue}
          pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }}
          scroll={{ x: 800 }}
          locale={{ emptyText: <Empty description="Không có việc nào quá hạn" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          columns={[
            {
              title: "Mã đơn",
              dataIndex: "code",
              width: 140,
              render: (code: string, row) => <Link href={`/workspace/approvals/${row.requestId}`}>{code}</Link>,
            },
            { title: "Tiêu đề", dataIndex: "title" },
            { title: "Đơn vị", dataIndex: "departmentName", width: 150 },
            { title: "Bước", dataIndex: "stepName", width: 170 },
            { title: "Người đang giữ", dataIndex: "holderName", width: 170, render: (v: string | null) => v ?? "—" },
            {
              title: "Hạn",
              dataIndex: "dueAt",
              width: 170,
              render: (v: Date, row) => (
                <div>
                  <div>{formatDateTime(v)}</div>
                  <Tag color="error">trễ {row.overdueHours >= 24 ? `${Math.floor(row.overdueHours / 24)} ngày` : `${row.overdueHours} giờ`}</Tag>
                </div>
              ),
            },
          ]}
        />
      </Card>

      <Card size="small" title="Thời gian duyệt trung bình theo loại đơn">
        <Table
          rowKey="typeName"
          size="small"
          dataSource={data.byType}
          pagination={false}
          locale={{ emptyText: <Empty description="Chưa có đơn trong kỳ" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
          columns={[
            { title: "Loại đơn", dataIndex: "typeName" },
            { title: "Số đơn", dataIndex: "total", width: 90, align: "right" as const },
            { title: "Đang duyệt", dataIndex: "pending", width: 100, align: "right" as const },
            { title: "Đã có kết quả", dataIndex: "decided", width: 120, align: "right" as const },
            {
              title: "TB từ gửi đến kết quả",
              dataIndex: "avgHours",
              width: 170,
              align: "right" as const,
              render: (h: number | null) => (h == null ? "—" : h >= 24 ? `${(h / 24).toFixed(1)} ngày` : `${h} giờ`),
            },
          ]}
        />
      </Card>

      <Card size="small" title={`Chi tiêu so với ngân sách năm ${filters.year}`}>
        {data.budgets.length === 0 ? (
          <Empty description="Chưa lập ngân sách cho đơn vị trong năm này" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          <Table
            rowKey="departmentId"
            size="small"
            dataSource={data.budgets}
            pagination={false}
            scroll={{ x: 760 }}
            columns={[
              { title: "Đơn vị", dataIndex: "departmentName" },
              { title: "Kế hoạch", dataIndex: "plan", align: "right" as const, render: formatMoney },
              { title: "Đã chi", dataIndex: "consumed", align: "right" as const, render: formatMoney },
              { title: "Đang giữ chỗ", dataIndex: "reserved", align: "right" as const, render: formatMoney },
              { title: "Còn lại", dataIndex: "available", align: "right" as const, render: formatMoney },
              {
                title: "Tỷ lệ sử dụng",
                width: 180,
                render: (_: unknown, row) => {
                  const used = percent((BigInt(row.consumed) + BigInt(row.reserved)).toString(), row.plan);
                  return <Progress percent={used} size="small" status={used > 100 ? "exception" : used > 85 ? "active" : "normal"} />;
                },
              },
            ]}
          />
        )}
      </Card>
    </div>
  );
}
