"use client";

import { Alert, App, Button, Card, Form, Input, Modal, Select, Statistic, Table, Tag } from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { setBudgetPlanAction } from "../finance.action";
import { BUDGET_ENTRY_LABELS, SETTLEMENT_OUTCOME_LABELS, VOUCHER_STATUS_META } from "../finance.constant";
import type { AdvanceRow, BudgetRow, LedgerRow, ReconciliationData, VoucherRow } from "../finance.query";

const sum = (values: (string | null)[]) => values.reduce((s, v) => s + BigInt(v ?? "0"), 0n);

export function VouchersTable({ rows }: { rows: VoucherRow[] }) {
  return (
    <Table
      rowKey="id"
      dataSource={rows}
      scroll={{ x: 1000 }}
      columns={[
        { title: "Số phiếu", width: 150, render: (_, r) => <Link href={`/workspace/finance/vouchers/${r.id}`}>{r.code}</Link> },
        { title: "Đơn", width: 130, dataIndex: "requestCode" },
        { title: "Người nhận", dataIndex: "payeeName" },
        { title: "Số tiền", align: "right", width: 150, render: (_, r) => formatVnd(r.kind === "REVERSAL" ? `-${r.amount}` : r.amount) },
        {
          title: "Chữ ký",
          width: 170,
          render: (_, r) => (
            <>
              <Tag color={r.chiefSigned ? "success" : "default"}>KTT</Tag>
              <Tag color={r.directorSigned ? "success" : "default"}>Giám đốc</Tag>
            </>
          ),
        },
        { title: "Trạng thái", width: 160, render: (_, r) => <Tag color={VOUCHER_STATUS_META[r.status].color}>{VOUCHER_STATUS_META[r.status].label}</Tag> },
        { title: "Lập", width: 190, render: (_, r) => `${r.preparedByName} · ${formatDateTime(r.preparedAt)}` },
      ]}
    />
  );
}

type PlanValues = { departmentId: string; categoryId: string; planAmount: string; note: string };

export function BudgetReport(props: {
  year: number;
  rows: BudgetRow[];
  canEdit: boolean;
  departments: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<PlanValues>();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  function edit(row?: BudgetRow) {
    form.setFieldsValue(row ? { departmentId: row.departmentId, categoryId: row.categoryId, planAmount: row.plan, note: "" } : { note: "" });
    setOpen(true);
  }

  async function save(values: PlanValues) {
    setSaving(true);
    const [, error] = await setBudgetPlanAction({ ...values, year: props.year });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã ghi điều chỉnh dự toán vào sổ ngân sách");
    setOpen(false);
    router.refresh();
  }

  return (
    <Card
      title={`Ngân sách năm ${props.year}`}
      extra={
        <div className="flex gap-2">
          <Select
            value={props.year}
            options={[props.year - 1, props.year, props.year + 1].map((y) => ({ value: y, label: `Năm ${y}` }))}
            onChange={(y) => router.push(`/workspace/finance/budgets?year=${y}`)}
          />
          {props.canEdit && <Button type="primary" onClick={() => edit()}>Lập / điều chỉnh dự toán</Button>}
        </div>
      }
    >
      <Table
        rowKey="id"
        dataSource={props.rows}
        pagination={false}
        scroll={{ x: 900 }}
        columns={[
          { title: "Phòng ban", dataIndex: "departmentName" },
          { title: "Khoản mục", dataIndex: "categoryName" },
          { title: "Dự toán", align: "right", render: (_, r) => formatVnd(r.plan) },
          { title: "Đang giữ chỗ", align: "right", render: (_, r) => formatVnd(r.reserved) },
          { title: "Đã chi", align: "right", render: (_, r) => formatVnd(r.consumed) },
          {
            title: "Còn lại",
            align: "right",
            render: (_, r) => <b className={BigInt(r.available) < 0n ? "text-red-600" : ""}>{formatVnd(r.available)}</b>,
          },
          {
            key: "actions",
            width: 170,
            render: (_, r) => (
              <>
                <Link href={`/workspace/finance/budgets/${r.id}`}>Sổ chi tiết</Link>
                {props.canEdit && (
                  <Button type="link" size="small" onClick={() => edit(r)}>
                    Điều chỉnh
                  </Button>
                )}
              </>
            ),
          },
        ]}
        summary={(rows) => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}>
              <b>Cộng</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">{formatVnd(sum(rows.map((r) => r.plan)))}</Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">{formatVnd(sum(rows.map((r) => r.reserved)))}</Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right">{formatVnd(sum(rows.map((r) => r.consumed)))}</Table.Summary.Cell>
            <Table.Summary.Cell index={5} align="right">
              <b>{formatVnd(sum(rows.map((r) => r.available)))}</b>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={6} />
          </Table.Summary.Row>
        )}
      />
      <Modal
        open={open}
        title={`Dự toán năm ${props.year}`}
        onCancel={() => setOpen(false)}
        okText="Ghi vào sổ"
        cancelText="Đóng"
        confirmLoading={saving}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Alert className="mb-4" type="info" title="Mỗi lần điều chỉnh ghi một dòng PLAN vào sổ ngân sách, không sửa số cũ." />
        <Form form={form} layout="vertical" onFinish={save}>
          <Form.Item name="departmentId" label="Phòng ban" rules={[{ required: true }]}>
            <Select options={props.departments.map((d) => ({ value: d.id, label: d.name }))} />
          </Form.Item>
          <Form.Item name="categoryId" label="Khoản mục" rules={[{ required: true }]}>
            <Select options={props.categories.map((c) => ({ value: c.id, label: c.name }))} />
          </Form.Item>
          <Form.Item name="planAmount" label="Dự toán mới" rules={[{ required: true }]}>
            <MoneyInput />
          </Form.Item>
          <Form.Item name="note" label="Căn cứ điều chỉnh (quyết định, biên bản)" rules={[{ required: true }]}>
            <Input maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}

export function LedgerTable({ rows }: { rows: LedgerRow[] }) {
  const delta = (v: string) => (v === "0" ? "" : formatVnd(v));
  return (
    <Table
      rowKey="id"
      dataSource={rows}
      scroll={{ x: 1000 }}
      columns={[
        { title: "Thời điểm", width: 150, render: (_, r) => formatDateTime(r.createdAt) },
        { title: "Loại", width: 160, render: (_, r) => BUDGET_ENTRY_LABELS[r.entryType] },
        { title: "Dự toán", align: "right", render: (_, r) => delta(r.planDelta) },
        { title: "Giữ chỗ", align: "right", render: (_, r) => delta(r.reservedDelta) },
        { title: "Đã chi", align: "right", render: (_, r) => delta(r.consumedDelta) },
        { title: "Chứng từ", render: (_, r) => [r.requestCode, r.voucherCode].filter(Boolean).join(" · ") },
        { title: "Diễn giải", dataIndex: "note" },
        { title: "Người ghi", render: (_, r) => r.actorName ?? "Hệ thống" },
      ]}
    />
  );
}

export function AdvancesReport({
  rows,
  pending,
}: {
  rows: AdvanceRow[];
  pending: { requestId: string; code: string | null; title: string; requesterName: string; outcome: keyof typeof SETTLEMENT_OUTCOME_LABELS | null; difference: string | null }[];
}) {
  const open = rows.filter((r) => r.status === "OPEN");
  const overdue = open.filter((r) => r.overdue);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Card><Statistic title="Tạm ứng chưa quyết toán" value={open.length} /></Card>
        <Card><Statistic title="Số tiền chưa quyết toán" value={formatVnd(sum(open.map((r) => r.amount)))} /></Card>
        <Card><Statistic title="Quá hạn hoàn ứng" value={overdue.length} styles={{ content: { color: overdue.length ? "#cf1322" : undefined } }} /></Card>
      </div>
      {pending.length > 0 && (
        <Card title="Hoàn ứng chờ kế toán xác nhận thu / tất toán">
          <Table
            rowKey="requestId"
            size="small"
            pagination={false}
            dataSource={pending}
            columns={[
              { title: "Đơn", render: (_, r) => <Link href={`/workspace/finance/requests/${r.requestId}`}>{r.code}</Link> },
              { title: "Người đề nghị", dataIndex: "requesterName" },
              { title: "Kết quả", render: (_, r) => (r.outcome ? SETTLEMENT_OUTCOME_LABELS[r.outcome] : "") },
              { title: "Chênh lệch", align: "right", render: (_, r) => formatVnd(r.difference) },
            ]}
          />
        </Card>
      )}
      <Card title="Sổ theo dõi tạm ứng">
        <Table
          rowKey="requestId"
          dataSource={rows}
          scroll={{ x: 900 }}
          columns={[
            { title: "Đơn tạm ứng", render: (_, r) => <Link href={`/workspace/finance/requests/${r.requestId}`}>{r.code}</Link> },
            { title: "Người tạm ứng", dataIndex: "requesterName" },
            { title: "Số tiền", align: "right", render: (_, r) => formatVnd(r.amount) },
            { title: "Đã chi", align: "right", render: (_, r) => formatVnd(r.paidAmount) },
            { title: "Hạn hoàn ứng", render: (_, r) => dayjs(r.dueDate).format("DD/MM/YYYY") },
            {
              title: "Trạng thái",
              render: (_, r) =>
                r.status === "SETTLED" ? (
                  <Tag color="success">Đã tất toán {r.settlementCode && `(${r.settlementCode})`}</Tag>
                ) : r.overdue ? (
                  <Tag color="error">Quá hạn</Tag>
                ) : (
                  <Tag color="warning">Chưa quyết toán</Tag>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

export function ReconciliationReport({ data, year }: { data: ReconciliationData; year: number }) {
  const sections = [
    {
      title: "Số đã chi trên đơn khác tổng phiếu chi đã xác nhận",
      rows: data.paidMismatch,
      columns: [{ title: "Đơn", dataIndex: "code" }, { title: "Đã chi trên đơn", dataIndex: "paid" }, { title: "Tổng phiếu chi", dataIndex: "vouchers" }],
    },
    {
      title: "Số dư ngân sách khác tổng sổ ngân sách",
      rows: data.budgetMismatch,
      columns: [
        { title: "Ngân sách", dataIndex: "id" },
        { title: "Dự toán / sổ", render: (_: unknown, r: Record<string, string>) => `${r.plan} / ${r.ledger_plan}` },
        { title: "Giữ chỗ / sổ", render: (_: unknown, r: Record<string, string>) => `${r.reserved} / ${r.ledger_reserved}` },
        { title: "Đã chi / sổ", render: (_: unknown, r: Record<string, string>) => `${r.consumed} / ${r.ledger_consumed}` },
      ],
    },
    {
      title: "Tổng đơn khác tổng hạng mục",
      rows: data.totalsMismatch,
      columns: [{ title: "Đơn", dataIndex: "code" }, { title: "Tổng đơn", dataIndex: "total" }, { title: "Tổng hạng mục", dataIndex: "items" }],
    },
    {
      title: "Giữ chỗ ngân sách khác số còn phải chi",
      rows: data.reservationMismatch,
      columns: [{ title: "Đơn", dataIndex: "code" }, { title: "Còn phải chi", dataIndex: "expected" }, { title: "Đang giữ chỗ", dataIndex: "reserved" }],
    },
    {
      title: "Đơn đã duyệt có tổng hóa đơn thấp hơn số được duyệt",
      rows: data.invoiceMismatch,
      columns: [{ title: "Đơn", dataIndex: "code" }, { title: "Được duyệt", dataIndex: "approved" }, { title: "Tổng hóa đơn", dataIndex: "invoices" }],
    },
  ];
  const remaining = BigInt(data.totals.payable) - BigInt(data.totals.paid);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-4">
        <Card><Statistic title={`Đơn tiền đã duyệt năm ${year}`} value={data.totals.count} /></Card>
        <Card><Statistic title="Tổng được duyệt" value={formatVnd(data.totals.approved)} /></Card>
        <Card><Statistic title="Đã chi" value={formatVnd(data.totals.paid)} /></Card>
        <Card><Statistic title="Còn phải chi" value={formatVnd(remaining)} /></Card>
      </div>
      {sections.map((s) => (
        <Card key={s.title} size="small" title={s.title} extra={<Tag color={s.rows.length ? "error" : "success"}>{s.rows.length ? `${s.rows.length} lệch` : "Khớp"}</Tag>}>
          {s.rows.length > 0 && <Table size="small" pagination={false} rowKey={(r) => JSON.stringify(r)} dataSource={s.rows as Record<string, string>[]} columns={s.columns} />}
        </Card>
      ))}
    </div>
  );
}
