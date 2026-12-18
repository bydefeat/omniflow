"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Checkbox, Form, Input, Modal, Popconfirm, Radio, Select, Table } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { UserOption } from "@/modules/users/users.query";
import { PageHeader } from "@/shared/components/ui/page-header";
import { FUNCTIONAL_ROLES, ROLE_LABELS } from "@/shared/constants/role.constant";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { deleteApprovalLimit, saveApprovalLimit } from "../approvals.action";
import type { ApprovalLimitRow } from "../approvals.query";

const SUBJECT_ROLES = [
  { value: "department_head", label: "Trưởng phòng (người được gán làm trưởng phòng ban)" },
  { value: "approver", label: ROLE_LABELS.approver },
  ...FUNCTIONAL_ROLES,
];

const roleText = (role: string) => SUBJECT_ROLES.find((r) => r.value === role)?.label.split(" (")[0] ?? role;

type Values = { subject: "ROLE" | "USER"; role?: string; userId?: string; maxAmount?: string; unlimited: boolean };

export function ApprovalLimitsManager({ rows, users }: { rows: ApprovalLimitRow[]; users: UserOption[] }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const subject = Form.useWatch("subject", form);
  const unlimited = Form.useWatch("unlimited", form);

  async function save() {
    const values = await form.validateFields();
    setSaving(true);
    const [, error] = await saveApprovalLimit({
      subject: values.subject,
      role: values.role ?? null,
      userId: values.userId ?? null,
      maxAmount: values.unlimited ? null : (values.maxAmount ?? "").replace(/\D/g, ""),
    });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu hạn mức");
    setOpen(false);
    router.refresh();
  }

  function edit(row?: ApprovalLimitRow) {
    form.resetFields();
    form.setFieldsValue(
      row
        ? {
            subject: row.role ? "ROLE" : "USER",
            role: row.role ?? undefined,
            userId: row.userId ?? undefined,
            maxAmount: row.maxAmount ?? undefined,
            unlimited: row.maxAmount === null,
          }
        : { subject: "ROLE", unlimited: false },
    );
    setOpen(true);
  }

  async function remove(id: string) {
    const [, error] = await deleteApprovalLimit({ id });
    if (error) return message.error(error.message);
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title="Hạn mức phê duyệt"
        subtitle="Số tiền tối đa mỗi cấp được duyệt; đơn vượt hạn mức tự thêm cấp trên vào lộ trình"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => edit()}>
            Thêm hạn mức
          </Button>
        }
      />
      <Alert
        type="info"
        showIcon
        className="!mb-4"
        title="Cách tính"
        description="Hạn mức của một người: dòng riêng của người đó nếu có, ngược lại là hạn mức cao nhất trong các vai trò họ giữ. Người không có dòng nào thì không được duyệt khoản tiền nào. Duyệt thay theo ủy quyền tính theo hạn mức người ủy quyền. Để trống bảng này thì không áp dụng hạn mức."
      />
      <Table
        rowKey="id"
        dataSource={rows}
        pagination={false}
        columns={[
          {
            title: "Áp dụng cho",
            render: (_, row) => (row.role ? `Vai trò: ${roleText(row.role)}` : `Người: ${row.userName}`),
          },
          {
            title: "Hạn mức tối đa",
            align: "right",
            render: (_, row) => (row.maxAmount === null ? "Không giới hạn" : formatVnd(row.maxAmount)),
          },
          { title: "Cập nhật", render: (_, row) => formatDateTime(row.updatedAt) },
          {
            title: "",
            width: 140,
            render: (_, row) => (
              <div className="flex gap-1">
                <Button size="small" onClick={() => edit(row)}>
                  Sửa
                </Button>
                <Popconfirm title="Xóa hạn mức này?" okText="Xóa" cancelText="Không" onConfirm={() => remove(row.id)}>
                  <Button size="small" danger icon={<DeleteOutlined />} aria-label="Xóa" />
                </Popconfirm>
              </div>
            ),
          },
        ]}
      />
      <Modal title="Hạn mức phê duyệt" open={open} onCancel={() => setOpen(false)} onOk={save} confirmLoading={saving} okText="Lưu" cancelText="Hủy">
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="subject" label="Áp dụng theo">
            <Radio.Group
              options={[
                { value: "ROLE", label: "Vai trò / chức danh" },
                { value: "USER", label: "Một người cụ thể" },
              ]}
            />
          </Form.Item>
          {subject === "USER" ? (
            <Form.Item name="userId" label="Người" rules={[{ required: true, message: "Chọn người" }]}>
              <Select
                showSearch
                optionFilterProp="label"
                options={users.map((u) => ({ value: u.id, label: `${u.name} (${u.employeeCode})` }))}
              />
            </Form.Item>
          ) : (
            <Form.Item name="role" label="Vai trò" rules={[{ required: true, message: "Chọn vai trò" }]}>
              <Select options={SUBJECT_ROLES.map((r) => ({ value: r.value, label: r.label }))} />
            </Form.Item>
          )}
          <Form.Item name="unlimited" valuePropName="checked">
            <Checkbox>Không giới hạn</Checkbox>
          </Form.Item>
          {!unlimited && (
            <Form.Item
              name="maxAmount"
              label="Số tiền tối đa (đồng)"
              normalize={(v: string) => v.replace(/\D/g, "").slice(0, 18)}
              rules={[{ required: true, message: "Nhập số tiền" }]}
              extra={(() => {
                const v = form.getFieldValue("maxAmount") as string | undefined;
                return v ? formatVnd(v) : null;
              })()}
            >
              <Input inputMode="numeric" placeholder="20000000" suffix="đ" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </>
  );
}
