"use client";

import { Card, Empty, Table, Tag } from "antd";
import Link from "next/link";

import { INCOMING_STATUS_META, OUTGOING_STATUS_META } from "@/modules/documents/documents.constant";
import { VOUCHER_STATUS_META } from "@/modules/finance/finance.constant";
import { RequestStatusTag } from "@/modules/requests/components/request-status-tag";
import { formatDate, formatDateTime, formatMoney } from "@/shared/libs/format.lib";

import type { GlobalSearchResult } from "../search.query";

const empty = { emptyText: <Empty description="Không có kết quả" image={Empty.PRESENTED_IMAGE_SIMPLE} /> };

export function SearchResults({ result }: { result: GlobalSearchResult }) {
  return (
    <div className="space-y-6" data-testid="search-results">
      <Card size="small" title={`Đơn đề xuất (${result.requests.length})`}>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          locale={empty}
          dataSource={result.requests}
          scroll={{ x: 700 }}
          columns={[
            { title: "Mã đơn", dataIndex: "code", width: 140, render: (code: string | null, r) => <Link href={r.href}>{code ?? "Nháp"}</Link> },
            { title: "Tiêu đề", dataIndex: "title", render: (title: string, r) => <Link href={r.href}>{title}</Link> },
            { title: "Loại đơn", dataIndex: "typeName", width: 180 },
            { title: "Trạng thái", dataIndex: "status", width: 120, render: (s) => <RequestStatusTag status={s} /> },
            { title: "Ngày gửi", dataIndex: "submittedAt", width: 140, render: (v: Date | null) => formatDateTime(v) },
          ]}
        />
      </Card>

      <Card size="small" title={`Văn bản đi (${result.outgoing.length})`}>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          locale={empty}
          dataSource={result.outgoing}
          scroll={{ x: 700 }}
          columns={[
            {
              title: "Số, ký hiệu",
              dataIndex: "symbol",
              width: 160,
              render: (symbol: string | null, r) => <Link href={`/workspace/documents/outgoing/${r.id}`}>{symbol ?? "Chưa cấp số"}</Link>,
            },
            { title: "Trích yếu", dataIndex: "subject", render: (s: string, r) => <Link href={`/workspace/documents/outgoing/${r.id}`}>{s}</Link> },
            {
              title: "Trạng thái",
              dataIndex: "status",
              width: 200,
              render: (s: keyof typeof OUTGOING_STATUS_META) => <Tag color={OUTGOING_STATUS_META[s].color}>{OUTGOING_STATUS_META[s].label}</Tag>,
            },
            { title: "Ban hành", dataIndex: "issuedAt", width: 120, render: (v: Date | null) => formatDate(v) },
          ]}
        />
      </Card>

      <Card size="small" title={`Văn bản đến (${result.incoming.length})`}>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          locale={empty}
          dataSource={result.incoming}
          scroll={{ x: 800 }}
          columns={[
            {
              title: "Số đến",
              dataIndex: "arrivalNumber",
              width: 100,
              render: (n: number, r) => <Link href={`/workspace/documents/incoming/${r.id}`}>{`${n}/${r.year}`}</Link>,
            },
            { title: "Số, ký hiệu gốc", dataIndex: "originalSymbol", width: 160 },
            {
              title: "Trích yếu",
              dataIndex: "subject",
              render: (s: string, r) => (
                <div>
                  <Link href={`/workspace/documents/incoming/${r.id}`}>{s}</Link>
                  <div className="text-xs text-black/45">{r.senderName}</div>
                </div>
              ),
            },
            {
              title: "Trạng thái",
              dataIndex: "status",
              width: 170,
              render: (s: keyof typeof INCOMING_STATUS_META) => <Tag color={INCOMING_STATUS_META[s].color}>{INCOMING_STATUS_META[s].label}</Tag>,
            },
          ]}
        />
      </Card>

      <Card size="small" title={`Phiếu chi (${result.vouchers.length})`}>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          locale={empty}
          dataSource={result.vouchers}
          scroll={{ x: 700 }}
          columns={[
            { title: "Số phiếu", dataIndex: "code", width: 150, render: (code: string, r) => <Link href={`/workspace/finance/vouchers/${r.id}`}>{code}</Link> },
            { title: "Người nhận", dataIndex: "payeeName" },
            { title: "Đơn", dataIndex: "requestCode", width: 140 },
            { title: "Số tiền", dataIndex: "amount", width: 140, align: "right" as const, render: (v: string) => formatMoney(v) },
            {
              title: "Trạng thái",
              dataIndex: "status",
              width: 170,
              render: (s: keyof typeof VOUCHER_STATUS_META) => <Tag color={VOUCHER_STATUS_META[s].color}>{VOUCHER_STATUS_META[s].label}</Tag>,
            },
          ]}
        />
      </Card>
    </div>
  );
}
