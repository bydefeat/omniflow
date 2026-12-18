"use client";

import { Alert, App, Button, Card, Descriptions, Input, Popconfirm, Select, Space, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { cancelInventory, proposeMissingDisposals, recordCountLine, submitInventory } from "../assets.action";
import { ASSET_STATUS_META, COUNT_RESULT_META, type CountResult, INVENTORY_STATUS_META } from "../assets.constant";
import type { InventoryDetail } from "../assets.query";
import { countDiscrepancy } from "../assets.service";

type Line = InventoryDetail["lines"][number];

export function InventoryDetailView({ detail, manager, viewerId }: { detail: InventoryDetail; manager: boolean; viewerId: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const [conditions, setConditions] = useState<Record<string, string>>({});
  const { inventory } = detail;
  const editable = inventory.status === "COUNTING";
  const pending = detail.lines.filter((l) => !l.result).length;
  const issues = detail.lines.filter((l) => countDiscrepancy(l)).length;
  const missing = detail.lines.filter((l) => l.result === "MISSING").length;

  async function save(line: Line, result: CountResult) {
    const [, error] = await recordCountLine({
      inventoryId: inventory.id,
      assetId: line.assetId,
      result,
      condition: conditions[line.assetId] ?? line.condition,
      note: line.note,
    });
    if (error) return message.error(error.message);
    router.refresh();
  }

  async function run(action: () => Promise<readonly [unknown, { message: string } | null]>, success: string) {
    setBusy(true);
    const [, error] = await action();
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(success);
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title={`Kiểm kê ${inventory.code}`}
        subtitle={inventory.title}
        backHref="/workspace/assets?tab=inventories"
        extra={
          <Space>
            {inventory.envelopeId && (
              <Link href={`/workspace/signing/${inventory.envelopeId}`}>
                <Button>{inventory.status === "SIGNING" ? "Xem & ký biên bản" : "Xem biên bản"}</Button>
              </Link>
            )}
            {editable && manager && (
              <Button type="primary" loading={busy} disabled={pending > 0} onClick={() => run(() => submitInventory({ inventoryId: inventory.id }), "Đã lập biên bản và gửi Ban kiểm kê ký")}>
                Chốt và trình ký biên bản
              </Button>
            )}
            {inventory.status === "COMPLETED" && manager && missing > 0 && (
              <Popconfirm
                title={`Lập đề nghị xử lý ${missing} tài sản thiếu?`}
                description="Mỗi tài sản thiếu được lập một hồ sơ thanh lý, Ban kiểm kê ký biên bản, Tổng giám đốc quyết định."
                okText="Lập đề nghị"
                cancelText="Không"
                onConfirm={() => run(() => proposeMissingDisposals({ inventoryId: inventory.id }), "Đã lập đề nghị xử lý tài sản thiếu")}
              >
                <Button loading={busy}>Lập đề nghị xử lý</Button>
              </Popconfirm>
            )}
            {(editable || inventory.status === "SIGNING") && inventory.createdById === viewerId && (
              <Popconfirm title="Hủy phiên kiểm kê?" okText="Hủy phiên" cancelText="Không" onConfirm={() => run(() => cancelInventory({ inventoryId: inventory.id }), "Đã hủy phiên kiểm kê")}>
                <Button danger loading={busy}>
                  Hủy
                </Button>
              </Popconfirm>
            )}
          </Space>
        }
      />
      <div className="space-y-6">
        <Card>
          <Descriptions column={{ xs: 1, md: 3 }} size="small" bordered>
            <Descriptions.Item label="Trạng thái">
              <Tag color={INVENTORY_STATUS_META[inventory.status].color}>{INVENTORY_STATUS_META[inventory.status].label}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Ngày kiểm kê">{formatDate(inventory.countDate)}</Descriptions.Item>
            <Descriptions.Item label="Phạm vi">{detail.departmentName ?? "Toàn công ty"}</Descriptions.Item>
            <Descriptions.Item label="Ban kiểm kê" span={3}>
              {detail.council.map((name, i) => `${name}${i === 0 ? " (Trưởng ban)" : ""}`).join(", ")}
            </Descriptions.Item>
          </Descriptions>
          {editable && pending > 0 && <Alert className="mt-4" type="info" showIcon title={`Còn ${pending}/${detail.lines.length} tài sản chưa ghi kết quả`} />}
          {issues > 0 && <Alert className="mt-4" type="warning" showIcon title={`${issues} tài sản chênh lệch so với sổ sách`} />}
        </Card>
        <Card title={`Tài sản theo sổ sách (${detail.lines.length})`}>
          <Table
            rowKey="assetId"
            size="small"
            dataSource={detail.lines}
            pagination={{ pageSize: 50, hideOnSinglePage: true }}
            scroll={{ x: 1200 }}
            rowClassName={(line) => (countDiscrepancy(line) ? "bg-red-50" : "")}
            columns={[
              { title: "Mã", dataIndex: "code", width: 130, render: (code: string, row: Line) => <Link href={`/workspace/assets/${row.assetId}`}>{code}</Link> },
              { title: "Tên tài sản", dataIndex: "name" },
              { title: "Người giữ theo sổ", dataIndex: "holderName", width: 160, render: (v: string | null) => v ?? "Kho" },
              {
                title: "Sổ sách",
                dataIndex: "bookStatus",
                width: 130,
                render: (s: Line["bookStatus"]) => <Tag color={ASSET_STATUS_META[s].color}>{ASSET_STATUS_META[s].label}</Tag>,
              },
              { title: "Giá trị còn lại", dataIndex: "bookValue", width: 130, align: "right", render: (v: string) => formatVnd(v) },
              {
                title: "Tình trạng thực tế",
                width: 200,
                render: (_: unknown, row: Line) =>
                  editable ? (
                    <Input
                      size="small"
                      maxLength={200}
                      aria-label={`Tình trạng ${row.code}`}
                      defaultValue={row.condition ?? ""}
                      onChange={(e) => setConditions((c) => ({ ...c, [row.assetId]: e.target.value }))}
                      onBlur={() => row.result && conditions[row.assetId] !== undefined && save(row, row.result)}
                    />
                  ) : (
                    (row.condition ?? "—")
                  ),
              },
              {
                title: "Kết quả",
                width: 170,
                render: (_: unknown, row: Line) =>
                  editable ? (
                    <Select<CountResult>
                      size="small"
                      style={{ width: 150 }}
                      aria-label={`Kết quả ${row.code}`}
                      placeholder="Chọn"
                      value={row.result ?? undefined}
                      onChange={(value) => save(row, value)}
                      options={(Object.keys(COUNT_RESULT_META) as CountResult[]).map((k) => ({ value: k, label: COUNT_RESULT_META[k].label }))}
                    />
                  ) : row.result ? (
                    <Tag color={COUNT_RESULT_META[row.result].color}>{COUNT_RESULT_META[row.result].label}</Tag>
                  ) : (
                    "—"
                  ),
              },
              {
                title: "Chênh lệch",
                width: 200,
                render: (_: unknown, row: Line) => {
                  const issue = countDiscrepancy(row);
                  return issue ? <Tag color="error">{issue}</Tag> : "—";
                },
              },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
