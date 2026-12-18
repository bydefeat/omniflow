"use client";

import { Card, Collapse, Descriptions, Table } from "antd";

import { formatDateTime, formatNumber } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import type { RequestDetail as RequestDetailData } from "../requests.query";
import type { RevisionItem } from "../requests.schema";
import { formatFieldValue } from "../requests.service";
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
          render: (_, row) => formatVnd(row.totalAmount ?? row.amount),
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
          {reduced && <Table.Summary.Cell index={2} />}
        </Table.Summary.Row>
      )}
    />
  );
}

export function RequestDetail({ request }: { request: RequestDetailData }) {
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
          {request.completedAt && (
            <Descriptions.Item label="Hoàn tất">{formatDateTime(request.completedAt)}</Descriptions.Item>
          )}
        </Descriptions>
      </Card>

      <Card title={request.title}>
        <p className="!mb-0 whitespace-pre-line">{request.reason}</p>
        {request.formSchema.length > 0 && (
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" className="!mt-6" bordered>
            {request.formSchema.map((field) => (
              <Descriptions.Item key={field.key} label={field.label}>
                {formatFieldValue(field, request.formData[field.key])}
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

      {request.revisions.length > 0 && (
        <Card title="Các phiên bản trước khi bổ sung">
          <Collapse
            items={request.revisions.map((revision) => ({
              key: revision.id,
              label: `Lần gửi ${revision.revision} · trả về lúc ${formatDateTime(revision.createdAt)}`,
              children: (
                <div className="space-y-4">
                  <div>
                    <div className="font-medium">{revision.title}</div>
                    <p className="!mb-0 whitespace-pre-line">{revision.reason}</p>
                  </div>
                  {request.formSchema.length > 0 && (
                    <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
                      {request.formSchema.map((field) => (
                        <Descriptions.Item key={field.key} label={field.label}>
                          {formatFieldValue(field, revision.formData[field.key])}
                        </Descriptions.Item>
                      ))}
                    </Descriptions>
                  )}
                  {request.hasLineItems && <ItemsTable items={revision.items} totalAmount={revision.totalAmount} />}
                  <AttachmentsPanel attachments={revision.attachments} />
                </div>
              ),
            }))}
          />
        </Card>
      )}
    </div>
  );
}
