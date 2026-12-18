"use client";

import { App, Button, Card, Form, Input, Modal, Select, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDate } from "@/shared/libs/format.lib";

import { createInventory } from "../assets.action";
import { INVENTORY_STATUS_META } from "../assets.constant";
import type { InventoryRow } from "../assets.query";
import { CouncilSelect } from "./council-select";

type Person = { id: string; name: string; title: string; departmentName: string };
type Values = { title: string; countDate: string; departmentId?: string; councilIds: string[] };

export function InventoryPanel({ rows, people, departments, today }: { rows: InventoryRow[]; people: Person[]; departments: { id: string; name: string }[]; today: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(values: Values) {
    setBusy(true);
    const [created, error] = await createInventory({ ...values, departmentId: values.departmentId ?? null });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(`Đã lập phiên kiểm kê ${created.code}`);
    setOpen(false);
    router.push(`/workspace/assets/inventories/${created.id}`);
  }

  return (
    <Card
      title="Kiểm kê tài sản"
      extra={
        <Button
          type="primary"
          onClick={() => {
            form.resetFields();
            form.setFieldsValue({ countDate: today, title: `Kiểm kê tài sản cuối năm ${today.slice(0, 4)}` });
            setOpen(true);
          }}
        >
          Lập phiên kiểm kê
        </Button>
      }
    >
      <Table
        rowKey="id"
        size="small"
        dataSource={rows}
        pagination={false}
        scroll={{ x: 900 }}
        columns={[
          { title: "Số", dataIndex: "code", width: 130, render: (code: string, row) => <Link href={`/workspace/assets/inventories/${row.id}`}>{code}</Link> },
          { title: "Nội dung", dataIndex: "title" },
          { title: "Ngày kiểm kê", dataIndex: "countDate", width: 120, render: (d: string) => formatDate(d) },
          { title: "Phạm vi", dataIndex: "departmentName", width: 180, render: (d: string | null) => d ?? "Toàn công ty" },
          { title: "Tài sản", dataIndex: "lineCount", width: 80, align: "right" },
          { title: "Chênh lệch", dataIndex: "issueCount", width: 100, align: "right", render: (n: number) => (n ? <Tag color="error">{n}</Tag> : 0) },
          {
            title: "Trạng thái",
            dataIndex: "status",
            width: 150,
            render: (s: InventoryRow["status"]) => <Tag color={INVENTORY_STATUS_META[s].color}>{INVENTORY_STATUS_META[s].label}</Tag>,
          },
        ]}
      />
      <Modal title="Lập phiên kiểm kê tài sản" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} okText="Lập phiên" cancelText="Đóng" confirmLoading={busy}>
        <Form<Values> form={form} layout="vertical" requiredMark={false} onFinish={submit}>
          <Form.Item name="title" label="Nội dung" rules={[{ required: true, min: 5, message: "Nhập nội dung tối thiểu 5 ký tự" }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="countDate" label="Ngày kiểm kê" rules={[{ required: true, message: "Chọn ngày" }]}>
            <Input type="date" max={today} />
          </Form.Item>
          <Form.Item name="departmentId" label="Phạm vi" extra="Bỏ trống để kiểm kê toàn bộ tài sản chưa thanh lý">
            <Select allowClear placeholder="Toàn công ty" options={departments.map((d) => ({ value: d.id, label: d.name }))} />
          </Form.Item>
          <Form.Item name="councilIds" label="Ban kiểm kê" rules={[{ required: true, type: "array", min: 2, message: "Chọn ít nhất 2 thành viên" }]}>
            <CouncilSelect people={people} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
