"use client";

import { DownloadOutlined, FilePdfOutlined, UploadOutlined } from "@ant-design/icons";
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
  Upload,
} from "antd";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDateTime } from "@/shared/libs/format.lib";

import {
  cancelSigningEnvelope,
  refuseSigningStep,
  resubmitSigningEnvelope,
  signSigningStep,
} from "../signing.action";
import {
  CONSENT_STATEMENT,
  ENVELOPE_STATUS_META,
  EVENT_LABELS,
  MODE_LABELS,
  SIGNER_STATUS_META,
  SIGNING_ACCEPT,
} from "../signing.constant";
import type { EnvelopeDetail } from "../signing.query";
import { type Placement, PdfPlacement } from "./pdf-placement";

type Props = { envelope: EnvelopeDetail; viewerId: string; hasCertificate: boolean };

export function EnvelopeView({ envelope, viewerId, hasCertificate }: Props) {
  const { message } = App.useApp();
  const router = useRouter();
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [verifiedSha, setVerifiedSha] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [refuseOpen, setRefuseOpen] = useState(false);
  const [refuseReason, setRefuseReason] = useState("");
  const myStep = envelope.signers.find((s) => s.userId === viewerId && s.status === "PENDING");
  const isOwner = envelope.createdById === viewerId;
  const current = envelope.versions.at(-1)!;
  const fileUrl = `/api/signing/${envelope.id}?version=${current.version}`;
  const status = ENVELOPE_STATUS_META[envelope.status];
  const onChange = useCallback((value: Placement | null) => setPlacement(value), []);
  const onVerified = useCallback((value: string | null) => setVerifiedSha(value), []);

  async function sign() {
    if (!placement || !verifiedSha) return;
    setBusy(true);
    const [result, error] = await signSigningStep({
      envelopeId: envelope.id,
      page: placement.page,
      rect: placement.rect,
      pin: myStep?.kind === "PERSON" ? pin : undefined,
      previewSha256: verifiedSha,
      accepted: true,
    });
    setBusy(false);
    setPin("");
    if (error) {
      message.error(error.message);
      if (error.code === "CONFLICT") router.refresh();
      return;
    }
    message.success(result.completed ? "Đã ký. Hồ sơ đã hoàn tất" : "Đã ký số thành công");
    router.refresh();
  }

  async function refuse() {
    setBusy(true);
    const [, error] = await refuseSigningStep({ envelopeId: envelope.id, reason: refuseReason });
    setBusy(false);
    if (error) return message.error(error.message);
    setRefuseOpen(false);
    message.success("Đã từ chối ký, hồ sơ được trả về người trình");
    router.refresh();
  }

  async function resubmit(file: File) {
    const data = new FormData();
    data.set("envelopeId", envelope.id);
    data.set("file", file);
    setBusy(true);
    const [, error] = await resubmitSigningEnvelope(data);
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã trình lại bản mới, quy trình ký bắt đầu lại từ đầu");
    router.refresh();
  }

  async function cancel() {
    const [, error] = await cancelSigningEnvelope({ envelopeId: envelope.id });
    if (error) return message.error(error.message);
    router.refresh();
  }

  const lastRefusal = [...envelope.events].reverse().find((e) => e.action === "REFUSED");
  const canSign = myStep && (myStep.kind === "ORGANIZATION" || hasCertificate);

  return (
    <>
      <PageHeader title={envelope.title} />
      <Space wrap className="!mb-4">
        <Tag color={status.color}>{status.label}</Tag>
        <Button icon={<FilePdfOutlined />} href={fileUrl} target="_blank">
          Mở PDF hiện tại (v{current.version})
        </Button>
        <Button icon={<DownloadOutlined />} href={`${fileUrl}&download=1`}>
          Tải PDF
        </Button>
        {envelope.hasAuditReport && (
          <Button icon={<DownloadOutlined />} href={`/api/signing/${envelope.id}?kind=audit`} target="_blank">
            Chứng nhận hoàn tất
          </Button>
        )}
        {isOwner && (envelope.status === "IN_PROGRESS" || envelope.status === "REFUSED") && (
          <Popconfirm title="Hủy hồ sơ trình ký này?" onConfirm={cancel}>
            <Button danger>Hủy trình ký</Button>
          </Popconfirm>
        )}
      </Space>

      {envelope.status === "REFUSED" && lastRefusal && (
        <Alert
          className="!mb-4"
          type="error"
          showIcon
          message={`${lastRefusal.actorName} từ chối ký lúc ${formatDateTime(lastRefusal.createdAt)}`}
          description={
            <Space orientation="vertical">
              <span>Lý do: {lastRefusal.note}</span>
              {isOwner && (
                <Upload
                  accept={SIGNING_ACCEPT}
                  showUploadList={false}
                  beforeUpload={(file) => {
                    resubmit(file);
                    return Upload.LIST_IGNORE;
                  }}
                >
                  <Button icon={<UploadOutlined />} loading={busy}>
                    Tải bản đã sửa và trình lại
                  </Button>
                </Upload>
              )}
            </Space>
          }
        />
      )}

      {myStep && envelope.status === "IN_PROGRESS" && (
        <Card title={myStep.kind === "ORGANIZATION" ? "Đóng dấu số của tổ chức" : "Đến lượt bạn ký"} className="!mb-6">
          {!canSign ? (
            <Alert
              type="warning"
              showIcon
              message="Bạn chưa kích hoạt chữ ký số"
              description={<a href="/workspace/profile">Vào Hồ sơ → Chữ ký số để đặt mã PIN</a>}
            />
          ) : (
            <div className="grid gap-6 xl:grid-cols-[auto_1fr]">
              <PdfPlacement
                fileUrl={fileUrl}
                expectedSha256={current.sha256}
                boxSize={myStep.kind === "ORGANIZATION" ? { width: 100, height: 100 } : { width: 190, height: 100 }}
                onChange={onChange}
                onVerified={onVerified}
              />
              <Space orientation="vertical" size="middle" className="max-w-md">
                <Descriptions column={1} size="small" bordered>
                  <Descriptions.Item label="Chức danh">{myStep.title}</Descriptions.Item>
                  <Descriptions.Item label="Hình thức">{MODE_LABELS[myStep.mode]}</Descriptions.Item>
                  <Descriptions.Item label="Phiên bản">v{current.version}</Descriptions.Item>
                  <Descriptions.Item label="SHA-256 bản sẽ ký">
                    <Typography.Text code className="break-all text-xs">
                      {current.sha256}
                    </Typography.Text>
                    {verifiedSha ? <Tag color="success">Khớp tệp đang xem</Tag> : <Tag>Đang kiểm tra</Tag>}
                  </Descriptions.Item>
                  <Descriptions.Item label="Vị trí">
                    {placement ? `Trang ${placement.page + 1}, x=${placement.rect[0]}, y=${placement.rect[1]}` : "Chưa đặt"}
                  </Descriptions.Item>
                </Descriptions>
                <Checkbox checked={accepted} onChange={(e) => setAccepted(e.target.checked)}>
                  {CONSENT_STATEMENT}
                </Checkbox>
                {myStep.kind === "PERSON" && (
                  <Input.Password
                    placeholder="Mã PIN ký số"
                    inputMode="numeric"
                    maxLength={8}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    autoComplete="off"
                  />
                )}
                <Space>
                  <Button
                    type="primary"
                    loading={busy}
                    disabled={!placement || !verifiedSha || !accepted || (myStep.kind === "PERSON" && pin.length < 6)}
                    onClick={sign}
                  >
                    {myStep.kind === "ORGANIZATION" ? "Đóng dấu số" : "Ký số"}
                  </Button>
                  <Button danger onClick={() => setRefuseOpen(true)}>
                    Từ chối ký
                  </Button>
                </Space>
                <Typography.Text type="secondary" className="text-xs">
                  Hệ thống lưu thời điểm ký, địa chỉ IP, trình duyệt, mã SHA-256 trước và sau khi ký cùng lời cam kết trên. Văn
                  bản đã ký không sửa được; mọi thay đổi phải tạo phiên bản mới và ký lại.
                </Typography.Text>
              </Space>
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Người ký">
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={envelope.signers}
            columns={[
              { title: "Bước", dataIndex: "stepOrder", width: 60 },
              {
                title: "Người ký",
                render: (_, s) => (
                  <Space orientation="vertical" size={0}>
                    <span>{s.name}</span>
                    <Typography.Text type="secondary" className="text-xs">
                      {s.title} · {s.kind === "ORGANIZATION" ? "Đóng dấu số" : MODE_LABELS[s.mode]}
                    </Typography.Text>
                  </Space>
                ),
              },
              {
                title: "Trạng thái",
                render: (_, s) => (
                  <Space orientation="vertical" size={0}>
                    <Tag color={SIGNER_STATUS_META[s.status].color}>{SIGNER_STATUS_META[s.status].label}</Tag>
                    {s.actedAt && <Typography.Text type="secondary" className="text-xs">{formatDateTime(s.actedAt)}</Typography.Text>}
                  </Space>
                ),
              },
            ]}
          />
        </Card>
        <Card title="Nhật ký">
          <Timeline
            items={envelope.events.map((e) => ({
              color: e.action === "REFUSED" || e.action === "CANCELLED" ? "red" : e.action === "COMPLETED" ? "green" : "blue",
              children: (
                <>
                  <Typography.Text strong>{EVENT_LABELS[e.action]}</Typography.Text> – {e.actorName}
                  <div className="text-xs text-gray-500">
                    {formatDateTime(e.createdAt)}
                    {e.version ? ` · v${e.version}` : ""}
                    {e.note ? ` · ${e.note}` : ""}
                  </div>
                </>
              ),
            }))}
          />
        </Card>
        <Card title="Phiên bản" className="min-w-0 lg:col-span-2">
          <Table
            size="small"
            rowKey="version"
            pagination={false}
            dataSource={envelope.versions}
            scroll={{ x: 800 }}
            columns={[
              { title: "Bản", dataIndex: "version", width: 60, render: (v: number) => `v${v}` },
              { title: "Tạo bởi", dataIndex: "createdByName" },
              { title: "Lúc", dataIndex: "createdAt", render: (d) => formatDateTime(d) },
              { title: "SHA-256", dataIndex: "sha256", render: (s: string) => <Typography.Text code copyable={{ text: s }}>{s.slice(0, 16)}…</Typography.Text> },
              {
                title: "Tệp",
                render: (_, v) => (
                  <Space>
                    <a href={`/api/signing/${envelope.id}?version=${v.version}`} target="_blank" rel="noreferrer">
                      PDF
                    </a>
                    {v.sourceFileName && (
                      <a href={`/api/signing/${envelope.id}?kind=source&version=${v.version}`}>Tệp gốc: {v.sourceFileName}</a>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        </Card>
      </div>

      <Modal
        title="Từ chối ký"
        open={refuseOpen}
        onCancel={() => setRefuseOpen(false)}
        onOk={refuse}
        okText="Từ chối"
        okButtonProps={{ danger: true, loading: busy, disabled: refuseReason.trim().length < 5 }}
      >
        <Input.TextArea
          rows={4}
          maxLength={1000}
          placeholder="Lý do (bắt buộc, tối thiểu 5 ký tự)"
          value={refuseReason}
          onChange={(e) => setRefuseReason(e.target.value)}
        />
      </Modal>
    </>
  );
}
