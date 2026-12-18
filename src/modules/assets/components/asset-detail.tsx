"use client";

import { Alert, App, Button, Card, Descriptions, Form, Input, Modal, Select, Space, Table, Tag, Timeline } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { changeAssetStatus, proposeDisposal } from "../assets.action";
import { ASSET_CLASS_META, ASSET_EVENT_LABELS, ASSET_STATUS_META, DEPRECIATION_STATUS_META, DISPOSAL_METHODS } from "../assets.constant";
import type { AssetDetail, ScheduleRow } from "../assets.query";
import { chargeMonths, classReason } from "../assets.service";
import { CouncilSelect } from "./council-select";

type Person = { id: string; name: string; title: string; departmentName: string };
type DisposalValues = { reason: string; method: (typeof DISPOSAL_METHODS)[number]; councilIds: string[] };

type StatusValues = { status: "IN_STOCK" | "BROKEN" | "DISPOSED"; note: string };

const STATUS_CHOICES = [
  { value: "IN_STOCK", label: "Thu hồi về kho" },
  { value: "BROKEN", label: "Báo hỏng, chờ sửa" },
  { value: "DISPOSED", label: "Thanh lý" },
];

type Props = { detail: AssetDetail; manager: boolean; schedule: ScheduleRow[]; people: Person[]; openDisposalCode: string | null };

export function AssetDetailView({ detail, manager, schedule, people, openDisposalCode }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<StatusValues>();
  const [disposalForm] = Form.useForm<DisposalValues>();
  const [open, setOpen] = useState(false);
  const [disposing, setDisposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { asset } = detail;
  const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7);
  const current = schedule.filter((r) => r.period <= today).at(-1);

  async function propose(values: DisposalValues) {
    setBusy(true);
    const [result, error] = await proposeDisposal({ assetId: asset.id, ...values });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(`Đã lập biên bản thanh lý ${result.code} và gửi Ban thanh lý ký`);
    setDisposing(false);
    router.push("/workspace/assets?tab=disposals");
  }

  async function submit(values: StatusValues) {
    setBusy(true);
    const [, error] = await changeAssetStatus({ assetId: asset.id, ...values });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã cập nhật trạng thái");
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title={`${asset.code} · ${asset.name}`}
        backHref="/workspace/assets"
        extra={
          manager &&
          asset.status !== "DISPOSED" &&
          !asset.pendingHandoverId &&
          !openDisposalCode && (
            <Space>
              <Button onClick={() => setOpen(true)}>Đổi trạng thái</Button>
              <Button
                danger
                onClick={() => {
                  disposalForm.resetFields();
                  setDisposing(true);
                }}
              >
                Đề nghị thanh lý
              </Button>
            </Space>
          )
        }
      />
      <div className="space-y-6">
        <Card>
          <Descriptions column={{ xs: 1, md: 2 }} size="small" bordered>
            <Descriptions.Item label="Phân loại">
              <Tag color={ASSET_CLASS_META[asset.assetClass].color}>{ASSET_CLASS_META[asset.assetClass].label}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <Tag color={ASSET_STATUS_META[asset.status].color}>{ASSET_STATUS_META[asset.status].label}</Tag>
              {asset.pendingHandoverId && <Tag color="processing">Đang bàn giao</Tag>}
            </Descriptions.Item>
            <Descriptions.Item label="Nhóm">{asset.category}</Descriptions.Item>
            <Descriptions.Item label="Số serial">{asset.serial ?? "—"}</Descriptions.Item>
            <Descriptions.Item label="Nguyên giá">{formatVnd(asset.cost)}</Descriptions.Item>
            <Descriptions.Item label="Thời gian sử dụng">{asset.usefulLifeMonths} tháng</Descriptions.Item>
            <Descriptions.Item label="Ngày đưa vào sử dụng">{formatDate(asset.purchaseDate)}</Descriptions.Item>
            <Descriptions.Item label="Nguồn">
              {asset.sourceRequestId ? (
                <Link href={`/workspace/approvals/${asset.sourceRequestId}`}>Đơn mua sắm {detail.sourceRequestCode}</Link>
              ) : (
                "Ghi tăng trực tiếp"
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Người đang giữ">{detail.holderName ?? "Kho"}</Descriptions.Item>
            <Descriptions.Item label="Bộ phận">{detail.departmentName ?? "—"}</Descriptions.Item>
            {asset.note && <Descriptions.Item label="Ghi chú">{asset.note}</Descriptions.Item>}
          </Descriptions>
          <Alert className="mt-4" type="info" showIcon title={classReason(BigInt(asset.cost), asset.usefulLifeMonths)} />
          {openDisposalCode && <Alert className="mt-4" type="warning" showIcon title={`Tài sản đang trong hồ sơ thanh lý ${openDisposalCode}`} />}
        </Card>
        <Card
          title={`${asset.assetClass === "TOOL" ? "Lịch phân bổ" : "Lịch khấu hao"} (${chargeMonths(asset.assetClass, asset.usefulLifeMonths)} tháng, đường thẳng)`}
          extra={current && <span className="text-sm">Lũy kế đến {current.period}: {formatVnd(current.accumulated)} · còn lại {formatVnd(current.remaining)}</span>}
        >
          <Table
            rowKey="period"
            size="small"
            dataSource={schedule}
            pagination={{ pageSize: 12, hideOnSinglePage: true, defaultCurrent: Math.floor(Math.max(0, schedule.indexOf(current!)) / 12) + 1 }}
            columns={[
              { title: "Kỳ", dataIndex: "period", width: 100 },
              { title: "Mức trích", dataIndex: "amount", align: "right", render: (v: string) => formatVnd(v) },
              { title: "Lũy kế", dataIndex: "accumulated", align: "right", render: (v: string) => formatVnd(v) },
              { title: "Còn lại", dataIndex: "remaining", align: "right", render: (v: string) => formatVnd(v) },
              {
                title: "Bảng khấu hao",
                dataIndex: "run",
                width: 140,
                render: (r: ScheduleRow["run"]) => (r ? <Tag color={DEPRECIATION_STATUS_META[r].color}>{DEPRECIATION_STATUS_META[r].label}</Tag> : "—"),
              },
            ]}
          />
        </Card>
        <Card title="Lịch sử người giữ và trạng thái">
          <Timeline
            items={detail.events.map((e) => ({
              key: e.id,
              color: e.action === "HANDED_OVER" ? "green" : e.action === "STATUS_CHANGED" || e.action === "DISPOSED" ? "orange" : "blue",
              content: (
                <div>
                  <div className="font-medium">
                    {ASSET_EVENT_LABELS[e.action]}
                    {e.action === "HANDED_OVER" && `: ${e.fromName ?? "Kho"} → ${e.toName}`}
                    {e.action === "RECORDED" && e.toName && `, cấp cho ${e.toName}`}
                  </div>
                  <div className="text-xs text-gray-500">
                    {formatDateTime(e.createdAt)} · {e.actorName}
                    {e.note ? ` · ${e.note}` : ""}
                  </div>
                  {e.envelopeId && (
                    <Link href={`/workspace/signing/${e.envelopeId}`} className="text-xs">
                      Xem biên bản đã ký
                    </Link>
                  )}
                </div>
              ),
            }))}
          />
        </Card>
      </div>
      <Modal
        title="Đổi trạng thái tài sản"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="Cập nhật"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Form<StatusValues> form={form} layout="vertical" requiredMark={false} onFinish={submit}>
          <Form.Item name="status" label="Trạng thái mới" rules={[{ required: true, message: "Chọn trạng thái" }]}>
            <Select options={STATUS_CHOICES.filter((c) => c.value !== asset.status && (c.value !== "DISPOSED" || asset.assetClass === "TOOL"))} />
          </Form.Item>
          <Form.Item name="note" label="Lý do / căn cứ" rules={[{ required: true, min: 5, message: "Ghi rõ lý do tối thiểu 5 ký tự" }]}>
            <Input.TextArea rows={3} maxLength={1000} placeholder="Số quyết định thanh lý, biên bản kiểm tra hỏng hóc..." />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title="Đề nghị thanh lý tài sản"
        open={disposing}
        onCancel={() => setDisposing(false)}
        onOk={() => disposalForm.submit()}
        okText="Lập biên bản và trình Ban thanh lý ký"
        cancelText="Đóng"
        confirmLoading={busy}
        width={640}
      >
        <Form<DisposalValues> form={disposalForm} layout="vertical" requiredMark={false} onFinish={propose}>
          <Form.Item name="reason" label="Lý do thanh lý" rules={[{ required: true, min: 10, message: "Ghi rõ lý do tối thiểu 10 ký tự" }]}>
            <Input.TextArea rows={3} maxLength={1000} placeholder="Hư hỏng không sửa chữa được, lạc hậu kỹ thuật..." />
          </Form.Item>
          <Form.Item name="method" label="Hình thức thanh lý" rules={[{ required: true, message: "Chọn hình thức" }]}>
            <Select options={DISPOSAL_METHODS.map((m) => ({ value: m, label: m }))} />
          </Form.Item>
          <Form.Item name="councilIds" label="Ban thanh lý" rules={[{ required: true, type: "array", min: 2, message: "Chọn ít nhất 2 thành viên" }]}>
            <CouncilSelect people={people} />
          </Form.Item>
          <p className="text-xs text-gray-500">Ban thanh lý ký số biên bản, sau đó Tổng giám đốc ghi quyết định thanh lý, số thu và chi; tài sản thôi trích khấu hao từ tháng quyết định.</p>
        </Form>
      </Modal>
    </>
  );
}
