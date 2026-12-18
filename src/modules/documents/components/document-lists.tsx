"use client";

import { Card, Input, Segmented, Select, Statistic, Table, Tag } from "antd";
import Link from "next/link";

import { useListFilters } from "@/shared/hooks/list-filters.hook";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { PAGE_SIZE } from "@/shared/libs/list-params.lib";

import {
  DOCUMENT_KIND_META,
  INCOMING_STATUS_META,
  type IncomingStatus,
  OUTGOING_STATUS_META,
  type OutgoingStatus,
  SITUATION_META,
  URGENCY_META,
} from "../documents.constant";
import type { IncomingFilters, IncomingReport, IncomingRow, OutgoingFilters, OutgoingRow } from "../documents.query";

export function OutgoingList({ rows, total, filters, clerk }: { rows: OutgoingRow[]; total: number; filters: OutgoingFilters; clerk: boolean }) {
  const { update, pending } = useListFilters(filters);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Segmented
          value={filters.scope}
          onChange={(scope) => update({ scope: scope as OutgoingFilters["scope"] })}
          options={[
            { value: "todo", label: "Cần tôi xử lý" },
            { value: "mine", label: "Tôi soạn" },
            { value: "all", label: clerk ? "Tất cả" : "Liên quan đến tôi" },
          ]}
        />
        <Input.Search allowClear placeholder="Tìm trích yếu, số ký hiệu, mã tra cứu" className="!w-full sm:!w-80" defaultValue={filters.q} onSearch={(q) => update({ q })} />
        <Select
          allowClear
          placeholder="Trạng thái"
          className="w-full sm:w-60"
          value={filters.status}
          onChange={(status) => update({ status })}
          options={(Object.keys(OUTGOING_STATUS_META) as OutgoingStatus[]).map((s) => ({ value: s, label: OUTGOING_STATUS_META[s].label }))}
        />
      </div>
      <Table
        rowKey="id"
        size="small"
        dataSource={rows}
        loading={pending}
        scroll={{ x: 900 }}
        pagination={{ current: filters.page, pageSize: PAGE_SIZE, total, hideOnSinglePage: true, showSizeChanger: false, onChange: (page) => update({ page }) }}
        columns={[
          { title: "Số, ký hiệu", dataIndex: "symbol", width: 130, render: (s: string | null, row) => <Link href={`/workspace/documents/outgoing/${row.id}`}>{s ?? "Chưa cấp số"}</Link> },
          { title: "Loại", dataIndex: "kind", width: 150, render: (k: OutgoingRow["kind"]) => DOCUMENT_KIND_META[k].label },
          {
            title: "Trích yếu",
            dataIndex: "subject",
            render: (s: string, row) => (
              <Link href={`/workspace/documents/outgoing/${row.id}`} className="font-medium">
                {s} {URGENCY_META[row.urgency].stamp && <Tag color={URGENCY_META[row.urgency].color}>{URGENCY_META[row.urgency].label}</Tag>}
              </Link>
            ),
          },
          { title: "Người soạn", dataIndex: "drafterName", width: 150 },
          { title: "Người ký", dataIndex: "signerName", width: 150 },
          { title: "Trạng thái", dataIndex: "status", width: 200, render: (s: OutgoingStatus) => <Tag color={OUTGOING_STATUS_META[s].color}>{OUTGOING_STATUS_META[s].label}</Tag> },
          { title: "Cập nhật", dataIndex: "updatedAt", width: 140, render: (d: Date) => formatDateTime(d) },
        ]}
      />
    </>
  );
}

export function IncomingReportCards({ report, year }: { report: IncomingReport; year: number }) {
  const items = [
    { key: "total", label: `Văn bản đến năm ${year}`, value: report.total },
    { key: "IN_PROGRESS", label: SITUATION_META.IN_PROGRESS.label, value: report.IN_PROGRESS + report.NO_DEADLINE },
    { key: "OVERDUE", label: SITUATION_META.OVERDUE.label, value: report.OVERDUE },
    { key: "ON_TIME", label: SITUATION_META.ON_TIME.label, value: report.ON_TIME },
    { key: "LATE", label: SITUATION_META.LATE.label, value: report.LATE },
  ];
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
      {items.map((item) => (
        <Card key={item.key} size="small">
          <Statistic title={item.label} value={item.value} valueStyle={item.key === "OVERDUE" && item.value > 0 ? { color: "#cf1322" } : undefined} />
        </Card>
      ))}
    </div>
  );
}

export function IncomingList({ rows, total, filters, clerk }: { rows: IncomingRow[]; total: number; filters: IncomingFilters; clerk: boolean }) {
  const { update, pending } = useListFilters(filters);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Segmented
          value={filters.scope}
          onChange={(scope) => update({ scope: scope as IncomingFilters["scope"] })}
          options={[
            { value: "todo", label: "Cần tôi xử lý" },
            { value: "related", label: "Được giao, để biết" },
            { value: "all", label: clerk ? "Tất cả" : "Đã từng tham gia" },
          ]}
        />
        <Input.Search allowClear placeholder="Tìm trích yếu, số ký hiệu, nơi gửi" className="!w-full sm:!w-80" defaultValue={filters.q} onSearch={(q) => update({ q })} />
        <Select
          allowClear
          placeholder="Trạng thái"
          className="w-full sm:w-56"
          value={filters.status}
          onChange={(status) => update({ status })}
          options={(Object.keys(INCOMING_STATUS_META) as IncomingStatus[]).map((s) => ({ value: s, label: INCOMING_STATUS_META[s].label }))}
        />
      </div>
      <Table
        rowKey="id"
        size="small"
        dataSource={rows}
        loading={pending}
        scroll={{ x: 1000 }}
        pagination={{ current: filters.page, pageSize: PAGE_SIZE, total, hideOnSinglePage: true, showSizeChanger: false, onChange: (page) => update({ page }) }}
        columns={[
          { title: "Số đến", dataIndex: "arrivalNumber", width: 80, render: (n: number, row) => <Link href={`/workspace/documents/incoming/${row.id}`}>{`${String(n).padStart(2, "0")}/${row.year}`}</Link> },
          { title: "Ngày đến", dataIndex: "receivedAt", width: 100, render: (d: Date) => formatDate(d) },
          { title: "Nơi gửi", dataIndex: "senderName", width: 180 },
          { title: "Số, ký hiệu", dataIndex: "originalSymbol", width: 140 },
          {
            title: "Trích yếu",
            dataIndex: "subject",
            render: (s: string, row) => (
              <Link href={`/workspace/documents/incoming/${row.id}`} className="font-medium">
                {s} {URGENCY_META[row.urgency].stamp && <Tag color={URGENCY_META[row.urgency].color}>{URGENCY_META[row.urgency].label}</Tag>}
              </Link>
            ),
          },
          { title: "Trạng thái", dataIndex: "status", width: 170, render: (s: IncomingStatus) => <Tag color={INCOMING_STATUS_META[s].color}>{INCOMING_STATUS_META[s].label}</Tag> },
          {
            title: "Hạn xử lý",
            width: 170,
            render: (_: unknown, row: IncomingRow) => (
              <div>
                <div>{row.deadline ? formatDate(row.deadline) : "—"}</div>
                <Tag color={SITUATION_META[row.situation].color}>{SITUATION_META[row.situation].label}</Tag>
              </div>
            ),
          },
        ]}
      />
    </>
  );
}
