"use client";

import { Alert, App, Button, Card, Descriptions, Form, Input, Modal, Select, Tag, Timeline } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { changeAssetStatus } from "../assets.action";
import { ASSET_CLASS_META, ASSET_EVENT_LABELS, ASSET_STATUS_META } from "../assets.constant";
import type { AssetDetail } from "../assets.query";
import { classReason } from "../assets.service";

type StatusValues = { status: "IN_STOCK" | "BROKEN" | "DISPOSED"; note: string };

const STATUS_CHOICES = [
  { value: "IN_STOCK", label: "Thu hồi về kho" },
  { value: "BROKEN", label: "Báo hỏng, chờ sửa" },
  { value: "DISPOSED", label: "Thanh lý" },
];

export function AssetDetailView({ detail, manager }: { detail: AssetDetail; manager: boolean }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<StatusValues>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { asset } = detail;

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
          !asset.pendingHandoverId && <Button onClick={() => setOpen(true)}>Đổi trạng thái</Button>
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
        </Card>
        <Card title="Lịch sử người giữ và trạng thái">
          <Timeline
            items={detail.events.map((e) => ({
              key: e.id,
              color: e.action === "HANDED_OVER" ? "green" : e.action === "STATUS_CHANGED" ? "orange" : "blue",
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
            <Select options={STATUS_CHOICES.filter((c) => c.value !== asset.status)} />
          </Form.Item>
          <Form.Item name="note" label="Lý do / căn cứ" rules={[{ required: true, min: 5, message: "Ghi rõ lý do tối thiểu 5 ký tự" }]}>
            <Input.TextArea rows={3} maxLength={1000} placeholder="Số quyết định thanh lý, biên bản kiểm tra hỏng hóc..." />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
