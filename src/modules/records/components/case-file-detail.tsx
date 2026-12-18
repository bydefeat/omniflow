"use client";

import { Alert, App, Button, Card, Descriptions, Form, InputNumber, Popconfirm, Select, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import { addCaseItem, archiveCaseFile, cancelArchiveTransfer, closeCaseFile, removeCaseItem, reopenCaseFile } from "../records.action";
import { ARCHIVE_TRANSFER_STATUS_META, CASE_FILE_STATUS_META, type CaseItemKind, DESTRUCTION_STATUS_META, ITEM_KIND_META } from "../records.constant";
import type { AttachableDocuments, CaseFileDetail } from "../records.query";
import { archiveDeadline, sheetRanges } from "../records.service";

type Props = {
  viewerId: string;
  detail: CaseFileDetail;
  attachable: AttachableDocuments | null;
  clerk: boolean;
  canReopen: boolean;
};

type AddValues = { kind: CaseItemKind; targetId: string; pages?: number | null };

export function CaseFileDetailView({ viewerId, detail, attachable, clerk, canReopen }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<AddValues>();
  const [busy, setBusy] = useState(false);
  const kind = Form.useWatch("kind", form) ?? "OUTGOING";
  const { file, transfer, destruction } = detail;
  const transferPending = transfer?.status === "SIGNING";
  const destroyed = file.status === "DESTROYED";
  const sheets = sheetRanges(detail.items.map((i) => i.pages));

  async function run(action: () => Promise<readonly [unknown, { message: string } | null]>, success: string) {
    setBusy(true);
    const [, error] = await action();
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(success);
    router.refresh();
  }

  async function add(values: AddValues) {
    await run(() => addCaseItem({ caseFileId: file.id, ...values, pages: values.pages ?? null }), "Đã đưa văn bản vào hồ sơ");
    form.setFieldValue("targetId", undefined);
  }

  return (
    <>
      <PageHeader
        title={`Hồ sơ ${file.code}/${file.year}`}
        subtitle={file.title}
        backHref={`/workspace/records?year=${file.year}`}
        extra={
          <>
            <a href={`/api/records/${file.id}/pdf`} target="_blank" rel="noreferrer">
              <Button>In mục lục văn bản</Button>
            </a>
            {file.status === "OPEN" && (
              <Popconfirm title="Kết thúc hồ sơ? Sau khi kết thúc không thêm, rút văn bản được nữa." okText="Kết thúc" cancelText="Không" onConfirm={() => run(() => closeCaseFile({ caseFileId: file.id }), "Đã kết thúc hồ sơ")}>
                <Button loading={busy}>Kết thúc hồ sơ</Button>
              </Popconfirm>
            )}
            {transferPending && transfer.envelopeId && (
              <Link href={`/workspace/signing/${transfer.envelopeId}`}>
                <Button type="primary">Xem & ký biên bản giao nhận</Button>
              </Link>
            )}
            {transferPending && transfer.createdById === viewerId && (
              <Popconfirm title="Hủy biên bản giao nhận?" okText="Hủy biên bản" cancelText="Không" onConfirm={() => run(() => cancelArchiveTransfer({ transferId: transfer.id }), "Đã hủy biên bản giao nhận")}>
                <Button danger loading={busy}>
                  Hủy giao nhận
                </Button>
              </Popconfirm>
            )}
            {file.status === "CLOSED" && canReopen && !transferPending && (
              <Button loading={busy} onClick={() => run(() => reopenCaseFile({ caseFileId: file.id }), "Đã mở lại hồ sơ")}>
                Mở lại
              </Button>
            )}
            {file.status === "CLOSED" && clerk && !transferPending && (
              <Popconfirm
                title="Lập Biên bản giao nhận hồ sơ, tài liệu kèm Mục lục hồ sơ và gửi hai bên ký số?"
                okText="Lập biên bản"
                cancelText="Không"
                onConfirm={() => run(() => archiveCaseFile({ caseFileId: file.id }), "Đã lập biên bản giao nhận, chờ hai bên ký")}
              >
                <Button type="primary" loading={busy}>
                  Nộp lưu
                </Button>
              </Popconfirm>
            )}
          </>
        }
      />
      <div className="space-y-6">
        <Card>
          <Descriptions column={{ xs: 1, md: 2 }} size="small" bordered>
            <Descriptions.Item label="Trạng thái">
              <Tag color={CASE_FILE_STATUS_META[file.status].color}>{CASE_FILE_STATUS_META[file.status].label}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Thời hạn bảo quản">{file.retention}</Descriptions.Item>
            <Descriptions.Item label="Đơn vị lập">{detail.departmentName}</Descriptions.Item>
            <Descriptions.Item label="Người lập hồ sơ">{detail.keeperName}</Descriptions.Item>
            {file.closedAt && (
              <Descriptions.Item label="Kết thúc">
                {formatDateTime(file.closedAt)} · {detail.closedByName}
              </Descriptions.Item>
            )}
            {file.archivedAt && (
              <Descriptions.Item label="Nộp lưu">
                {formatDateTime(file.archivedAt)} · {detail.archivedByName} tiếp nhận
              </Descriptions.Item>
            )}
            {transfer?.code && (
              <Descriptions.Item label="Biên bản giao nhận">
                {transfer.code} · <Tag color={ARCHIVE_TRANSFER_STATUS_META[transfer.status!].color}>{ARCHIVE_TRANSFER_STATUS_META[transfer.status!].label}</Tag>
                {transfer.envelopeId && !transferPending && <Link href={`/workspace/signing/${transfer.envelopeId}`}>Xem biên bản</Link>}
              </Descriptions.Item>
            )}
            {destruction?.code && (
              <Descriptions.Item label="Xét hủy">
                {destruction.code} · <Tag color={DESTRUCTION_STATUS_META[destruction.status!].color}>{DESTRUCTION_STATUS_META[destruction.status!].label}</Tag>
              </Descriptions.Item>
            )}
            {file.note && <Descriptions.Item label="Ghi chú">{file.note}</Descriptions.Item>}
          </Descriptions>
          {destroyed && destruction && (
            <Alert
              className="mt-4"
              type="error"
              showIcon
              title={`Tài liệu của hồ sơ đã bị tiêu hủy ngày ${formatDate(destruction.destroyedOn)} theo Quyết định số ${destruction.decisionNumber} ngày ${formatDate(destruction.decisionDate)}. Chỉ còn lưu thông tin mô tả hồ sơ.`}
            />
          )}
          {file.status === "CLOSED" && file.closedAt && (
            <Alert
              className="mt-4"
              type="info"
              showIcon
              title={`Hạn nộp lưu vào Lưu trữ cơ quan: ${formatDate(archiveDeadline(new Date(file.closedAt)))} (01 năm kể từ khi công việc kết thúc)`}
            />
          )}
        </Card>
        {file.status === "OPEN" && attachable && (
          <Card title="Đưa văn bản vào hồ sơ">
            <Form<AddValues> form={form} layout="inline" requiredMark={false} onFinish={add} initialValues={{ kind: "OUTGOING" }} className="gap-y-2">
              <Form.Item name="kind">
                <Select
                  style={{ width: 150 }}
                  options={(Object.keys(ITEM_KIND_META) as CaseItemKind[]).map((k) => ({ value: k, label: ITEM_KIND_META[k].label }))}
                  onChange={() => form.setFieldValue("targetId", undefined)}
                />
              </Form.Item>
              <Form.Item name="targetId" rules={[{ required: true, message: "Chọn văn bản" }]} className="min-w-72 flex-1">
                <Select
                  showSearch={{ optionFilterProp: "label" }}
                  placeholder="Chọn văn bản chưa thuộc hồ sơ nào"
                  options={attachable[kind]}
                  notFoundContent="Không còn văn bản phù hợp"
                />
              </Form.Item>
              <Form.Item name="pages">
                <InputNumber min={1} max={10000} placeholder="Số tờ" style={{ width: 100 }} />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={busy}>
                Thêm
              </Button>
            </Form>
          </Card>
        )}
        <Card title={`Văn bản trong hồ sơ (${detail.items.length})`} extra={destroyed && <Tag>Đã tiêu hủy</Tag>}>
          <Table
            rowKey="id"
            size="small"
            dataSource={detail.items}
            pagination={false}
            scroll={{ x: 900 }}
            columns={[
              { title: "STT", width: 60, render: (_: unknown, __: unknown, i: number) => i + 1 },
              {
                title: "Loại",
                dataIndex: "kind",
                width: 120,
                render: (k: CaseItemKind) => <Tag color={ITEM_KIND_META[k].color}>{ITEM_KIND_META[k].label}</Tag>,
              },
              {
                title: "Số, ký hiệu",
                dataIndex: "symbol",
                width: 150,
                render: (s: string, row) => (destroyed ? <span className="text-gray-500 line-through">{s || "—"}</span> : <Link href={row.href}>{s || "—"}</Link>),
              },
              { title: "Ngày", dataIndex: "date", width: 110, render: (d: Date | string | null) => formatDate(d) },
              { title: "Trích yếu nội dung", dataIndex: "summary" },
              { title: "Tác giả", dataIndex: "author", width: 180, render: (a: string | null) => a ?? "Công ty" },
              { title: "Tờ số", width: 80, render: (_: unknown, __: unknown, i: number) => sheets[i] || "—" },
              ...(file.status === "OPEN"
                ? [
                    {
                      key: "remove",
                      width: 70,
                      render: (_: unknown, row: CaseFileDetail["items"][number]) => (
                        <Popconfirm title="Rút văn bản khỏi hồ sơ?" okText="Rút" cancelText="Không" onConfirm={() => run(() => removeCaseItem({ itemId: row.id }), "Đã rút văn bản")}>
                          <Button type="link" size="small" danger>
                            Rút
                          </Button>
                        </Popconfirm>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </Card>
      </div>
    </>
  );
}
