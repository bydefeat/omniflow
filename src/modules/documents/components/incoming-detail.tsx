"use client";

import { FilePdfOutlined, PrinterOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, DatePicker, Descriptions, Form, Input, Modal, Select, Tag, Timeline } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import {
  addIncomingOpinion,
  completeIncoming,
  directIncoming,
  forwardIncoming,
  returnIncomingToLeader,
  sendIncomingToLeader,
} from "../documents.action";
import { ASSIGNMENT_ROLE_META, DOCUMENT_EVENT_LABELS, INCOMING_STATUS_META, SITUATION_META, URGENCY_META } from "../documents.constant";
import type { IncomingDetail as Detail } from "../documents.query";

type Option = { value: string; label: string };
type Props = {
  detail: Detail;
  me: { id: string; departmentId: string; clerk: boolean };
  targets: { label: string; options: Option[] }[];
  leaders: Option[];
};

type ActionResult = readonly [unknown, { message: string } | null];

function ActionModal<T extends object>({
  label,
  title,
  primary,
  danger,
  children,
  onSubmit,
}: {
  label: string;
  title: string;
  primary?: boolean;
  danger?: boolean;
  children: ReactNode;
  onSubmit: (values: T) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm<T>();
  return (
    <>
      <Button type={primary ? "primary" : "default"} danger={danger} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal
        open={open}
        title={title}
        okText={label}
        cancelText="Đóng"
        confirmLoading={busy}
        onCancel={() => setOpen(false)}
        onOk={async () => {
          const values = await form.validateFields();
          setBusy(true);
          const ok = await onSubmit(values);
          setBusy(false);
          if (ok) {
            form.resetFields();
            setOpen(false);
          }
        }}
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          {children}
        </Form>
      </Modal>
    </>
  );
}

const required = (message: string) => [{ required: true, message }];

export function IncomingDetailView({ detail, me, targets, leaders }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const { doc } = detail;
  const active = detail.assignments.filter((a) => a.active);
  const mine = (role: string) => active.some((a) => a.role === role && (a.userId === me.id || a.departmentId === me.departmentId));
  const isLead = mine("LEAD");
  const isLeader = doc.leaderId === me.id;
  const processing = doc.status === "PROCESSING";

  async function run(action: () => Promise<ActionResult>, success: string) {
    const [, error] = await action();
    if (error) {
      message.error(error.message);
      return false;
    }
    message.success(success);
    router.refresh();
    return true;
  }

  const byRole = (role: "LEAD" | "COORDINATE" | "INFORM") =>
    active
      .filter((a) => a.role === role)
      .map((a) => a.departmentName ?? a.userName)
      .join("; ") || "—";

  return (
    <>
      <PageHeader
        backHref="/workspace/documents/incoming"
        title={
          <span>
            Văn bản đến số {String(doc.arrivalNumber).padStart(2, "0")}/{detail.year}{" "}
            <Tag color={INCOMING_STATUS_META[doc.status].color}>{INCOMING_STATUS_META[doc.status].label}</Tag>
            {URGENCY_META[doc.urgency].stamp && <Tag color={URGENCY_META[doc.urgency].color}>{URGENCY_META[doc.urgency].label}</Tag>}
          </span>
        }
        subtitle={doc.subject}
        extra={
          <>
            {doc.storageKey && (
              <a href={`/api/documents/incoming/${doc.id}/file`} target="_blank" rel="noreferrer">
                <Button icon={<FilePdfOutlined />}>Xem văn bản</Button>
              </a>
            )}
            <a href={`/api/documents/incoming/${doc.id}/slip`} target="_blank" rel="noreferrer">
              <Button icon={<PrinterOutlined />}>In phiếu giải quyết</Button>
            </a>
          </>
        }
      />
      <div className="space-y-4">
        {doc.status === "RECALLED" && <Alert type="error" showIcon title="Văn bản gốc đã bị thu hồi, văn bản đến này bị hủy" />}
        <Card size="small">
          <div className="flex flex-wrap gap-2">
            {(doc.status === "RECEIVED" || doc.status === "DIRECTING") && me.clerk && (
              <ActionModal<{ leaderId: string }>
                label="Trình lãnh đạo"
                title="Trình lãnh đạo cho ý kiến chỉ đạo"
                primary={doc.status === "RECEIVED"}
                onSubmit={(v) => run(() => sendIncomingToLeader({ id: doc.id, ...v }), "Đã trình lãnh đạo")}
              >
                <Form.Item name="leaderId" label="Lãnh đạo" rules={required("Chọn lãnh đạo")}>
                  <Select showSearch={{ optionFilterProp: "label" }} options={leaders} />
                </Form.Item>
              </ActionModal>
            )}
            {doc.status === "DIRECTING" && isLeader && (
              <ActionModal<{ directive: string; lead: string; coordinators?: string[]; informed?: string[]; deadline: Dayjs }>
                label="Chỉ đạo, phân công"
                title="Ý kiến chỉ đạo và phân công xử lý"
                primary
                onSubmit={(v) =>
                  run(
                    () =>
                      directIncoming({
                        id: doc.id,
                        directive: v.directive,
                        lead: v.lead,
                        coordinators: v.coordinators ?? [],
                        informed: v.informed ?? [],
                        deadline: v.deadline.format("YYYY-MM-DD"),
                      }),
                    "Đã giao xử lý",
                  )
                }
              >
                <Form.Item name="directive" label="Ý kiến chỉ đạo (bút phê)" rules={required("Nhập ý kiến chỉ đạo")}>
                  <Input.TextArea autoSize={{ minRows: 3 }} maxLength={2000} />
                </Form.Item>
                <Form.Item name="lead" label="Chủ trì (một người hoặc một phòng)" rules={required("Chọn đơn vị, cá nhân chủ trì")}>
                  <Select showSearch={{ optionFilterProp: "label" }} options={targets} />
                </Form.Item>
                <Form.Item name="coordinators" label="Phối hợp">
                  <Select mode="multiple" showSearch={{ optionFilterProp: "label" }} options={targets} />
                </Form.Item>
                <Form.Item name="informed" label="Để biết">
                  <Select mode="multiple" showSearch={{ optionFilterProp: "label" }} options={targets} />
                </Form.Item>
                <Form.Item name="deadline" label="Hạn xử lý" rules={required("Chọn hạn xử lý")}>
                  <DatePicker format="DD/MM/YYYY" className="w-full" disabledDate={(d) => d.isBefore(dayjs().startOf("day"))} />
                </Form.Item>
              </ActionModal>
            )}
            {processing && (isLead || isLeader || mine("COORDINATE")) && (
              <ActionModal<{ comment: string }>
                label="Ghi ý kiến xử lý"
                title="Ý kiến xử lý, đề xuất"
                onSubmit={(v) => run(() => addIncomingOpinion({ id: doc.id, ...v }), "Đã ghi ý kiến")}
              >
                <Form.Item name="comment" label="Ý kiến" rules={required("Nhập ý kiến")}>
                  <Input.TextArea autoSize={{ minRows: 3 }} maxLength={2000} />
                </Form.Item>
              </ActionModal>
            )}
            {processing && isLead && (
              <>
                <Link href={`/workspace/documents/outgoing/new?replyTo=${doc.id}`}>
                  <Button>Soạn văn bản trả lời</Button>
                </Link>
                <ActionModal<{ lead: string; comment: string }>
                  label="Chuyển xử lý"
                  title="Chuyển người, phòng khác chủ trì"
                  onSubmit={(v) => run(() => forwardIncoming({ id: doc.id, ...v }), "Đã chuyển xử lý")}
                >
                  <Form.Item name="lead" label="Chủ trì mới" rules={required("Chọn")}>
                    <Select showSearch={{ optionFilterProp: "label" }} options={targets} />
                  </Form.Item>
                  <Form.Item name="comment" label="Lý do" rules={required("Nhập lý do")}>
                    <Input.TextArea autoSize maxLength={1000} />
                  </Form.Item>
                </ActionModal>
                <ActionModal<{ reason: string }>
                  label="Trả lại lãnh đạo"
                  title="Trả lại lãnh đạo để phân công lại"
                  danger
                  onSubmit={(v) => run(() => returnIncomingToLeader({ id: doc.id, ...v }), "Đã trả lại lãnh đạo")}
                >
                  <Form.Item name="reason" label="Lý do" rules={required("Nhập lý do")}>
                    <Input.TextArea autoSize maxLength={500} />
                  </Form.Item>
                </ActionModal>
                <ActionModal<{ result: string }>
                  label="Hoàn thành"
                  title="Kết thúc xử lý văn bản đến"
                  primary
                  onSubmit={(v) => run(() => completeIncoming({ id: doc.id, ...v }), "Đã hoàn thành")}
                >
                  <Form.Item name="result" label="Kết quả giải quyết" rules={required("Nhập kết quả")}>
                    <Input.TextArea autoSize={{ minRows: 3 }} maxLength={2000} />
                  </Form.Item>
                </ActionModal>
              </>
            )}
          </div>
        </Card>

        <Card title="Thông tin văn bản đến">
          <Descriptions size="small" column={{ xs: 1, md: 2 }}>
            <Descriptions.Item label="Số đến">{`${String(doc.arrivalNumber).padStart(2, "0")} – ${detail.registerName} ${detail.year}`}</Descriptions.Item>
            <Descriptions.Item label="Ngày đến">{formatDateTime(doc.receivedAt)}</Descriptions.Item>
            <Descriptions.Item label="Cơ quan gửi">{doc.senderName}</Descriptions.Item>
            <Descriptions.Item label="Số, ký hiệu">
              {doc.sourceOutgoingId ? <Link href={`/workspace/documents/outgoing/${doc.sourceOutgoingId}`}>{doc.originalSymbol}</Link> : doc.originalSymbol}
            </Descriptions.Item>
            <Descriptions.Item label="Tên loại, ngày văn bản">{`${doc.kindName} ngày ${formatDate(doc.originalDate)}`}</Descriptions.Item>
            <Descriptions.Item label="Người vào sổ">{detail.receivedByName}</Descriptions.Item>
            <Descriptions.Item label="Lãnh đạo chỉ đạo">{detail.leaderName ?? "—"}</Descriptions.Item>
            <Descriptions.Item label="Ý kiến chỉ đạo">{doc.directive ?? "—"}</Descriptions.Item>
            <Descriptions.Item label={ASSIGNMENT_ROLE_META.LEAD.label}>{byRole("LEAD")}</Descriptions.Item>
            <Descriptions.Item label={ASSIGNMENT_ROLE_META.COORDINATE.label}>{byRole("COORDINATE")}</Descriptions.Item>
            <Descriptions.Item label={ASSIGNMENT_ROLE_META.INFORM.label}>{byRole("INFORM")}</Descriptions.Item>
            <Descriptions.Item label="Hạn xử lý">
              {doc.deadline ? formatDate(doc.deadline) : "—"} <Tag color={SITUATION_META[detail.situation].color}>{SITUATION_META[detail.situation].label}</Tag>
            </Descriptions.Item>
            {doc.result && <Descriptions.Item label="Kết quả">{doc.result}</Descriptions.Item>}
            {doc.sha256 && <Descriptions.Item label="SHA-256 tệp">{<span className="break-all font-mono text-xs">{doc.sha256}</span>}</Descriptions.Item>}
            {detail.replies.length > 0 && (
              <Descriptions.Item label="Văn bản trả lời">
                {detail.replies.map((r) => (
                  <div key={r.id}>
                    <Link href={`/workspace/documents/outgoing/${r.id}`}>{r.symbol ?? "Dự thảo"}</Link> – {r.subject}
                  </div>
                ))}
              </Descriptions.Item>
            )}
          </Descriptions>
        </Card>

        <Card title="Quá trình xử lý">
          <Timeline
            items={detail.events.map((e) => ({
              key: e.id,
              color: e.action === "COMPLETED" ? "green" : e.action === "RETURNED_TO_LEADER" || e.action === "CANCELLED" ? "red" : "blue",
              content: (
                <div>
                  <div>
                    <b>{DOCUMENT_EVENT_LABELS[e.action] ?? e.action}</b> – {e.actorName}
                  </div>
                  {e.comment && <div className="text-black/65">{e.comment}</div>}
                  <div className="text-xs text-black/45">{formatDateTime(e.createdAt)}</div>
                </div>
              ),
            }))}
          />
        </Card>
      </div>
    </>
  );
}
