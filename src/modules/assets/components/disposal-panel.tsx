"use client";

import { App, Button, Card, Form, Input, Modal, Popconfirm, Space, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDate } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { cancelDisposal, decideDisposal } from "../assets.action";
import { DISPOSAL_STATUS_META } from "../assets.constant";
import type { DisposalRow } from "../assets.query";

type DecisionValues = { proceeds: string; disposalCost: string };

const pendingDecision = (row: DisposalRow) => Boolean(row.decisionDocumentId) && row.decisionStatus !== "CANCELLED" && row.decisionStatus !== "RECALLED";

export function DisposalPanel({ rows, viewerId, director }: { rows: DisposalRow[]; viewerId: string; director: boolean }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<DecisionValues>();
  const [deciding, setDeciding] = useState<DisposalRow | null>(null);
  const [busy, setBusy] = useState(false);

  async function decide(values: DecisionValues) {
    setBusy(true);
    const [result, error] = await decideDisposal({ disposalId: deciding!.id, ...values });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã lập dự thảo quyết định thanh lý, mời ký số");
    setDeciding(null);
    router.push(`/workspace/documents/outgoing/${result.documentId}`);
  }

  async function cancel(disposalId: string) {
    const [, error] = await cancelDisposal({ disposalId });
    if (error) return message.error(error.message);
    message.success("Đã hủy hồ sơ thanh lý");
    router.refresh();
  }

  return (
    <Card title="Thanh lý tài sản qua Ban thanh lý" extra={<span className="text-xs text-gray-500">Đề nghị thanh lý từ trang chi tiết tài sản</span>}>
      <Table
        rowKey="id"
        size="small"
        dataSource={rows}
        pagination={false}
        scroll={{ x: 1200 }}
        columns={[
          { title: "Số", dataIndex: "code", width: 120 },
          {
            title: "Tài sản",
            render: (_: unknown, row: DisposalRow) => (
              <div>
                <Link href={`/workspace/assets/${row.assetId}`}>{row.assetCode}</Link>
                <div className="text-xs text-gray-500">{row.assetName}</div>
              </div>
            ),
          },
          { title: "Hình thức", dataIndex: "method", width: 150 },
          { title: "Nguyên giá", dataIndex: "cost", width: 130, align: "right", render: (v: string) => formatVnd(v) },
          {
            title: "Giá trị còn lại",
            width: 130,
            align: "right",
            render: (_: unknown, row: DisposalRow) => formatVnd(row.residualValue ?? row.proposedResidual),
          },
          {
            title: "Quyết định / thu / chi",
            width: 220,
            render: (_: unknown, row: DisposalRow) =>
              row.decisionNumber ? (
                <div className="text-xs">
                  <div>
                    QĐ {row.decisionNumber} ngày {formatDate(row.decisionDate)}
                  </div>
                  <div>
                    Thu {formatVnd(row.proceeds)} · chi {formatVnd(row.disposalCost)}
                  </div>
                </div>
              ) : pendingDecision(row) ? (
                <Link href={`/workspace/documents/outgoing/${row.decisionDocumentId}`} className="text-xs">
                  Dự thảo QĐ đang trình ký, ban hành
                </Link>
              ) : (
                "—"
              ),
          },
          {
            title: "Trạng thái",
            dataIndex: "status",
            width: 170,
            render: (s: DisposalRow["status"]) => <Tag color={DISPOSAL_STATUS_META[s].color}>{DISPOSAL_STATUS_META[s].label}</Tag>,
          },
          {
            key: "actions",
            width: 220,
            render: (_: unknown, row: DisposalRow) => (
              <Space size={0} wrap>
                {row.envelopeId && (
                  <Link href={`/workspace/signing/${row.envelopeId}`}>
                    <Button type="link" size="small">
                      {row.status === "SIGNING" ? "Xem & ký" : "Biên bản"}
                    </Button>
                  </Link>
                )}
                {row.status === "SIGNED" && director && !pendingDecision(row) && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => {
                      form.resetFields();
                      form.setFieldsValue({ proceeds: "0", disposalCost: "0" });
                      setDeciding(row);
                    }}
                  >
                    Quyết định
                  </Button>
                )}
                {(row.status === "SIGNING" || row.status === "SIGNED") && row.createdById === viewerId && (
                  <Popconfirm title="Hủy hồ sơ thanh lý?" okText="Hủy hồ sơ" cancelText="Không" onConfirm={() => cancel(row.id)}>
                    <Button type="link" size="small" danger>
                      Hủy
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      <Modal
        title={`Quyết định thanh lý ${deciding?.assetCode ?? ""}`}
        open={Boolean(deciding)}
        onCancel={() => setDeciding(null)}
        onOk={() => form.submit()}
        okText="Lập dự thảo quyết định"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Form<DecisionValues> form={form} layout="vertical" requiredMark={false} onFinish={decide}>
          <Form.Item name="proceeds" label="Thu từ thanh lý (đ)" rules={[{ required: true, pattern: /^\d{1,15}$/, message: "Số nguyên đồng" }]}>
            <Input inputMode="numeric" />
          </Form.Item>
          <Form.Item name="disposalCost" label="Chi phí thanh lý (đ)" rules={[{ required: true, pattern: /^\d{1,15}$/, message: "Số nguyên đồng" }]}>
            <Input inputMode="numeric" />
          </Form.Item>
          <p className="text-xs text-gray-500">Hệ thống lập Quyết định thanh lý trình Tổng giám đốc ký số; văn thư cấp số, ban hành thì tài sản tự ghi giảm theo số và ngày ban hành.</p>
        </Form>
      </Modal>
    </Card>
  );
}
