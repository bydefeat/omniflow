"use client";

import { Card, Collapse, Descriptions, Table, Tag } from "antd";
import Link from "next/link";

import { URGENCY_META } from "@/modules/request-types/request-types.constant";
import { formatDateTime, formatNumber } from "@/shared/libs/format.lib";
import { formatVnd, parseVnd, sumVnd } from "@/shared/libs/money.lib";

import type { RequestDetail as RequestDetailData } from "../requests.query";
import type { RevisionItem } from "../requests.schema";
import { diffRevisions, formatFieldValue } from "../requests.service";
import { AttachmentsPanel } from "./attachments-panel";
import { RequestStatusTag } from "./request-status-tag";

type ItemRow = RevisionItem & {
  id?: string;
  approvedQuantity?: string | null;
  approvedUnitPrice?: string | null;
  approvedTotalAmount?: string | null;
  reductionReason?: string | null;
};

function ItemsTable({ items, totalAmount }: { items: ItemRow[]; totalAmount: string | null }) {
  const reduced = items.some(
    (i) => i.approvedTotalAmount != null && i.totalAmount != null && i.approvedTotalAmount !== i.totalAmount,
  );
  const approvedTotal = reduced ? sumVnd(items.map((i) => parseVnd(String(i.approvedTotalAmount ?? i.totalAmount ?? "0")))).toString() : null;
  return (
    <Table
      rowKey={(row) => row.id ?? `${row.name}-${row.unit}-${row.quantity}-${row.unitPrice}`}
      size="small"
      pagination={false}
      dataSource={items}
      scroll={{ x: 900 }}
      columns={[
        { title: "#", width: 48, render: (_, __, index) => index + 1 },
        { title: "Tên hàng hóa / chi phí", dataIndex: "name" },
        { title: "ĐVT", dataIndex: "unit", width: 70 },
        { title: "Số lượng", dataIndex: "quantity", width: 90, align: "right", render: formatNumber },
        { title: "Đơn giá chưa thuế", dataIndex: "unitPrice", width: 140, align: "right", render: (v) => formatVnd(v) },
        {
          title: "Thuế suất",
          dataIndex: "vatRate",
          width: 80,
          align: "center",
          render: (v?: string) => (v ? (v === "KCT" ? "KCT" : `${v}%`) : "—"),
        },
        { title: "Tiền thuế", dataIndex: "taxAmount", width: 120, align: "right", render: (v) => formatVnd(v ?? null) },
        {
          title: "Thành tiền",
          width: 140,
          align: "right",
          render: (_, row) => formatVnd((row.totalAmount ?? row.amount ?? null) as string | null),
        },
        ...(reduced
          ? [
              {
                title: "Được duyệt",
                width: 160,
                align: "right" as const,
                render: (_: unknown, row: ItemRow) =>
                  row.approvedTotalAmount == null ? "—" : (
                    <span title={row.reductionReason ?? undefined}>{formatVnd(row.approvedTotalAmount)}</span>
                  ),
              },
            ]
          : []),
      ]}
      summary={() => (
        <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={7} align="right">
            <span className="font-medium">Tổng cộng</span>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={1} align="right">
            <span className="font-semibold">{formatVnd(totalAmount)}</span>
          </Table.Summary.Cell>
          {reduced && (
            <Table.Summary.Cell index={2} align="right">
              <span className="font-semibold">{formatVnd(approvedTotal)}</span>
            </Table.Summary.Cell>
          )}
        </Table.Summary.Row>
      )}
    />
  );
}

export function RequestDetail({ request }: { request: RequestDetailData }) {
  const history = request.revisions.flatMap((revision) => {
    const previous = request.revisions.find((r) => r.revision === revision.revision - 1);
    return previous ? [{ revision, changes: diffRevisions(previous, revision, request.formSchema, request.userNames) }] : [];
  });
  return (
    <div className="space-y-6">
      <Card>
        <Descriptions column={{ xs: 1, sm: 2 }} size="small">
          <Descriptions.Item label="Mã đơn">{request.code ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Trạng thái">
            <RequestStatusTag status={request.status} />
          </Descriptions.Item>
          <Descriptions.Item label="Loại đơn">{request.typeName}</Descriptions.Item>
          <Descriptions.Item label="Người đề xuất">
            {request.requesterName} ({request.requesterCode})
          </Descriptions.Item>
          <Descriptions.Item label="Phòng ban">{request.departmentName ?? "—"}</Descriptions.Item>
          <Descriptions.Item label="Ngày gửi">{formatDateTime(request.submittedAt)}</Descriptions.Item>
          {request.hasLineItems && (
            <Descriptions.Item label="Tổng tiền">
              <span className="font-semibold">{formatVnd(request.totalAmount)}</span>
            </Descriptions.Item>
          )}
          <Descriptions.Item label="Độ khẩn">
            <Tag color={URGENCY_META[request.urgency].color}>{URGENCY_META[request.urgency].label}</Tag>
          </Descriptions.Item>
          {request.round > 1 && <Descriptions.Item label="Vòng xử lý">Vòng {request.round}</Descriptions.Item>}
          {request.cancelReason && <Descriptions.Item label="Lý do hủy">{request.cancelReason}</Descriptions.Item>}
          {request.clonedFromId && (
            <Descriptions.Item label="Nhân bản từ">
              <Link href={`/workspace/requests/${request.clonedFromId}`}>Đơn gốc</Link>
            </Descriptions.Item>
          )}
          {request.completedAt && (
            <Descriptions.Item label={request.status === "REJECTED" || request.status === "CANCELLED" ? "Kết thúc lúc" : "Duyệt xong lúc"}>{formatDateTime(request.completedAt)}</Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <Card title={request.title}>
        <p className="!mb-0 whitespace-pre-line">{request.reason}</p>
        {request.formSchema.length > 0 && (
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" className="!mt-6" bordered>
            {request.formSchema.map((field) => (
              <Descriptions.Item key={field.key} label={field.label}>
                {formatFieldValue(field, request.formData[field.key], request.userNames)}
              </Descriptions.Item>
            ))}
          </Descriptions>
        )}
      </Card>

      {request.hasLineItems && (
        <Card title="Hạng mục chi tiết">
          <ItemsTable items={request.items} totalAmount={request.totalAmount} />
        </Card>
      )}

      <Card title="Tệp đính kèm">
        <AttachmentsPanel attachments={request.attachments} />
      </Card>

      {history.length > 0 && (
        <Card title="Lịch sử chỉnh sửa">
          <Collapse
            items={history.map(({ revision, changes }) => ({
              key: revision.id,
              label: `Vòng ${revision.revision} · gửi lại lúc ${formatDateTime(revision.createdAt)} · ${changes.length} thay đổi`,
              children: (
                <div className="space-y-3">
                  {revision.returnReason && (
                    <div className="text-sm text-black/60">Lý do trả lại trước đó: {revision.returnReason}</div>
                  )}
                  <Table
                    size="small"
                    pagination={false}
                    rowKey={(c) => `${c.section}-${c.label}`}
                    dataSource={changes}
                    locale={{ emptyText: "Không có thay đổi nội dung" }}
                    columns={[
                      { title: "Phần", dataIndex: "section", width: 120 },
                      { title: "Mục", dataIndex: "label" },
                      { title: "Trước", dataIndex: "before", render: (v: string) => <span className="text-black/45 line-through">{v}</span> },
                      { title: "Sau", dataIndex: "after", render: (v: string) => <span className="font-medium">{v}</span> },
                    ]}
                  />
                </div>
              ),
            }))}
          />
        </Card>
      )}
    </div>
  );
}
