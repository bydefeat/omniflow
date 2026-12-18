"use client";

import { App, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Table, Tabs, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDateTime, formatNumber } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { cancelHandover, createHandover } from "../assets.action";
import { ASSET_CLASS_META, ASSET_STATUS_META, HANDOVER_STATUS_META } from "../assets.constant";
import type { AssetRow, DepreciationLineRow, DepreciationRunRow, DisposalRow, HandoverRow, IntakeCandidate, InventoryRow } from "../assets.query";
import { DepreciationPanel } from "./depreciation-panel";
import { DisposalPanel } from "./disposal-panel";
import { InventoryPanel } from "./inventory-panel";

type Person = { id: string; name: string; title: string; departmentName: string };

type Props = {
  tab: string;
  viewerId: string;
  manager: boolean;
  scopeLabel: string | null;
  mine: AssetRow[];
  all: AssetRow[];
  handovers: HandoverRow[];
  intake: IntakeCandidate[];
  people: Person[];
  director: boolean;
  today: string;
  departments: { id: string; name: string }[];
  depreciation: { period: string; runs: DepreciationRunRow[]; lines: DepreciationLineRow[]; canPost: boolean } | null;
  inventories: InventoryRow[];
  disposals: DisposalRow[];
};

type HandoverValues = { toUserId: string; reason: string; conditions: Record<string, string> };

export function AssetsView({
  tab,
  viewerId,
  manager,
  scopeLabel,
  mine,
  all,
  handovers,
  intake,
  people,
  director,
  today,
  departments,
  depreciation,
  inventories,
  disposals,
}: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<HandoverValues>();
  const [selected, setSelected] = useState<AssetRow[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const assetColumns = (withHolder: boolean) => [
    { title: "Mã", dataIndex: "code", width: 130, render: (code: string, row: AssetRow) => <Link href={`/workspace/assets/${row.id}`}>{code}</Link> },
    { title: "Tên tài sản", dataIndex: "name" },
    {
      title: "Phân loại",
      dataIndex: "assetClass",
      width: 90,
      render: (c: AssetRow["assetClass"]) => <Tag color={ASSET_CLASS_META[c].color}>{ASSET_CLASS_META[c].short}</Tag>,
    },
    { title: "Serial", dataIndex: "serial", width: 150, render: (v: string | null) => v ?? "—" },
    { title: "Nguyên giá", dataIndex: "cost", width: 140, align: "right" as const, render: (v: string) => formatVnd(v) },
    ...(withHolder
      ? [
          {
            title: "Người giữ / bộ phận",
            width: 200,
            render: (_: unknown, row: AssetRow) => (
              <div>
                <div>{row.holderName ?? "Kho"}</div>
                <div className="text-xs text-gray-500">{row.departmentName ?? ""}</div>
              </div>
            ),
          },
        ]
      : []),
    {
      title: "Trạng thái",
      width: 170,
      render: (_: unknown, row: AssetRow) => (
        <Space size={4} wrap>
          <Tag color={ASSET_STATUS_META[row.status].color}>{ASSET_STATUS_META[row.status].label}</Tag>
          {row.pendingHandoverId && <Tag color="processing">Đang bàn giao</Tag>}
        </Space>
      ),
    },
  ];

  const handoverColumns = [
    { title: "Số biên bản", dataIndex: "code", width: 130 },
    { title: "Bên giao → bên nhận", render: (_: unknown, row: HandoverRow) => `${row.fromName} → ${row.toName}` },
    { title: "Số tài sản", dataIndex: "assetCount", width: 90, align: "right" as const },
    { title: "Lý do", dataIndex: "reason" },
    { title: "Lập lúc", dataIndex: "createdAt", width: 150, render: (v: Date) => formatDateTime(v) },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 140,
      render: (s: HandoverRow["status"]) => <Tag color={HANDOVER_STATUS_META[s].color}>{HANDOVER_STATUS_META[s].label}</Tag>,
    },
    {
      key: "actions",
      width: 170,
      render: (_: unknown, row: HandoverRow) => (
        <Space size={0}>
          {row.envelopeId && (
            <Link href={`/workspace/signing/${row.envelopeId}`}>
              <Button type="link" size="small">
                {row.status === "PENDING" ? "Xem & ký" : "Xem biên bản"}
              </Button>
            </Link>
          )}
          {row.status === "PENDING" && row.createdById === viewerId && (
            <Popconfirm title="Hủy biên bản bàn giao này?" okText="Hủy biên bản" cancelText="Không" onConfirm={() => cancel(row.id)}>
              <Button type="link" size="small" danger>
                Hủy
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const intakeColumns = [
    {
      title: "Đơn mua sắm",
      width: 220,
      render: (_: unknown, row: IntakeCandidate) => (
        <div>
          <Link href={`/workspace/approvals/${row.requestId}`}>{row.requestCode}</Link>
          <div className="text-xs text-gray-500">{row.requestTitle}</div>
        </div>
      ),
    },
    { title: "Hạng mục", dataIndex: "name" },
    {
      title: "SL duyệt / đã ghi",
      width: 140,
      render: (_: unknown, row: IntakeCandidate) => `${formatNumber(row.approvedQuantity ?? row.quantity)} / ${row.recorded} ${row.unit.toLowerCase()}`,
    },
    {
      title: "Đơn giá duyệt",
      width: 140,
      align: "right" as const,
      render: (_: unknown, row: IntakeCandidate) => formatVnd(row.approvedUnitPrice ?? row.unitPrice),
    },
    {
      key: "go",
      width: 130,
      render: (_: unknown, row: IntakeCandidate) => (
        <Link href={`/workspace/assets/intake/${row.itemId}`}>
          <Button size="small" type="primary">
            Ghi tăng ({row.available})
          </Button>
        </Link>
      ),
    },
  ];

  async function cancel(handoverId: string) {
    const [, error] = await cancelHandover({ handoverId });
    if (error) return message.error(error.message);
    message.success("Đã hủy biên bản");
    router.refresh();
  }

  function openHandover() {
    form.resetFields();
    form.setFieldsValue({ conditions: Object.fromEntries(selected.map((a) => [a.id, "Hoạt động tốt"])) });
    setOpen(true);
  }

  async function submitHandover(values: HandoverValues) {
    setBusy(true);
    const [result, error] = await createHandover({
      toUserId: values.toUserId,
      reason: values.reason,
      items: selected.map((a) => ({ assetId: a.id, condition: values.conditions[a.id] })),
    });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(`Đã lập biên bản ${result.code} và gửi hai bên ký số`);
    setOpen(false);
    setSelected([]);
    router.push("/workspace/assets?tab=handovers");
    router.refresh();
  }

  const giverIds = new Set(selected.map((a) => a.holderUserId ?? viewerId));

  return (
    <>
      <PageHeader
        title="Tài sản"
        subtitle="Theo dõi TSCĐ, công cụ dụng cụ, người giữ và biên bản bàn giao"
        extra={
          manager && (
            <Link href="/workspace/assets/intake/manual">
              <Button type="primary">Ghi tăng tài sản</Button>
            </Link>
          )
        }
      />
      <Tabs
        activeKey={tab}
        onChange={(key) => router.replace(`/workspace/assets?tab=${key}`)}
        items={[
          {
            key: "mine",
            label: `Tài sản tôi đang giữ (${mine.length})`,
            children: (
              <Card>
                <Table rowKey="id" size="small" dataSource={mine} columns={assetColumns(false)} pagination={false} scroll={{ x: 900 }} />
              </Card>
            ),
          },
          ...(scopeLabel
            ? [
                {
                  key: "all",
                  label: `${scopeLabel} (${all.length})`,
                  children: (
                    <Card
                      extra={
                        manager && (
                          <Space>
                            {giverIds.size > 1 && <span className="text-xs text-red-500">Chọn tài sản của cùng một người giữ</span>}
                            <Button disabled={selected.length === 0 || giverIds.size > 1} onClick={openHandover}>
                              Lập biên bản bàn giao ({selected.length})
                            </Button>
                          </Space>
                        )
                      }
                    >
                      <Table
                        rowKey="id"
                        size="small"
                        dataSource={all}
                        columns={assetColumns(true)}
                        pagination={{ pageSize: 50, hideOnSinglePage: true }}
                        scroll={{ x: 1100 }}
                        rowSelection={
                          manager
                            ? {
                                selectedRowKeys: selected.map((a) => a.id),
                                getCheckboxProps: (row) => ({ disabled: row.status === "DISPOSED" || Boolean(row.pendingHandoverId) }),
                                onChange: (_, rows) => setSelected(rows),
                              }
                            : undefined
                        }
                      />
                    </Card>
                  ),
                },
              ]
            : []),
          {
            key: "handovers",
            label: `Biên bản bàn giao (${handovers.filter((h) => h.status === "PENDING").length} chờ ký)`,
            children: (
              <Card>
                <Table rowKey="id" size="small" dataSource={handovers} columns={handoverColumns} pagination={false} scroll={{ x: 1000 }} />
              </Card>
            ),
          },
          ...(manager
            ? [
                {
                  key: "intake",
                  label: `Chờ ghi tăng (${intake.length})`,
                  children: (
                    <Card title="Hạng mục của đơn mua sắm đã duyệt, chưa ghi tăng đủ số lượng">
                      <Table rowKey="itemId" size="small" dataSource={intake} columns={intakeColumns} pagination={false} scroll={{ x: 900 }} />
                    </Card>
                  ),
                },
                ...(depreciation ? [{ key: "depreciation", label: "Khấu hao", children: <DepreciationPanel {...depreciation} /> }] : []),
                {
                  key: "inventories",
                  label: "Kiểm kê",
                  children: <InventoryPanel rows={inventories} people={people} departments={departments} today={today} />,
                },
              ]
            : []),
          ...(manager || director
            ? [
                {
                  key: "disposals",
                  label: `Thanh lý (${disposals.filter((d) => d.status === "SIGNED").length} chờ quyết định)`,
                  children: <DisposalPanel rows={disposals} viewerId={viewerId} director={director} today={today} />,
                },
              ]
            : []),
        ]}
      />

      <Modal
        title="Lập biên bản bàn giao tài sản"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="Lập biên bản và trình ký"
        cancelText="Đóng"
        confirmLoading={busy}
        width={640}
      >
        <Form<HandoverValues> form={form} layout="vertical" requiredMark={false} onFinish={submitHandover}>
          <Form.Item name="toUserId" label="Người nhận" rules={[{ required: true, message: "Chọn người nhận" }]}>
            <Select
              showSearch={{ optionFilterProp: "label" }}
              options={people
                .filter((p) => !giverIds.has(p.id))
                .map((p) => ({ value: p.id, label: `${p.name} · ${p.title} · ${p.departmentName}` }))}
            />
          </Form.Item>
          <Form.Item name="reason" label="Lý do bàn giao" rules={[{ required: true, min: 5, message: "Nhập lý do tối thiểu 5 ký tự" }]}>
            <Input maxLength={500} placeholder="Cấp phát cho nhân sự mới, điều chuyển, thu hồi khi nghỉ việc..." />
          </Form.Item>
          {selected.map((asset) => (
            <Form.Item
              key={asset.id}
              name={["conditions", asset.id]}
              label={`Tình trạng: ${asset.code} - ${asset.name}`}
              rules={[{ required: true, min: 2, message: "Ghi tình trạng" }]}
            >
              <Input maxLength={200} />
            </Form.Item>
          ))}
          <p className="text-xs text-gray-500">
            Hệ thống tạo biên bản PDF và gửi bên giao, rồi bên nhận ký số. Tài sản chỉ chuyển người giữ khi cả hai đã ký.
          </p>
        </Form>
      </Modal>
    </>
  );
}
