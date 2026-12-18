"use client";

import { DownloadOutlined, PlusOutlined, ReloadOutlined, UploadOutlined } from "@ant-design/icons";
import {
  Alert,
  App,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
} from "antd";
import type { Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { UserOption } from "@/modules/users/users.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import {
  createSigningAuthorization,
  deleteOrganizationSeal,
  reissueOrganizationCertificate,
  revokeSigningAuthorization,
  revokeSigningCertificate,
  saveSigningProfile,
  setOrganizationLegalRepresentative,
  uploadOrganizationSeal,
} from "../signatures.action";
import { CERTIFICATE_KIND_LABELS, CERTIFICATE_STATUS_LABELS } from "../signatures.constant";
import type { AdminCertificateRow, AuthorizationRow, SignerProfileRow } from "../signatures.query";
import { SignatureImageField } from "./signature-settings";

type Props = {
  certificates: AdminCertificateRow[];
  legalRepresentative: { userId: string; name: string; title: string } | null;
  sealDataUrl: string | null;
  authorizations: AuthorizationRow[];
  profiles: SignerProfileRow[];
  users: UserOption[];
  rootConfigured: boolean;
};

const SCOPE_LABELS = { ORGANIZATION_SEAL: "Đóng dấu số tổ chức", SIGN_ON_BEHALF: "Ký thay (TUQ./TL.)" } as const;

type RevokeTarget = { kind: "certificate" | "authorization"; id: string; label: string };
type AuthorizationValues = {
  grantorId: string;
  granteeId: string;
  scope: keyof typeof SCOPE_LABELS;
  range: [Dayjs, Dayjs];
  documentNumber: string;
  file?: { originFileObj?: File }[];
};

export function SignaturesAdmin({ certificates, legalRepresentative, sealDataUrl, authorizations, profiles, users, rootConfigured }: Props) {
  const { message } = App.useApp();
  const router = useRouter();
  const [revokeTarget, setRevokeTarget] = useState<RevokeTarget | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authForm] = Form.useForm<AuthorizationValues>();
  const [repForm] = Form.useForm<{ userId: string; title: string }>();
  const [profileForm] = Form.useForm<{ userId: string; title: string; isDeputy: boolean }>();
  const userOptions = users.map((u) => ({ value: u.id, label: `${u.name} (${u.employeeCode})` }));

  async function run<T>(promise: Promise<readonly [T, null] | readonly [null, { message: string }]>, success: string) {
    setBusy(true);
    const [, error] = await promise;
    setBusy(false);
    if (error) {
      message.error(error.message);
      return false;
    }
    message.success(success);
    router.refresh();
    return true;
  }

  async function confirmRevoke() {
    if (!revokeTarget) return;
    const ok =
      revokeTarget.kind === "certificate"
        ? await run(revokeSigningCertificate({ certificateId: revokeTarget.id, reason }), "Đã thu hồi chứng thư")
        : await run(revokeSigningAuthorization({ authorizationId: revokeTarget.id, reason }), "Đã thu hồi ủy quyền");
    if (ok) {
      setRevokeTarget(null);
      setReason("");
    }
  }

  async function createAuthorization() {
    const values = await authForm.validateFields();
    const data = new FormData();
    data.set("grantorId", values.grantorId);
    data.set("granteeId", values.granteeId);
    data.set("scope", values.scope);
    data.set("validFrom", values.range[0].startOf("day").toISOString());
    data.set("validTo", values.range[1].endOf("day").toISOString());
    data.set("documentNumber", values.documentNumber);
    const file = values.file?.[0]?.originFileObj;
    if (file) data.set("file", file);
    if (await run(createSigningAuthorization(data), "Đã ghi nhận văn bản ủy quyền")) {
      setAuthOpen(false);
      authForm.resetFields();
    }
  }

  async function uploadSeal(file: File) {
    const data = new FormData();
    data.set("file", file);
    return run(uploadOrganizationSeal(data), "Đã cập nhật ảnh con dấu");
  }

  const certificatesTab = (
    <Card
      extra={
        <Popconfirm
          title="Cấp lại chứng thư tổ chức?"
          description="Chứng thư cũ bị thu hồi; văn bản đã ký trước đó vẫn hợp lệ."
          onConfirm={() => run(reissueOrganizationCertificate(), "Đã cấp lại chứng thư tổ chức")}
        >
          <Button icon={<ReloadOutlined />} disabled={!rootConfigured}>
            Cấp lại chứng thư tổ chức
          </Button>
        </Popconfirm>
      }
    >
      <Table
        size="small"
        rowKey="id"
        dataSource={certificates}
        scroll={{ x: 900 }}
        columns={[
          {
            title: "Chủ thể",
            render: (_, r) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>{r.kind === "ORGANIZATION" ? r.subject.split(",")[0].slice(3) : r.userName}</Typography.Text>
                <Typography.Text type="secondary" className="text-xs">
                  {r.kind === "ORGANIZATION" ? r.subject : `${r.userEmail} · ${r.departmentName ?? ""}`}
                </Typography.Text>
              </Space>
            ),
          },
          { title: "Loại", dataIndex: "kind", render: (k: keyof typeof CERTIFICATE_KIND_LABELS) => CERTIFICATE_KIND_LABELS[k] },
          { title: "Serial", dataIndex: "serialNumber", render: (s: string) => <Typography.Text code copyable={{ text: s }}>{s.slice(0, 10)}…</Typography.Text> },
          { title: "Hiệu lực đến", dataIndex: "notAfter", render: (d) => formatDate(d) },
          {
            title: "Trạng thái",
            render: (_, r) => (
              <Space orientation="vertical" size={0}>
                <Tag color={r.status === "ACTIVE" ? "success" : "default"}>{CERTIFICATE_STATUS_LABELS[r.status]}</Tag>
                {r.revokedAt && (
                  <Typography.Text type="secondary" className="text-xs">
                    {formatDateTime(r.revokedAt)}: {r.revokedReason}
                  </Typography.Text>
                )}
              </Space>
            ),
          },
          {
            title: "",
            render: (_, r) => (
              <Space>
                <Button size="small" icon={<DownloadOutlined />} href={`/api/signatures/certificates/${r.id}`} />
                {r.status === "ACTIVE" && (
                  <Button
                    size="small"
                    danger
                    onClick={() => setRevokeTarget({ kind: "certificate", id: r.id, label: `chứng thư ${r.serialNumber}` })}
                  >
                    Thu hồi
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
    </Card>
  );

  const organizationTab = (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Người đại diện theo pháp luật">
        {legalRepresentative ? (
          <Descriptions column={1} size="small" className="!mb-4">
            <Descriptions.Item label="Hiện tại">
              {legalRepresentative.name} – {legalRepresentative.title}
            </Descriptions.Item>
          </Descriptions>
        ) : (
          <Alert className="!mb-4" type="warning" showIcon message="Chưa khai báo: chưa ai được ký số tổ chức (đóng dấu số)." />
        )}
        <Form
          form={repForm}
          layout="vertical"
          requiredMark={false}
          onFinish={(values) =>
            run(setOrganizationLegalRepresentative(values), "Đã cập nhật người đại diện và cấp lại chứng thư tổ chức").then(
              (ok) => ok && repForm.resetFields(),
            )
          }
        >
          <Form.Item name="userId" label="Người đại diện" rules={[{ required: true, message: "Vui lòng chọn người" }]}>
            <Select showSearch optionFilterProp="label" options={userOptions} />
          </Form.Item>
          <Form.Item name="title" label="Chức vụ" rules={[{ required: true, message: "Vui lòng nhập chức vụ" }]}>
            <Input placeholder="Giám đốc" maxLength={100} />
          </Form.Item>
          <Typography.Paragraph type="secondary" className="text-xs">
            Thay người đại diện sẽ cấp lại chứng thư tổ chức để chứng thư ghi đúng người đại diện; ủy quyền đóng dấu do người
            cũ cấp hết tác dụng.
          </Typography.Paragraph>
          <Button type="primary" htmlType="submit" loading={busy}>
            Lưu
          </Button>
        </Form>
      </Card>
      <Card title="Ảnh con dấu (chữ ký số tổ chức)">
        <SignatureImageField
          imageDataUrl={sealDataUrl}
          label="Ảnh con dấu"
          onUpload={uploadSeal}
          onDelete={() => run(deleteOrganizationSeal(), "Đã xóa ảnh con dấu")}
        />
      </Card>
    </div>
  );

  const authorizationsTab = (
    <Card
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setAuthOpen(true)}>
          Ghi nhận ủy quyền
        </Button>
      }
    >
      <Table
        size="small"
        rowKey="id"
        dataSource={authorizations}
        scroll={{ x: 900 }}
        columns={[
          {
            title: "Số văn bản",
            render: (_, r) =>
              r.hasDocument ? (
                <a href={`/api/signatures/authorizations/${r.id}`} target="_blank" rel="noreferrer">
                  {r.documentNumber}
                </a>
              ) : (
                r.documentNumber
              ),
          },
          { title: "Người ủy quyền", dataIndex: "grantorName" },
          { title: "Người được ủy quyền", dataIndex: "granteeName" },
          { title: "Phạm vi", dataIndex: "scope", render: (s: keyof typeof SCOPE_LABELS) => SCOPE_LABELS[s] },
          { title: "Hiệu lực", render: (_, r) => `${formatDate(r.validFrom)} – ${formatDate(r.validTo)}` },
          {
            title: "Trạng thái",
            render: (_, r) =>
              r.status === "REVOKED" ? (
                <Tag>Đã thu hồi</Tag>
              ) : new Date(r.validTo) < new Date() ? (
                <Tag>Hết hạn</Tag>
              ) : (
                <Tag color="success">Hiệu lực</Tag>
              ),
          },
          {
            title: "",
            render: (_, r) =>
              r.status === "ACTIVE" && (
                <Button
                  size="small"
                  danger
                  onClick={() => setRevokeTarget({ kind: "authorization", id: r.id, label: `ủy quyền ${r.documentNumber}` })}
                >
                  Thu hồi
                </Button>
              ),
          },
        ]}
      />
    </Card>
  );

  const profilesTab = (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Card title="Khai báo chức danh ký" className="lg:col-span-1">
        <Form
          form={profileForm}
          layout="vertical"
          requiredMark={false}
          initialValues={{ isDeputy: false }}
          onFinish={(values) => run(saveSigningProfile(values), "Đã lưu chức danh ký").then((ok) => ok && profileForm.resetFields())}
        >
          <Form.Item name="userId" label="Người dùng" rules={[{ required: true, message: "Vui lòng chọn người" }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={userOptions}
              onChange={(id) => {
                const existing = profiles.find((p) => p.userId === id);
                profileForm.setFieldsValue({ title: existing?.title ?? "", isDeputy: existing?.isDeputy ?? false });
              }}
            />
          </Form.Item>
          <Form.Item name="title" label="Chức danh in trên chữ ký" rules={[{ required: true, message: "Vui lòng nhập chức danh" }]}>
            <Input maxLength={100} placeholder="Phó Giám đốc" />
          </Form.Item>
          <Form.Item name="isDeputy" label="Cấp phó được ký thay (KT.)" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>
            Lưu
          </Button>
        </Form>
      </Card>
      <Card className="lg:col-span-2">
        <Table
          size="small"
          rowKey="userId"
          dataSource={profiles}
          columns={[
            { title: "Người dùng", render: (_, r) => `${r.name} (${r.email})` },
            { title: "Chức danh", dataIndex: "title" },
            { title: "Ký KT.", dataIndex: "isDeputy", render: (v: boolean) => (v ? <Tag color="blue">Có</Tag> : "—") },
          ]}
        />
      </Card>
    </div>
  );

  return (
    <>
      <PageHeader title="Chữ ký số" />
      {!rootConfigured && (
        <Alert
          className="!mb-4"
          type="error"
          showIcon
          message="Chưa khởi tạo Root CA"
          description="Chạy: npx tsx --env-file=.env scripts/ca-init.ts (cần DEFEAT_SIGNING_SECRET)."
        />
      )}
      <Space className="!mb-4">
        <Button icon={<DownloadOutlined />} href="/api/signatures/root-ca" disabled={!rootConfigured}>
          Tải chứng thư Root CA
        </Button>
      </Space>
      <Tabs
        items={[
          { key: "certificates", label: "Chứng thư số", children: certificatesTab },
          { key: "organization", label: "Đại diện pháp luật & con dấu", children: organizationTab },
          { key: "authorizations", label: "Văn bản ủy quyền", children: authorizationsTab },
          { key: "profiles", label: "Chức danh ký", children: profilesTab },
        ]}
      />

      <Modal
        title={`Thu hồi ${revokeTarget?.label ?? ""}`}
        open={Boolean(revokeTarget)}
        onCancel={() => setRevokeTarget(null)}
        onOk={confirmRevoke}
        okText="Thu hồi"
        okButtonProps={{ danger: true, loading: busy, disabled: reason.trim().length < 5 }}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          Chữ ký tạo trước thời điểm thu hồi vẫn hợp lệ; sau thời điểm này không ký được bằng chứng thư/ủy quyền này nữa.
        </Typography.Paragraph>
        <Input.TextArea rows={3} maxLength={300} placeholder="Lý do (tối thiểu 5 ký tự)" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>

      <Modal
        title="Ghi nhận văn bản ủy quyền ký"
        open={authOpen}
        onCancel={() => setAuthOpen(false)}
        onOk={createAuthorization}
        okText="Lưu"
        okButtonProps={{ loading: busy }}
        destroyOnHidden
      >
        <Form form={authForm} layout="vertical" requiredMark={false} initialValues={{ scope: "SIGN_ON_BEHALF" }}>
          <Form.Item name="scope" label="Phạm vi" rules={[{ required: true }]}>
            <Select options={Object.entries(SCOPE_LABELS).map(([value, label]) => ({ value, label }))} />
          </Form.Item>
          <Form.Item
            name="grantorId"
            label="Người ủy quyền"
            extra="Ủy quyền đóng dấu số chỉ do người đại diện theo pháp luật cấp"
            rules={[{ required: true, message: "Vui lòng chọn người ủy quyền" }]}
          >
            <Select showSearch optionFilterProp="label" options={userOptions} />
          </Form.Item>
          <Form.Item name="granteeId" label="Người được ủy quyền" rules={[{ required: true, message: "Vui lòng chọn người được ủy quyền" }]}>
            <Select showSearch optionFilterProp="label" options={userOptions} />
          </Form.Item>
          <Form.Item name="range" label="Thời hạn" rules={[{ required: true, message: "Vui lòng chọn thời hạn" }]}>
            <DatePicker.RangePicker className="w-full" format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="documentNumber" label="Số văn bản ủy quyền" rules={[{ required: true, message: "Vui lòng nhập số văn bản" }]}>
            <Input maxLength={50} placeholder="05/GUQ-OMF" />
          </Form.Item>
          <Form.Item
            name="file"
            label="Bản scan/bản ký số (PDF)"
            valuePropName="fileList"
            getValueFromEvent={(e) => e?.fileList?.slice(-1)}
          >
            <Upload accept="application/pdf" beforeUpload={() => false} maxCount={1}>
              <Button icon={<UploadOutlined />}>Chọn tệp</Button>
            </Upload>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
