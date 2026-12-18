"use client";

import { App, Button, Form, Input, Modal, Switch, Table, Tag } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { saveSupplierAction } from "../finance.action";
import type { SupplierRow } from "../finance.query";

type Values = {
  taxCode: string;
  name: string;
  address?: string;
  bankName?: string;
  bankAccountNo?: string;
  beneficiaryName?: string;
  isActive: boolean;
};

export function SupplierManager({ rows, canEdit }: { rows: SupplierRow[]; canEdit: boolean }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);
  const [saving, setSaving] = useState(false);

  function open(row: SupplierRow | "new") {
    setEditing(row);
    form.setFieldsValue(
      row === "new"
        ? { taxCode: "", name: "", address: "", bankName: "", bankAccountNo: "", beneficiaryName: "", isActive: true }
        : { ...row, address: row.address ?? "", bankName: row.bankName ?? "", beneficiaryName: row.beneficiaryName ?? "", bankAccountNo: "" },
    );
  }

  async function save(values: Values) {
    setSaving(true);
    const [, error] = await saveSupplierAction({ ...values, id: editing && editing !== "new" ? editing.id : undefined });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu nhà cung cấp");
    setEditing(null);
    router.refresh();
  }

  return (
    <>
      {canEdit && (
        <div className="mb-4 flex justify-end">
          <Button type="primary" onClick={() => open("new")}>
            Thêm nhà cung cấp
          </Button>
        </div>
      )}
      <Table
        rowKey="id"
        size="small"
        dataSource={rows}
        columns={[
          { title: "Mã số thuế", dataIndex: "taxCode", width: 140 },
          { title: "Tên", dataIndex: "name" },
          { title: "Địa chỉ", dataIndex: "address" },
          {
            title: "Tài khoản",
            render: (_, r) => (r.bankAccountLast4 ? `****${r.bankAccountLast4} · ${r.bankName} · ${r.beneficiaryName}` : "—"),
          },
          { title: "Trạng thái", width: 120, render: (_, r) => (r.isActive ? <Tag color="success">Đang giao dịch</Tag> : <Tag>Ngừng</Tag>) },
          ...(canEdit
            ? [
                {
                  key: "edit",
                  width: 80,
                  render: (_: unknown, r: SupplierRow) => (
                    <Button type="link" size="small" onClick={() => open(r)}>
                      Sửa
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
      <Modal
        open={editing != null}
        title={editing === "new" ? "Thêm nhà cung cấp" : "Sửa nhà cung cấp"}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        okText="Lưu"
        cancelText="Đóng"
        confirmLoading={saving}
        forceRender
      >
        <Form form={form} layout="vertical" onFinish={save}>
          <div className="grid grid-cols-3 gap-x-3">
            <Form.Item name="taxCode" label="Mã số thuế" rules={[{ required: true, pattern: /^\d{10}(-\d{3})?$/, message: "10 số hoặc 10-3 số" }]}>
              <Input maxLength={14} />
            </Form.Item>
            <Form.Item name="name" label="Tên đơn vị" className="col-span-2" rules={[{ required: true }]}>
              <Input maxLength={300} />
            </Form.Item>
          </div>
          <Form.Item name="address" label="Địa chỉ">
            <Input maxLength={300} />
          </Form.Item>
          <div className="grid grid-cols-3 gap-x-3">
            <Form.Item name="bankName" label="Ngân hàng">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item
              name="bankAccountNo"
              label="Số tài khoản"
              extra={editing && editing !== "new" && editing.bankAccountLast4 ? `Đang lưu ****${editing.bankAccountLast4}; để trống nếu không đổi` : "Được mã hóa khi lưu"}
              rules={[{ pattern: /^[\d\s]{6,30}$/, message: "6–20 chữ số" }]}
            >
              <Input maxLength={30} autoComplete="off" />
            </Form.Item>
            <Form.Item name="beneficiaryName" label="Tên người thụ hưởng">
              <Input maxLength={200} />
            </Form.Item>
          </div>
          <Form.Item name="isActive" label="Đang giao dịch" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
