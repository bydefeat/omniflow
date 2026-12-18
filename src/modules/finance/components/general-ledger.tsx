"use client";

import { Button, Card, Input, Space, Statistic, Table } from "antd";
import Link from "next/link";

import { formatDate } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { POSTING_SIDE_LABELS } from "../finance.constant";
import type { GeneralLedger } from "../finance.query";

export function GeneralLedgerView({ period, account, data }: { period: string; account: string; data: GeneralLedger }) {
  const query = new URLSearchParams({ period, ...(account ? { account } : {}) }).toString();
  return (
    <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
      <Card>
        <form method="get">
          <Space wrap>
            <Input type="month" name="period" defaultValue={period} aria-label="Kỳ (tháng)" required />
            <Input name="account" defaultValue={account} placeholder="Tài khoản, ví dụ 111 hoặc 6422" aria-label="Tài khoản" pattern="\d{3,5}" style={{ width: 260 }} />
            <Button type="primary" htmlType="submit">
              Xem sổ
            </Button>
            <Button href={`/api/finance/ledger?${query}`}>Xuất CSV</Button>
          </Space>
        </form>
      </Card>
      <Card>
        <Space wrap size="large">
          <Statistic title="Số dư đầu kỳ (Nợ − Có)" value={formatVnd(data.opening)} />
          <Statistic title="Phát sinh Nợ" value={formatVnd(data.debit)} />
          <Statistic title="Phát sinh Có" value={formatVnd(data.credit)} />
          <Statistic title="Số dư cuối kỳ (Nợ − Có)" value={formatVnd(data.closing)} />
        </Space>
      </Card>
      <Table
        rowKey="key"
        dataSource={data.lines}
        pagination={{ pageSize: 50 }}
        scroll={{ x: 900 }}
        columns={[
          { title: "Ngày", width: 120, render: (_, r) => formatDate(r.date) },
          { title: "Chứng từ", width: 150, render: (_, r) => <Link href={`/workspace/finance/vouchers/${r.voucherId}`}>{r.code}</Link> },
          { title: "Diễn giải", dataIndex: "description" },
          { title: "Tài khoản", width: 110, dataIndex: "account" },
          { title: "Nợ", width: 150, align: "right", render: (_, r) => (r.side === "DEBIT" ? formatVnd(r.amount) : "") },
          { title: "Có", width: 150, align: "right", render: (_, r) => (r.side === "CREDIT" ? formatVnd(r.amount) : "") },
        ]}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={4}>
              Cộng phát sinh ({POSTING_SIDE_LABELS.DEBIT}/{POSTING_SIDE_LABELS.CREDIT})
            </Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right">
              {formatVnd(data.debit)}
            </Table.Summary.Cell>
            <Table.Summary.Cell index={5} align="right">
              {formatVnd(data.credit)}
            </Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
    </Space>
  );
}
