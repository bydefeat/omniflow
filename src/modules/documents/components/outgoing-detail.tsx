"use client";

import { DownloadOutlined, FilePdfOutlined, PrinterOutlined, UploadOutlined } from "@ant-design/icons";
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Table,
  Tag,
  Timeline,
  Typography,
  Upload,
} from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDateTime } from "@/shared/libs/format.lib";

import {
  answerConsultation,
  consultOutgoing,
  initialContent,
  initialFormat,
  issueOutgoing,
  recallOutgoing,
  returnOutgoing,
  signOutgoing,
  submitOutgoing,
  uploadOutgoingFile,
} from "../documents.action";
import { DOCUMENT_EVENT_LABELS, DOCUMENT_KIND_META, OUTGOING_STATUS_META, SIGN_MODE_META, URGENCY_META } from "../documents.constant";
import type { OutgoingDetail as Detail, RegisterRow } from "../documents.query";
import { RESPONSIBILITY_TEXT } from "../documents.validation";

type Props = {
  detail: Detail;
  me: { id: string; clerk: boolean; canIssue: boolean };
  registers: RegisterRow[];
  people: { id: string; name: string }[];
};

type ActionResult = readonly [unknown, { message: string } | null];

function useRun() {
  const router = useRouter();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    async run(action: () => Promise<ActionResult>, success: string) {
      setBusy(true);
      const [, error] = await action();
      setBusy(false);
      if (error) {
        message.error(error.message);
        return false;
      }
      message.success(success);
      router.refresh();
      return true;
    },
  };
}

function ReasonButton({ label, title, danger, onSubmit }: { label: string; title: string; danger?: boolean; onSubmit: (reason: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();
  return (
    <>
      <Button danger={danger} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal
        open={open}
        title={title}
        okText={label}
        cancelText="Đóng"
        onCancel={() => setOpen(false)}
        onOk={async () => {
          const { reason } = await form.validateFields();
          if (await onSubmit(reason)) {
            form.resetFields();
            setOpen(false);
          }
        }}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="reason" label="Lý do" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập lý do" }]}>
            <Input.TextArea autoSize={{ minRows: 3 }} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}

function ResponsibilityCheck({ pdfHref, sha256, version, checked, onChange }: { pdfHref: string; sha256: string; version: number; checked: boolean; onChange: (v: boolean) => void }) {
  const [opened, setOpened] = useState(false);
  return (
    <div className="space-y-3">
      <Alert
        type="info"
        showIcon
        title={`Bản sẽ ký: phiên bản ${version}`}
        description={
          <div className="space-y-2">
            <div>
              <a href={pdfHref} target="_blank" rel="noreferrer" onClick={() => setOpened(true)}>
                <FilePdfOutlined /> Mở toàn bộ văn bản PDF sẽ ký
              </a>
            </div>
            <div className="break-all font-mono text-xs">SHA-256: {sha256}</div>
          </div>
        }
      />
      <Checkbox checked={checked} disabled={!opened} onChange={(e) => onChange(e.target.checked)}>
        {RESPONSIBILITY_TEXT}
      </Checkbox>
      {!opened && <Typography.Text type="secondary" className="block text-xs">Hãy mở và đọc văn bản trước khi xác nhận.</Typography.Text>}
    </div>
  );
}

export function OutgoingDetailView({ detail, me, registers, people }: Props) {
  const { doc } = detail;
  const { busy, run } = useRun();
  const [signOpen, setSignOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [consultOpen, setConsultOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [pin, setPin] = useState("");
  const [registerId, setRegisterId] = useState(registers[0]?.id);
  const [consultForm] = Form.useForm<{ consulteeIds: string[]; question: string }>();
  const meta = DOCUMENT_KIND_META[doc.kind];
  const latest = detail.versions[0];
  const pdfHref = (version?: number, extra: Record<string, string> = {}) => {
    const query = new URLSearchParams({ ...(version ? { version: String(version) } : {}), ...extra }).toString();
    return `/api/documents/${doc.id}/pdf${query ? `?${query}` : ""}`;
  };
  const isDrafter = doc.drafterId === me.id;
  const pendingForMe = detail.consultations.filter((c) => c.consulteeId === me.id && !c.answeredAt);
  const canConsult = ["DRAFT", "REVIEWING", "FORMAT_CHECK"].includes(doc.status) && (isDrafter || doc.reviewerId === me.id || me.clerk);

  async function upload(file: File) {
    const data = new FormData();
    data.set("id", doc.id);
    data.set("file", file);
    await run(() => uploadOutgoingFile(data), "Đã tải lên và tạo phiên bản mới");
  }

  const actions = (
    <>
      {doc.status === "DRAFT" && isDrafter && (
        <>
          {!doc.uploaded && (
            <Link href={`/workspace/documents/outgoing/${doc.id}/edit`}>
              <Button>Sửa dự thảo</Button>
            </Link>
          )}
          <Upload accept=".pdf,.doc,.docx" showUploadList={false} beforeUpload={(file) => (upload(file), false)}>
            <Button icon={<UploadOutlined />} loading={busy}>
              Tải lên bản Word/PDF
            </Button>
          </Upload>
          <Popconfirm title="Trình lãnh đạo đơn vị ký nháy?" okText="Trình" cancelText="Không" onConfirm={() => run(() => submitOutgoing({ id: doc.id }), "Đã trình ký nháy")}>
            <Button type="primary" loading={busy}>
              Trình ký nháy
            </Button>
          </Popconfirm>
        </>
      )}
      {doc.status === "REVIEWING" && doc.reviewerId === me.id && (
        <>
          <Popconfirm title="Ký nháy xác nhận nội dung dự thảo?" okText="Ký nháy" cancelText="Không" onConfirm={() => run(() => initialContent({ id: doc.id }), "Đã ký nháy nội dung")}>
            <Button type="primary" loading={busy}>
              Ký nháy nội dung
            </Button>
          </Popconfirm>
          <ReasonButton label="Trả lại" title="Trả lại dự thảo cho người soạn" onSubmit={(reason) => run(() => returnOutgoing({ id: doc.id, reason }), "Đã trả lại dự thảo")} />
        </>
      )}
      {doc.status === "FORMAT_CHECK" && me.clerk && (
        <>
          <Popconfirm title="Xác nhận thể thức đúng NĐ 30/2020 và trình ký?" okText="Ký nháy thể thức" cancelText="Không" onConfirm={() => run(() => initialFormat({ id: doc.id }), "Đã ký nháy thể thức, trình ký")}>
            <Button type="primary" loading={busy}>
              Ký nháy thể thức
            </Button>
          </Popconfirm>
          <ReasonButton label="Trả lại" title="Trả lại dự thảo (sai thể thức)" onSubmit={(reason) => run(() => returnOutgoing({ id: doc.id, reason }), "Đã trả lại dự thảo")} />
        </>
      )}
      {doc.status === "SIGNING" && doc.signerId === me.id && (
        <>
          <Button type="primary" onClick={() => setSignOpen(true)}>
            Ký số
          </Button>
          <ReasonButton label="Trả lại" title="Trả lại dự thảo trước khi ký" onSubmit={(reason) => run(() => returnOutgoing({ id: doc.id, reason }), "Đã trả lại dự thảo")} />
        </>
      )}
      {doc.status === "SIGNED" && me.canIssue && (
        <Button type="primary" onClick={() => setIssueOpen(true)}>
          Cấp số và phát hành
        </Button>
      )}
      {(doc.status === "ISSUED" || doc.status === "RECALLED") && (isDrafter || me.clerk) && (
        <Link href={`/workspace/documents/outgoing/new?corrects=${doc.id}`}>
          <Button>Soạn văn bản đính chính, thay thế</Button>
        </Link>
      )}
      {doc.status === "ISSUED" && me.clerk && (
        <ReasonButton danger label="Thu hồi" title="Thu hồi văn bản đã ban hành" onSubmit={(reason) => run(() => recallOutgoing({ id: doc.id, reason }), "Đã thu hồi văn bản")} />
      )}
      {canConsult && <Button onClick={() => setConsultOpen(true)}>Xin ý kiến</Button>}
    </>
  );

  return (
    <>
      <PageHeader
        backHref="/workspace/documents/outgoing"
        title={
          <span>
            {meta.label} {doc.symbol ?? "(chưa cấp số)"}{" "}
            <Tag color={OUTGOING_STATUS_META[doc.status].color}>{OUTGOING_STATUS_META[doc.status].label}</Tag>
            {URGENCY_META[doc.urgency].stamp && <Tag color={URGENCY_META[doc.urgency].color}>{URGENCY_META[doc.urgency].label}</Tag>}
          </span>
        }
        subtitle={doc.subject}
        extra={
          latest && (
            <>
              <a href={pdfHref(undefined)} target="_blank" rel="noreferrer">
                <Button icon={<FilePdfOutlined />}>Xem PDF</Button>
              </a>
              <a href={pdfHref(undefined, { print: "1" })} target="_blank" rel="noreferrer">
                <Button icon={<PrinterOutlined />}>In</Button>
              </a>
            </>
          )
        }
      />

      <div className="space-y-4">
        {doc.status === "RECALLED" && <Alert type="error" showIcon title={`Đã thu hồi lúc ${formatDateTime(doc.recalledAt)}`} description={doc.recallReason} />}
        {detail.correctedBy.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title="Văn bản này đã có văn bản đính chính, thay thế"
            description={detail.correctedBy.map((c) => (
              <div key={c.id}>
                <Link href={`/workspace/documents/outgoing/${c.id}`}>{c.symbol ?? "Dự thảo"}</Link> – {c.subject}
              </div>
            ))}
          />
        )}
        {pendingForMe.map((c) => (
          <Card key={c.id} size="small" title={`${c.askedByName} xin ý kiến của bạn`}>
            <p className="mb-2">{c.question}</p>
            <Form
              layout="inline"
              onFinish={({ answer }: { answer: string }) => run(() => answerConsultation({ consultationId: c.id, answer }), "Đã gửi ý kiến")}
            >
              <Form.Item name="answer" className="!mb-2 min-w-72 flex-1" rules={[{ required: true, whitespace: true, message: "Nhập ý kiến" }]}>
                <Input.TextArea autoSize maxLength={2000} />
              </Form.Item>
              <Button htmlType="submit" type="primary" loading={busy}>
                Gửi ý kiến
              </Button>
            </Form>
          </Card>
        ))}

        <Card size="small">
          <div className="flex flex-wrap gap-2">{actions}</div>
        </Card>

        <Card title="Thông tin">
          <Descriptions size="small" column={{ xs: 1, md: 2 }}>
            <Descriptions.Item label="Loại, mẫu">{`${meta.label} – ${meta.template} NĐ 30/2020`}</Descriptions.Item>
            <Descriptions.Item label="Mã tra cứu">
              <Link href={`/verify/${doc.verifyCode}`} target="_blank">
                {doc.verifyCode}
              </Link>
            </Descriptions.Item>
            <Descriptions.Item label="Đơn vị soạn">{detail.departmentName}</Descriptions.Item>
            <Descriptions.Item label="Người soạn">{detail.drafterName}</Descriptions.Item>
            <Descriptions.Item label="Lãnh đạo đơn vị">
              {detail.reviewerName ?? "—"}
              {doc.contentInitialedAt && ` (ký nháy ${formatDateTime(doc.contentInitialedAt)})`}
            </Descriptions.Item>
            <Descriptions.Item label="Thể thức">{doc.formatInitialedAt ? `Văn thư ký nháy ${formatDateTime(doc.formatInitialedAt)}` : ["SIGNED", "ISSUED"].includes(doc.status) ? "Không qua bước ký nháy thể thức" : "Chưa kiểm tra"}</Descriptions.Item>
            <Descriptions.Item label="Người ký">
              {`${SIGN_MODE_META[doc.signMode].prefix ? `${SIGN_MODE_META[doc.signMode].prefix} ${doc.authorityTitle} – ` : ""}${doc.signerTitle} ${detail.signerName}`}
              {doc.signedAt && ` (ký ${formatDateTime(doc.signedAt)})`}
            </Descriptions.Item>
            <Descriptions.Item label="Sổ, ngày ban hành">{doc.issuedAt ? `${detail.registerName} – ${formatDateTime(doc.issuedAt)}` : "—"}</Descriptions.Item>
            {doc.recipients.length > 0 && <Descriptions.Item label="Kính gửi">{doc.recipients.join("; ")}</Descriptions.Item>}
            <Descriptions.Item label="Nơi nhận">{[...doc.receivers, "Lưu: VT"].map((r) => r.replace(/[;.]+$/, "")).join("; ")}</Descriptions.Item>
            <Descriptions.Item label="Phát hành nội bộ">
              {detail.distributions.length ? detail.distributions.map((d) => d.departmentName ?? d.userName).join("; ") : "—"}
            </Descriptions.Item>
            {detail.requestCode && (
              <Descriptions.Item label="Sinh từ đơn">
                <Link href={`/workspace/requests/${doc.requestId}`}>{detail.requestCode}</Link>
              </Descriptions.Item>
            )}
            {detail.replyTo && (
              <Descriptions.Item label="Trả lời văn bản đến">
                <Link href={`/workspace/documents/incoming/${detail.replyTo.id}`}>{`Số đến ${detail.replyTo.arrivalNumber} – ${detail.replyTo.originalSymbol} (${detail.replyTo.senderName})`}</Link>
              </Descriptions.Item>
            )}
            {detail.corrects && (
              <Descriptions.Item label="Đính chính, thay thế">
                <Link href={`/workspace/documents/outgoing/${detail.corrects.id}`}>{detail.corrects.symbol}</Link>
              </Descriptions.Item>
            )}
          </Descriptions>
        </Card>

        <Card title="Phiên bản (bất biến, mỗi lần sửa hoặc ký là một phiên bản mới)">
          <Table
            rowKey="version"
            size="small"
            pagination={false}
            dataSource={detail.versions}
            scroll={{ x: 900 }}
            columns={[
              { title: "Bản", dataIndex: "version", width: 60 },
              {
                title: "Nội dung",
                dataIndex: "label",
                render: (label: string, row) => (
                  <span>
                    {label} {row.signed && <Tag color="green">Đã ký số</Tag>}
                  </span>
                ),
              },
              { title: "Người tạo", dataIndex: "createdByName", width: 160 },
              { title: "Thời điểm", dataIndex: "createdAt", width: 140, render: (d: Date) => formatDateTime(d) },
              { title: "SHA-256", dataIndex: "sha256", width: 200, render: (s: string) => <Typography.Text code copyable={{ text: s }}>{s.slice(0, 16)}…</Typography.Text> },
              {
                key: "files",
                width: 150,
                render: (_: unknown, row) => (
                  <div className="flex gap-2">
                    <a href={pdfHref(row.version)} target="_blank" rel="noreferrer" title="Xem PDF">
                      <FilePdfOutlined />
                    </a>
                    <a href={pdfHref(row.version, { download: "1" })} title="Tải PDF">
                      <DownloadOutlined />
                    </a>
                    {row.sourceFileName && (
                      <a href={pdfHref(row.version, { source: "1" })} title={`Tệp gốc ${row.sourceFileName}, SHA-256 ${row.sourceSha256}`}>
                        Tệp gốc
                      </a>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Card>

        {detail.consultations.length > 0 && (
          <Card title="Xin ý kiến">
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={detail.consultations}
              columns={[
                { title: "Người được hỏi", dataIndex: "consulteeName", width: 160 },
                { title: "Nội dung xin ý kiến", dataIndex: "question" },
                { title: "Ý kiến", dataIndex: "answer", render: (a: string | null) => a ?? <Tag>Chờ ý kiến</Tag> },
                { title: "Lúc", dataIndex: "answeredAt", width: 140, render: (d: Date | null) => formatDateTime(d) },
              ]}
            />
          </Card>
        )}

        <Card title="Lịch sử xử lý">
          <Timeline
            items={detail.events.map((e) => ({
              key: e.id,
              color: e.action === "RETURNED" || e.action === "RECALLED" ? "red" : e.action === "ISSUED" || e.action === "SIGNED" ? "green" : "blue",
              content: (
                <div>
                  <div>
                    <b>{DOCUMENT_EVENT_LABELS[e.action] ?? e.action}</b> – {e.actorName}
                    {e.version ? ` (bản ${e.version})` : ""}
                  </div>
                  {e.comment && <div className="text-black/65">{e.comment}</div>}
                  <div className="text-xs text-black/45">{formatDateTime(e.createdAt)}</div>
                </div>
              ),
            }))}
          />
        </Card>
      </div>

      {latest && (
        <Modal
          open={signOpen}
          title="Ký số văn bản"
          okText="Ký số"
          cancelText="Đóng"
          okButtonProps={{ disabled: !accepted || !/^\d{6,8}$/.test(pin), loading: busy }}
          onCancel={() => setSignOpen(false)}
          onOk={async () => {
            if (await run(() => signOutgoing({ id: doc.id, pin, sha256: latest.sha256, accept: true }), "Đã ký số văn bản")) {
              setSignOpen(false);
              setPin("");
              setAccepted(false);
            }
          }}
        >
          <div className="space-y-4">
            <ResponsibilityCheck pdfHref={pdfHref(latest.version)} sha256={latest.sha256} version={latest.version} checked={accepted} onChange={setAccepted} />
            <Input.Password placeholder="Mã PIN chữ ký số (6–8 chữ số)" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoComplete="off" />
          </div>
        </Modal>
      )}

      {latest && (
        <Modal
          open={issueOpen}
          title="Cấp số, ký số cơ quan và phát hành"
          okText="Cấp số và phát hành"
          cancelText="Đóng"
          okButtonProps={{ disabled: !accepted || !registerId, loading: busy }}
          onCancel={() => setIssueOpen(false)}
          onOk={async () => {
            if (registerId && (await run(() => issueOutgoing({ id: doc.id, registerId, sha256: latest.sha256, accept: true }), "Đã cấp số và phát hành"))) {
              setIssueOpen(false);
              setAccepted(false);
            }
          }}
        >
          <div className="space-y-4">
            <Select
              className="w-full"
              value={registerId}
              onChange={setRegisterId}
              placeholder="Chọn sổ văn bản đi"
              options={registers.map((r) => ({ value: r.id, label: `${r.name} (${r.code}) năm ${r.year} – số kế tiếp ${String(r.lastNumber + 1).padStart(2, "0")}` }))}
            />
            <Typography.Paragraph type="secondary" className="!mb-0">
              Số và ngày ban hành được điền vào văn bản đã ký bằng một lần cập nhật nối thêm (không phá chữ ký của người ký), sau đó văn bản được ký số bằng chứng thư của cơ quan.
            </Typography.Paragraph>
            <ResponsibilityCheck pdfHref={pdfHref(latest.version)} sha256={latest.sha256} version={latest.version} checked={accepted} onChange={setAccepted} />
          </div>
        </Modal>
      )}

      <Modal
        open={consultOpen}
        title="Xin ý kiến về dự thảo"
        okText="Gửi"
        cancelText="Đóng"
        confirmLoading={busy}
        onCancel={() => setConsultOpen(false)}
        onOk={async () => {
          const values = await consultForm.validateFields();
          if (await run(() => consultOutgoing({ id: doc.id, ...values }), "Đã gửi xin ý kiến")) {
            consultForm.resetFields();
            setConsultOpen(false);
          }
        }}
      >
        <Form form={consultForm} layout="vertical">
          <Form.Item name="consulteeIds" label="Người được xin ý kiến" rules={[{ required: true, message: "Chọn ít nhất một người" }]}>
            <Select mode="multiple" showSearch={{ optionFilterProp: "label" }} options={people.filter((p) => p.id !== me.id).map((p) => ({ value: p.id, label: p.name }))} />
          </Form.Item>
          <Form.Item name="question" label="Nội dung" rules={[{ required: true, whitespace: true, message: "Nhập nội dung" }]}>
            <Input.TextArea autoSize={{ minRows: 3 }} maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
