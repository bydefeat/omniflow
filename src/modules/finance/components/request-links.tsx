"use client";

import { AuditOutlined, FileDoneOutlined, LinkOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, List, Select, Space, Tag, Typography, Upload } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RequestStatusTag } from "@/modules/requests/components/request-status-tag";
import { uploadAttachment } from "@/modules/requests/requests.action";
import { ATTACHMENT_ACCEPT } from "@/modules/requests/requests.service";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { confirmAcceptanceAction, createLinkedDraftAction, markAcceptanceFileAction, startAcceptanceSigningAction } from "../finance.action";
import { PAYMENT_STATUS_META } from "../finance.constant";
import type { RequestLinkRow, RequestLinks as RequestLinksData } from "../finance.query";

const TARGET_LABELS = { PAYMENT: "Lập đề nghị thanh toán", ADVANCE: "Lập đơn tạm ứng" } as const;

const ENVELOPE_STATUS = {
  IN_PROGRESS: { label: "Đang trình ký", color: "processing" },
  COMPLETED: { label: "Đã ký đủ", color: "success" },
  REFUSED: { label: "Bị từ chối ký", color: "error" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

function LinkItem({ row, hrefBase }: { row: RequestLinkRow; hrefBase: string }) {
  const amount = row.approvedAmount ?? row.totalAmount;
  return (
    <List.Item>
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link href={`${hrefBase}/${row.id}`} className="font-medium">
            {row.code ?? "Đơn nháp"}
          </Link>
          <span className="text-gray-500"> · {row.typeName}</span>
          <div className="truncate text-sm">{row.title}</div>
        </div>
        <Space size={4} wrap>
          <RequestStatusTag status={row.status} />
          {amount != null && <Tag>{formatVnd(amount)}</Tag>}
          {row.paymentStatus && (
            <Tag color={PAYMENT_STATUS_META[row.paymentStatus].color}>
              {PAYMENT_STATUS_META[row.paymentStatus].label}: {formatVnd(row.paidAmount)}
            </Tag>
          )}
        </Space>
      </div>
    </List.Item>
  );
}

function AcceptancePanel({ requestId, editable, acceptance }: { requestId: string; editable: boolean; acceptance: NonNullable<RequestLinksData["acceptance"]> }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);

  async function mark(attachmentId: string | null) {
    setBusy(true);
    const [, error] = await markAcceptanceFileAction({ requestId, attachmentId });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(attachmentId ? "Đã gắn biên bản nghiệm thu" : "Đã bỏ gắn biên bản nghiệm thu");
    router.refresh();
  }

  async function upload(file: File) {
    const body = new FormData();
    body.append("requestId", requestId);
    body.append("file", file);
    setBusy(true);
    const [created, error] = await uploadAttachment(body);
    setBusy(false);
    if (error) return message.error(error.message);
    await mark(created.id);
  }

  async function confirm() {
    setBusy(true);
    const [, error] = await confirmAcceptanceAction({ id: requestId });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã xác nhận biên bản nghiệm thu");
    router.refresh();
  }

  async function sign() {
    setBusy(true);
    const [envelope, error] = await startAcceptanceSigningAction({ id: requestId });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã lập biên bản nghiệm thu và gửi trình ký số");
    router.push(`/workspace/signing/${envelope.id}`);
  }

  const envelope = acceptance.envelope;
  return (
    <div className="space-y-3">
      <Typography.Text strong>
        <AuditOutlined /> Biên bản nghiệm thu
      </Typography.Text>
      {acceptance.done ? (
        <Alert type="success" showIcon title="Đã có biên bản nghiệm thu, đủ điều kiện trình thanh toán" />
      ) : (
        <Alert type="warning" showIcon title="Cần biên bản nghiệm thu trước khi trình đề nghị thanh toán" />
      )}
      {acceptance.file && (
        <div>
          Tệp đính kèm: <Tag icon={<FileDoneOutlined />}>{acceptance.file.fileName}</Tag>
          {acceptance.confirmation ? (
            <Tag color="success">
              Đã xác nhận: {acceptance.confirmation.name} · {formatDateTime(acceptance.confirmation.at)}
            </Tag>
          ) : (
            !acceptance.confirmed && <Tag color="warning">Người đề nghị tự đánh dấu, chờ kế toán hoặc người duyệt xác nhận</Tag>
          )}
        </div>
      )}
      {acceptance.canConfirm && (
        <Button type="primary" loading={busy} onClick={confirm}>
          Xác nhận đúng biên bản nghiệm thu đã ký
        </Button>
      )}
      {envelope && (
        <div>
          Hồ sơ ký số:{" "}
          <Link href={`/workspace/signing/${envelope.id}`}>
            <Tag color={ENVELOPE_STATUS[envelope.status].color}>{ENVELOPE_STATUS[envelope.status].label}</Tag>
          </Link>
        </div>
      )}
      {editable && (
        <Space wrap>
          <Upload accept={ATTACHMENT_ACCEPT} showUploadList={false} beforeUpload={(file) => (upload(file), false)}>
            <Button icon={<UploadOutlined />} loading={busy}>
              Tải lên biên bản đã ký
            </Button>
          </Upload>
          {acceptance.files.length > 0 && (
            <Select
              className="min-w-56"
              placeholder="Hoặc chọn tệp đã đính kèm"
              value={acceptance.file?.id}
              allowClear
              disabled={busy}
              onChange={(value) => mark(value ?? null)}
              options={acceptance.files.map((f) => ({ value: f.id, label: f.fileName }))}
            />
          )}
          {(!envelope || envelope.status === "REFUSED" || envelope.status === "CANCELLED") && (
            <Button type="primary" icon={<AuditOutlined />} loading={busy} onClick={sign}>
              Lập biên bản & trình ký số
            </Button>
          )}
        </Space>
      )}
    </div>
  );
}

export function RequestLinks({ links, hrefBase }: { links: RequestLinksData; hrefBase: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [creating, setCreating] = useState(false);

  async function create() {
    if (!links.create) return;
    setCreating(true);
    const [created, error] = await createLinkedDraftAction({ sourceRequestId: links.requestId, target: links.create.target });
    setCreating(false);
    if (error) return message.error(error.message);
    message.success("Đã tạo đơn nháp từ đơn này, kiểm tra lại rồi trình");
    router.push(`/workspace/requests/${created.id}/edit`);
  }

  return (
    <Card
      title={
        <span>
          <LinkOutlined /> Liên thông hồ sơ
        </span>
      }
      size="small"
      extra={
        links.create && (
          <Button type="primary" size="small" loading={creating} onClick={create}>
            {TARGET_LABELS[links.create.target]}
          </Button>
        )
      }
    >
      {links.create?.remaining && (
        <Typography.Paragraph type="secondary" className="!mb-2">
          Còn được đề nghị: {formatVnd(links.create.remaining)}
        </Typography.Paragraph>
      )}
      {links.sources.length > 0 && (
        <>
          <Typography.Text strong>Đơn gốc</Typography.Text>
          <List size="small" dataSource={links.sources} renderItem={(row) => <LinkItem row={row} hrefBase={hrefBase} />} />
        </>
      )}
      {links.related.length > 0 && (
        <>
          <Typography.Text strong>Đơn liên quan</Typography.Text>
          <List size="small" dataSource={links.related} renderItem={(row) => <LinkItem row={row} hrefBase={hrefBase} />} />
        </>
      )}
      {links.acceptance && (
        <AcceptancePanel
          requestId={links.requestId}
          editable={links.owner && (links.status === "DRAFT" || links.status === "RETURNED")}
          acceptance={links.acceptance}
        />
      )}
    </Card>
  );
}
