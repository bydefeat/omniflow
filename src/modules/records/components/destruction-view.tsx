"use client";

import { Alert, App, Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate } from "@/shared/libs/format.lib";

import { cancelDestruction, createDestruction, decideDestruction, destroyRecords } from "../records.action";
import { DESTRUCTION_STATUS_META } from "../records.constant";
import type { DestructionRow, ExpiredFileRow } from "../records.query";

type Person = { id: string; name: string; title: string; departmentName: string };

type Props = {
  viewerId: string;
  clerk: boolean;
  director: boolean;
  today: string;
  expired: ExpiredFileRow[];
  destructions: DestructionRow[];
  people: Person[];
};

type CreateValues = { reason: string; councilIds: string[] };
type DecideValues = { decisionNumber: string; decisionDate: string };
type DestroyValues = { destroyedOn: string; method: string };

export function DestructionView({ viewerId, clerk, director, today, expired, destructions, people }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [createForm] = Form.useForm<CreateValues>();
  const [decideForm] = Form.useForm<DecideValues>();
  const [destroyForm] = Form.useForm<DestroyValues>();
  const [selected, setSelected] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [deciding, setDeciding] = useState<DestructionRow | null>(null);
  const [destroying, setDestroying] = useState<DestructionRow | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<readonly [unknown, { message: string } | null]>, success: string, done?: () => void) {
    setBusy(true);
    const [, error] = await action();
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(success);
    done?.();
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title="Tiêu hủy tài liệu hết giá trị"
        subtitle="Hồ sơ đã nộp lưu, hết thời hạn bảo quản; Hội đồng xác định giá trị tài liệu thẩm định, người đứng đầu quyết định hủy"
        backHref="/workspace/records"
      />
      <div className="space-y-6">
        <Card
          title={`Hồ sơ đã hết thời hạn bảo quản (${expired.length})`}
          extra={
            clerk && (
              <Button
                type="primary"
                disabled={selected.length === 0}
                onClick={() => {
                  createForm.resetFields();
                  setCreating(true);
                }}
              >
                Đưa ra Hội đồng xét hủy ({selected.length})
              </Button>
            )
          }
        >
          <Alert className="mb-4" type="info" showIcon title="Hồ sơ bảo quản vĩnh viễn không bao giờ xuất hiện trong danh sách này và không thể bị hủy." />
          <Table
            rowKey="id"
            size="small"
            dataSource={expired}
            pagination={false}
            scroll={{ x: 900 }}
            rowSelection={clerk ? { selectedRowKeys: selected, onChange: (keys) => setSelected(keys as string[]) } : undefined}
            columns={[
              { title: "Hồ sơ", width: 120, render: (_: unknown, r: ExpiredFileRow) => <Link href={`/workspace/records/${r.id}`}>{`${r.code}/${r.year}`}</Link> },
              { title: "Tiêu đề", dataIndex: "title" },
              { title: "Đơn vị", dataIndex: "departmentName", width: 180 },
              { title: "Thời hạn", dataIndex: "retention", width: 100 },
              { title: "Kết thúc", dataIndex: "closedAt", width: 110, render: (d: Date) => formatDate(d) },
              { title: "Hết hạn từ", dataIndex: "expiresOn", width: 110, render: (d: string) => formatDate(d) },
            ]}
          />
        </Card>
        <Card title="Các đợt xét hủy">
          <Table
            rowKey="id"
            size="small"
            dataSource={destructions}
            pagination={false}
            scroll={{ x: 1100 }}
            columns={[
              { title: "Số", dataIndex: "code", width: 130 },
              { title: "Số hồ sơ", dataIndex: "fileCount", width: 90, align: "right" },
              { title: "Lý do", dataIndex: "reason" },
              {
                title: "Quyết định / hủy",
                width: 240,
                render: (_: unknown, r: DestructionRow) => (
                  <div className="text-xs">
                    {r.decisionNumber && (
                      <div>
                        QĐ {r.decisionNumber} ngày {formatDate(r.decisionDate)}
                      </div>
                    )}
                    {r.destroyedOn && (
                      <div>
                        Hủy ngày {formatDate(r.destroyedOn)} · {r.method}
                      </div>
                    )}
                  </div>
                ),
              },
              {
                title: "Trạng thái",
                dataIndex: "status",
                width: 190,
                render: (s: DestructionRow["status"]) => <Tag color={DESTRUCTION_STATUS_META[s].color}>{DESTRUCTION_STATUS_META[s].label}</Tag>,
              },
              {
                key: "actions",
                width: 260,
                render: (_: unknown, r: DestructionRow) => (
                  <Space size={0} wrap>
                    {r.envelopeId && (
                      <Link href={`/workspace/signing/${r.envelopeId}`}>
                        <Button type="link" size="small">
                          {r.status === "APPRAISING" ? "Xem & ký" : "Biên bản Hội đồng"}
                        </Button>
                      </Link>
                    )}
                    {r.status === "APPRAISED" && director && (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => {
                          decideForm.resetFields();
                          decideForm.setFieldsValue({ decisionDate: today });
                          setDeciding(r);
                        }}
                      >
                        Quyết định hủy
                      </Button>
                    )}
                    {r.status === "DECIDED" && clerk && (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => {
                          destroyForm.resetFields();
                          destroyForm.setFieldsValue({ destroyedOn: today, method: "Hủy bằng máy hủy tài liệu, bảo đảm không thể phục hồi" });
                          setDestroying(r);
                        }}
                      >
                        Ghi nhận đã hủy
                      </Button>
                    )}
                    {r.status === "DESTROYED" && (
                      <a href={`/api/records/destructions/${r.id}/pdf`} target="_blank" rel="noreferrer">
                        <Button type="link" size="small">
                          Biên bản hủy
                        </Button>
                      </a>
                    )}
                    {(r.status === "APPRAISING" || r.status === "APPRAISED") && r.createdById === viewerId && (
                      <Popconfirm title="Hủy bỏ đợt xét hủy này?" okText="Hủy bỏ" cancelText="Không" onConfirm={() => run(() => cancelDestruction({ destructionId: r.id }), "Đã hủy bỏ đợt xét hủy")}>
                        <Button type="link" size="small" danger>
                          Hủy bỏ
                        </Button>
                      </Popconfirm>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        </Card>
      </div>
      <Modal
        title="Đưa hồ sơ ra Hội đồng xác định giá trị tài liệu"
        open={creating}
        onCancel={() => setCreating(false)}
        onOk={() => createForm.submit()}
        okText="Lập biên bản và trình Hội đồng ký"
        cancelText="Đóng"
        confirmLoading={busy}
        width={640}
      >
        <Form<CreateValues>
          form={createForm}
          layout="vertical"
          requiredMark={false}
          onFinish={(values) =>
            run(
              () => createDestruction({ ...values, caseFileIds: selected }),
              "Đã gửi Hội đồng ký biên bản",
              () => {
                setCreating(false);
                setSelected([]);
              },
            )
          }
        >
          <p>Đã chọn {selected.length} hồ sơ.</p>
          <Form.Item name="reason" label="Lý do đề nghị hủy" rules={[{ required: true, min: 10, message: "Ghi rõ lý do tối thiểu 10 ký tự" }]}>
            <Input.TextArea rows={3} maxLength={1000} placeholder="Hết thời hạn bảo quản, không còn giá trị tra cứu..." />
          </Form.Item>
          <Form.Item
            name="councilIds"
            label="Hội đồng (người đầu tiên là Chủ tịch, người cuối cùng là Thư ký)"
            rules={[{ required: true, type: "array", min: 3, message: "Chọn ít nhất 3 thành viên" }]}
          >
            <Select
              mode="multiple"
              showSearch={{ optionFilterProp: "label" }}
              options={people.map((p) => ({ value: p.id, label: `${p.name} · ${p.title} · ${p.departmentName}` }))}
            />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={`Quyết định hủy tài liệu ${deciding?.code ?? ""}`}
        open={Boolean(deciding)}
        onCancel={() => setDeciding(null)}
        onOk={() => decideForm.submit()}
        okText="Ghi quyết định"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Form<DecideValues>
          form={decideForm}
          layout="vertical"
          requiredMark={false}
          onFinish={(values) => run(() => decideDestruction({ ...values, destructionId: deciding!.id }), "Đã ghi quyết định hủy", () => setDeciding(null))}
        >
          <Form.Item name="decisionNumber" label="Số quyết định" rules={[{ required: true, min: 3, message: "Nhập số quyết định" }]}>
            <Input maxLength={50} placeholder="05/QĐ-TGĐ" />
          </Form.Item>
          <Form.Item name="decisionDate" label="Ngày quyết định" rules={[{ required: true, message: "Chọn ngày" }]}>
            <Input type="date" max={today} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={`Ghi nhận đã hủy tài liệu ${destroying?.code ?? ""}`}
        open={Boolean(destroying)}
        onCancel={() => setDestroying(null)}
        onOk={() => destroyForm.submit()}
        okText="Ghi nhận"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Form<DestroyValues>
          form={destroyForm}
          layout="vertical"
          requiredMark={false}
          onFinish={(values) => run(() => destroyRecords({ ...values, destructionId: destroying!.id }), "Đã ghi nhận hủy tài liệu", () => setDestroying(null))}
        >
          <Form.Item name="destroyedOn" label="Ngày hủy" rules={[{ required: true, message: "Chọn ngày" }]}>
            <Input type="date" max={today} />
          </Form.Item>
          <Form.Item name="method" label="Phương thức hủy" rules={[{ required: true, min: 3, message: "Ghi phương thức hủy" }]}>
            <Input maxLength={200} />
          </Form.Item>
          <p className="text-xs text-gray-500">Hồ sơ chuyển sang trạng thái Đã tiêu hủy; thông tin mô tả, số và ngày quyết định được giữ lại để tra cứu.</p>
        </Form>
      </Modal>
    </>
  );
}
