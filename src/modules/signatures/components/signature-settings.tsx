"use client";

import { DeleteOutlined, DownloadOutlined, SafetyCertificateOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Descriptions, Empty, Form, Image, Input, Modal, Space, Table, Tag, Typography, Upload } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import {
  activateCertificate,
  changePin,
  deleteOwnSignatureImage,
  uploadOwnSignatureImage,
} from "../signatures.action";
import { CERTIFICATE_STATUS_LABELS, PIN_HINT, PIN_PATTERN, SIGNATURE_IMAGE_MAX_BYTES } from "../signatures.constant";
import type { CertificateSummary } from "../signatures.query";

type OwnAuthorization = {
  id: string;
  scope: "ORGANIZATION_SEAL" | "SIGN_ON_BEHALF";
  grantorName: string;
  documentNumber: string;
  validFrom: Date;
  validTo: Date;
  status: "ACTIVE" | "REVOKED";
};

export type SignatureSettingsProps = {
  certificates: CertificateSummary[];
  imageDataUrl: string | null;
  profile: { title: string; isDeputy: boolean } | null;
  authorizations: OwnAuthorization[];
  rootConfigured: boolean;
};

const pinRules = [
  { required: true, message: "Vui lòng nhập mã PIN" },
  { pattern: PIN_PATTERN, message: PIN_HINT },
];

export function SignatureImageField({
  imageDataUrl,
  label,
  onUpload,
  onDelete,
}: {
  imageDataUrl: string | null;
  label: string;
  onUpload: (file: File) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}) {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Space orientation="vertical" className="w-full">
      <div
        className="flex h-36 items-center justify-center rounded border border-dashed border-gray-300"
        style={{ background: "repeating-conic-gradient(#f3f4f6 0% 25%, #fff 0% 50%) 0 0 / 16px 16px" }}
      >
        {imageDataUrl ? (
          <Image src={imageDataUrl} alt={label} preview={false} style={{ maxHeight: 128, objectFit: "contain" }} />
        ) : (
          <Typography.Text type="secondary">Chưa có {label.toLowerCase()}</Typography.Text>
        )}
      </div>
      <Space wrap>
        <Upload
          accept="image/png"
          showUploadList={false}
          beforeUpload={async (file) => {
            if (file.type !== "image/png") message.error("Chỉ nhận ảnh PNG nền trong suốt");
            else if (file.size > SIGNATURE_IMAGE_MAX_BYTES) message.error("Ảnh tối đa 512 KB");
            else {
              setBusy(true);
              await onUpload(file);
              setBusy(false);
            }
            return Upload.LIST_IGNORE;
          }}
        >
          <Button icon={<UploadOutlined />} loading={busy}>
            {imageDataUrl ? "Thay ảnh" : "Tải ảnh lên"}
          </Button>
        </Upload>
        {imageDataUrl && (
          <Button danger icon={<DeleteOutlined />} onClick={onDelete}>
            Xóa ảnh
          </Button>
        )}
      </Space>
      <Typography.Text type="secondary" className="text-xs">
        PNG nền trong suốt, tối đa 512 KB, mỗi chiều 50–2000 điểm ảnh. Theo NĐ 30/2020, ảnh chữ ký cá nhân màu xanh; ảnh
        dấu màu đỏ, đúng kích thước thực.
      </Typography.Text>
    </Space>
  );
}

export function SignatureSettings({ certificates, imageDataUrl, profile, authorizations, rootConfigured }: SignatureSettingsProps) {
  const { message } = App.useApp();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [activateForm] = Form.useForm<{ pin: string; confirm: string }>();
  const [pinForm] = Form.useForm<{ currentPin: string; newPin: string; confirm: string }>();
  const active = certificates.find((c) => c.status === "ACTIVE");

  async function activate({ pin }: { pin: string }) {
    setBusy(true);
    const [, error] = await activateCertificate({ pin });
    setBusy(false);
    if (error) return message.error(error.message);
    activateForm.resetFields();
    message.success("Đã cấp chứng thư số. Hãy ghi nhớ mã PIN: hệ thống không lưu và không khôi phục được PIN");
    router.refresh();
  }

  async function savePin(values: { currentPin: string; newPin: string }) {
    setBusy(true);
    const [, error] = await changePin(values);
    setBusy(false);
    if (error) return message.error(error.message);
    pinForm.resetFields();
    setPinOpen(false);
    message.success("Đã đổi mã PIN ký số");
    router.refresh();
  }

  async function upload(file: File) {
    const data = new FormData();
    data.set("file", file);
    const [, error] = await uploadOwnSignatureImage(data);
    if (error) {
      message.error(error.message);
      return false;
    }
    message.success("Đã cập nhật ảnh chữ ký");
    router.refresh();
    return true;
  }

  async function removeImage() {
    const [, error] = await deleteOwnSignatureImage();
    if (error) return message.error(error.message);
    router.refresh();
  }

  const confirmRule = (field: string) => ({ getFieldValue }: { getFieldValue: (name: string) => unknown }) => ({
    validator: (_: unknown, value: string) =>
      !value || value === getFieldValue(field) ? Promise.resolve() : Promise.reject(new Error("PIN nhập lại không khớp")),
  });

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Card
        title={
          <Space>
            <SafetyCertificateOutlined />
            Chữ ký số
          </Space>
        }
        extra={
          <Button type="link" icon={<DownloadOutlined />} href="/api/signatures/root-ca" disabled={!rootConfigured}>
            Tải Root CA
          </Button>
        }
      >
        {!rootConfigured && (
          <Alert type="warning" showIcon className="!mb-4" message="Máy chủ chưa khởi tạo Root CA nên chưa cấp được chứng thư số." />
        )}
        {active ? (
          <>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Chủ thể">{active.subject}</Descriptions.Item>
              <Descriptions.Item label="Số serial">
                <Typography.Text code copyable>
                  {active.serialNumber}
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Hiệu lực">
                {formatDate(active.notBefore)} – {formatDate(active.notAfter)}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                <Tag color="success">{CERTIFICATE_STATUS_LABELS.ACTIVE}</Tag>
                {active.lockedUntil && new Date(active.lockedUntil) > new Date() && (
                  <Tag color="error">Khóa ký đến {formatDateTime(active.lockedUntil)}</Tag>
                )}
              </Descriptions.Item>
            </Descriptions>
            <Space wrap className="mt-3">
              <Button icon={<DownloadOutlined />} href={`/api/signatures/certificates/${active.id}`}>
                Tải chứng thư (.cer)
              </Button>
              <Button onClick={() => setPinOpen(true)}>Đổi mã PIN</Button>
            </Space>
            <Alert
              className="!mt-4"
              type="info"
              showIcon
              message="Quên PIN?"
              description="Hệ thống không lưu PIN. Liên hệ quản trị viên thu hồi chứng thư hiện tại rồi kích hoạt chứng thư mới. Văn bản đã ký trước khi thu hồi vẫn hợp lệ."
            />
          </>
        ) : (
          <Form form={activateForm} layout="vertical" requiredMark={false} onFinish={activate} disabled={!rootConfigured}>
            <Typography.Paragraph type="secondary">
              Đặt mã PIN để hệ thống tạo cặp khóa và cấp chứng thư số nội bộ cho bạn. Khóa bí mật được mã hóa bằng PIN; mỗi lần ký
              bạn phải nhập PIN. Nhập sai 5 lần sẽ bị khóa ký 15 phút.
            </Typography.Paragraph>
            <Form.Item name="pin" label="Mã PIN" extra={PIN_HINT} rules={pinRules}>
              <Input.Password inputMode="numeric" autoComplete="new-password" maxLength={8} />
            </Form.Item>
            <Form.Item
              name="confirm"
              label="Nhập lại mã PIN"
              dependencies={["pin"]}
              rules={[{ required: true, message: "Vui lòng nhập lại PIN" }, confirmRule("pin")]}
            >
              <Input.Password inputMode="numeric" autoComplete="new-password" maxLength={8} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={busy}>
              Kích hoạt chữ ký số
            </Button>
          </Form>
        )}
      </Card>

      <Card title="Ảnh chữ ký">
        <SignatureImageField imageDataUrl={imageDataUrl} label="Ảnh chữ ký" onUpload={upload} onDelete={removeImage} />
      </Card>

      <Card title="Chức danh ký và ủy quyền">
        <Descriptions column={1} size="small">
          <Descriptions.Item label="Chức danh trên chữ ký">{profile?.title ?? "Chưa khai báo (liên hệ quản trị viên)"}</Descriptions.Item>
          <Descriptions.Item label="Được ký KT. (cấp phó)">{profile?.isDeputy ? "Có" : "Không"}</Descriptions.Item>
        </Descriptions>
        {authorizations.length ? (
          <Table
            className="mt-3"
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={authorizations}
            columns={[
              { title: "Số văn bản", dataIndex: "documentNumber" },
              { title: "Người ủy quyền", dataIndex: "grantorName" },
              { title: "Phạm vi", dataIndex: "scope", render: (s) => (s === "ORGANIZATION_SEAL" ? "Đóng dấu số tổ chức" : "Ký thay (TUQ./TL.)") },
              { title: "Hiệu lực", render: (_, r) => `${formatDate(r.validFrom)} – ${formatDate(r.validTo)}` },
              { title: "", dataIndex: "status", render: (s) => <Tag color={s === "ACTIVE" ? "success" : "default"}>{s === "ACTIVE" ? "Hiệu lực" : "Đã thu hồi"}</Tag> },
            ]}
          />
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Bạn chưa được ủy quyền ký" />
        )}
      </Card>

      <Card title="Lịch sử chứng thư">
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={certificates}
          locale={{ emptyText: "Chưa có chứng thư" }}
          columns={[
            { title: "Serial", dataIndex: "serialNumber", render: (s: string) => <Typography.Text code>{s.slice(0, 12)}…</Typography.Text> },
            { title: "Cấp ngày", dataIndex: "createdAt", render: (d) => formatDate(d) },
            {
              title: "Trạng thái",
              dataIndex: "status",
              render: (s: "ACTIVE" | "REVOKED", r) => (
                <Space orientation="vertical" size={0}>
                  <Tag color={s === "ACTIVE" ? "success" : "default"}>{CERTIFICATE_STATUS_LABELS[s]}</Tag>
                  {r.revokedReason && <Typography.Text type="secondary" className="text-xs">{r.revokedReason}</Typography.Text>}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal title="Đổi mã PIN ký số" open={pinOpen} onCancel={() => setPinOpen(false)} footer={null} destroyOnHidden>
        <Form form={pinForm} layout="vertical" requiredMark={false} onFinish={savePin}>
          <Form.Item name="currentPin" label="PIN hiện tại" rules={[{ required: true, message: "Vui lòng nhập PIN hiện tại" }]}>
            <Input.Password inputMode="numeric" autoComplete="current-password" maxLength={8} />
          </Form.Item>
          <Form.Item name="newPin" label="PIN mới" extra={PIN_HINT} rules={pinRules}>
            <Input.Password inputMode="numeric" autoComplete="new-password" maxLength={8} />
          </Form.Item>
          <Form.Item
            name="confirm"
            label="Nhập lại PIN mới"
            dependencies={["newPin"]}
            rules={[{ required: true, message: "Vui lòng nhập lại PIN" }, confirmRule("newPin")]}
          >
            <Input.Password inputMode="numeric" autoComplete="new-password" maxLength={8} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>
            Đổi PIN
          </Button>
        </Form>
      </Modal>
    </div>
  );
}
