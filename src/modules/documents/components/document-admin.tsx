"use client";

import { FilePdfOutlined } from "@ant-design/icons";
import { App, Button, Card, Form, Input, InputNumber, Select, Table, Tag } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createRegister, saveOrganizationSettings } from "../documents.action";
import type { OrganizationSettingsView, RegisterRow } from "../documents.query";

export function RegistersManager({ registers, year }: { registers: RegisterRow[]; year: number }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<{ year: number; direction: "OUT" | "IN"; code: string; name: string }>();
  return (
    <div className="space-y-4">
      <Card title="Sổ đăng ký văn bản">
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={registers}
          columns={[
            { title: "Năm", dataIndex: "year", width: 80 },
            { title: "Loại sổ", dataIndex: "direction", width: 130, render: (d: string) => (d === "OUT" ? <Tag color="blue">Văn bản đi</Tag> : <Tag color="purple">Văn bản đến</Tag>) },
            { title: "Mã sổ", dataIndex: "code", width: 120 },
            { title: "Tên sổ", dataIndex: "name" },
            { title: "Số đã cấp", dataIndex: "lastNumber", width: 100, render: (n: number) => String(n).padStart(2, "0") },
            {
              key: "pdf",
              width: 120,
              render: (_: unknown, row: RegisterRow) => (
                <a href={`/api/documents/registers/${row.id}/pdf`} target="_blank" rel="noreferrer">
                  <FilePdfOutlined /> In sổ
                </a>
              ),
            },
          ]}
        />
      </Card>
      <Card title="Mở sổ mới">
        <Form
          form={form}
          layout="inline"
          initialValues={{ year, direction: "OUT" }}
          onFinish={async (values) => {
            setSaving(true);
            const [, error] = await createRegister(values);
            setSaving(false);
            if (error) return message.error(error.message);
            message.success("Đã mở sổ");
            form.resetFields();
            router.refresh();
          }}
        >
          <Form.Item name="year" rules={[{ required: true }]}>
            <InputNumber min={2000} max={2100} />
          </Form.Item>
          <Form.Item name="direction">
            <Select className="!w-36" options={[{ value: "OUT", label: "Văn bản đi" }, { value: "IN", label: "Văn bản đến" }]} />
          </Form.Item>
          <Form.Item name="code" rules={[{ required: true, message: "Nhập mã sổ" }]}>
            <Input placeholder="Mã sổ, VD: VBDI-QD" maxLength={30} />
          </Form.Item>
          <Form.Item name="name" rules={[{ required: true, message: "Nhập tên sổ" }]}>
            <Input placeholder="Tên sổ" maxLength={150} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving}>
            Mở sổ
          </Button>
        </Form>
      </Card>
    </div>
  );
}

export function OrganizationSettingsForm({ settings, people }: { settings: OrganizationSettingsView; people: { id: string; name: string }[] }) {
  const { message } = App.useApp();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  return (
    <Card title="Thông tin cơ quan ban hành (thể thức NĐ 30/2020)">
      <Form
        layout="vertical"
        requiredMark={false}
        initialValues={{
          parentName: settings.parentName ?? "",
          name: settings.name,
          abbreviation: settings.abbreviation,
          place: settings.place,
          address: settings.address ?? "",
          phone: settings.phone ?? "",
          email: settings.email ?? "",
          website: settings.website ?? "",
          legalRepresentativeId: settings.legalRepresentativeId ?? undefined,
          legalRepresentativeTitle: settings.legalRepresentativeTitle ?? "",
        }}
        onFinish={async (values) => {
          setSaving(true);
          const [, error] = await saveOrganizationSettings(values);
          setSaving(false);
          if (error) return message.error(error.message);
          message.success("Đã lưu cấu hình văn thư");
          router.refresh();
        }}
      >
        <div className="grid gap-x-4 md:grid-cols-2">
          <Form.Item name="parentName" label="Tên cơ quan chủ quản (để trống nếu không có)">
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="name" label="Tên cơ quan ban hành" rules={[{ required: true, message: "Nhập tên" }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="abbreviation" label="Chữ viết tắt tên cơ quan (dùng trong ký hiệu)" rules={[{ required: true, message: "Nhập chữ viết tắt" }]}>
            <Input maxLength={20} placeholder="OMF" />
          </Form.Item>
          <Form.Item name="place" label="Địa danh ghi trên văn bản" rules={[{ required: true, message: "Nhập địa danh" }]}>
            <Input maxLength={100} placeholder="Hà Nội" />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input maxLength={300} />
          </Form.Item>
          <Form.Item name="phone" label="Điện thoại">
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="email" label="Email">
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="website" label="Website">
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="legalRepresentativeId" label="Người đại diện theo pháp luật (chịu trách nhiệm chữ ký số cơ quan)">
            <Select allowClear showSearch={{ optionFilterProp: "label" }} options={people.map((p) => ({ value: p.id, label: p.name }))} />
          </Form.Item>
          <Form.Item name="legalRepresentativeTitle" label="Chức danh người đại diện">
            <Input maxLength={150} placeholder="Tổng giám đốc" />
          </Form.Item>
        </div>
        <Button type="primary" htmlType="submit" loading={saving}>
          Lưu cấu hình
        </Button>
      </Form>
    </Card>
  );
}
