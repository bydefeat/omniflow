"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Checkbox, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Select, Table, Tabs, Tag } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate } from "@/shared/libs/format.lib";

import { deleteHoliday, saveHoliday, saveLeaveBalance } from "../leave.action";
import type { HolidayRow, LeaveBalanceRow } from "../leave.query";
import { formatDays } from "../leave.service";

type BalanceValues = {
  hiredOn?: Dayjs | null;
  seniorityFrom?: Dayjs | null;
  override: boolean;
  entitledDays?: number | null;
  carriedDays: number;
  adjustment: number;
  note?: string;
};

type HolidayValues = { date: Dayjs; name: string; confirmed: boolean };

export function LeaveAdmin({ year, rows, holidays }: { year: number; rows: LeaveBalanceRow[]; holidays: HolidayRow[] }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [balanceForm] = Form.useForm<BalanceValues>();
  const [holidayForm] = Form.useForm<HolidayValues>();
  const [editing, setEditing] = useState<LeaveBalanceRow | null>(null);
  const [addingHoliday, setAddingHoliday] = useState(false);
  const [saving, setSaving] = useState(false);
  const override = Form.useWatch("override", balanceForm);

  function edit(row: LeaveBalanceRow) {
    balanceForm.setFieldsValue({
      hiredOn: row.hiredOn ? dayjs(row.hiredOn) : null,
      seniorityFrom: row.seniorityFrom ? dayjs(row.seniorityFrom) : null,
      override: row.overridden,
      entitledDays: row.entitled,
      carriedDays: row.carried,
      adjustment: row.adjustment,
      note: row.note ?? undefined,
    });
    setEditing(row);
  }

  async function saveBalance() {
    if (!editing) return;
    const values = await balanceForm.validateFields();
    setSaving(true);
    const [, error] = await saveLeaveBalance({
      userId: editing.id,
      year,
      hiredOn: values.hiredOn ? values.hiredOn.format("YYYY-MM-DD") : null,
      seniorityFrom: values.seniorityFrom ? values.seniorityFrom.format("YYYY-MM-DD") : null,
      entitledDays: values.override ? (values.entitledDays ?? 0) : null,
      carriedDays: values.carriedDays ?? 0,
      adjustment: values.adjustment ?? 0,
      note: values.note,
    });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu ngày phép");
    setEditing(null);
    router.refresh();
  }

  async function addHoliday() {
    const values = await holidayForm.validateFields();
    setSaving(true);
    const [, error] = await saveHoliday({ date: values.date.format("YYYY-MM-DD"), name: values.name, confirmed: values.confirmed });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu ngày nghỉ lễ");
    setAddingHoliday(false);
    router.refresh();
  }

  async function removeHoliday(date: string) {
    const [, error] = await deleteHoliday({ date });
    if (error) return message.error(error.message);
    router.refresh();
  }

  async function confirmHoliday(row: HolidayRow) {
    const [, error] = await saveHoliday({ date: row.date, name: row.name, confirmed: true });
    if (error) return message.error(error.message);
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title="Nghỉ phép & ngày lễ"
        subtitle="Số ngày phép năm của nhân viên và lịch nghỉ lễ dùng để tính ngày công, hạn xử lý đơn"
        extra={
          <Select
            value={year}
            onChange={(next) => router.push(`/administrator/leave?year=${next}`)}
            options={[year - 1, year, year + 1].map((y) => ({ value: y, label: `Năm ${y}` }))}
          />
        }
      />
      <Tabs
        items={[
          {
            key: "balances",
            label: "Ngày phép năm",
            children: (
              <>
                <Alert
                  type="info"
                  showIcon
                  className="!mb-4"
                  title="Cách tính"
                  description="12 ngày/năm (Điều 113 BLLĐ 2019), cộng 1 ngày cho mỗi đủ 5 năm làm việc tính đến 31/12 (Điều 114), thâm niên tính từ ngày vào làm hoặc mốc “Tính thâm niên từ” nếu có thời gian thử việc, học nghề trước đó (Điều 65 NĐ 145/2020). Người vào làm trong năm được tính theo tỷ lệ số tháng làm việc; tháng vào làm từ ngày 15 trở về trước được tính đủ tháng. Chỉ đơn Nghỉ phép năm trừ vào số dư, trừ khi đơn được duyệt bước cuối và hoàn lại khi đơn bị hủy."
                />
                <Table
                  rowKey="id"
                  dataSource={rows}
                  pagination={{ pageSize: 20 }}
                  scroll={{ x: 900 }}
                  columns={[
                    { title: "Nhân viên", render: (_, row) => `${row.name} (${row.employeeCode})` },
                    { title: "Ngày vào làm", dataIndex: "hiredOn", render: (v: string | null) => (v ? formatDate(v) : "—") },
                    {
                      title: "Tính thâm niên từ",
                      render: (_, row) => (row.seniorityFrom ? formatDate(row.seniorityFrom) : row.hiredOn ? formatDate(row.hiredOn) : "—"),
                    },
                    {
                      title: "Được hưởng",
                      align: "right",
                      render: (_, row) => (
                        <span>
                          {row.entitled}
                          {row.overridden && <Tag className="!ml-2">tùy chỉnh</Tag>}
                        </span>
                      ),
                    },
                    { title: "Chuyển năm trước", dataIndex: "carried", align: "right" },
                    { title: "Điều chỉnh", dataIndex: "adjustment", align: "right" },
                    { title: "Đã nghỉ", dataIndex: "used", align: "right", render: formatDays },
                    { title: "Chờ duyệt", dataIndex: "pending", align: "right", render: formatDays },
                    {
                      title: "Còn lại",
                      dataIndex: "remaining",
                      align: "right",
                      render: (v: number) => <span className={v < 0 ? "font-semibold text-red-600" : "font-semibold"}>{formatDays(v)}</span>,
                    },
                    {
                      title: "",
                      width: 90,
                      render: (_, row) => (
                        <Button size="small" onClick={() => edit(row)}>
                          Điều chỉnh
                        </Button>
                      ),
                    },
                  ]}
                />
              </>
            ),
          },
          {
            key: "holidays",
            label: "Ngày nghỉ lễ",
            children: (
              <>
                <div className="mb-4 flex justify-end">
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => {
                      holidayForm.resetFields();
                      holidayForm.setFieldsValue({ confirmed: true });
                      setAddingHoliday(true);
                    }}
                  >
                    Thêm ngày nghỉ
                  </Button>
                </div>
                <Table
                  rowKey="date"
                  dataSource={holidays}
                  pagination={false}
                  locale={{ emptyText: "Chưa có ngày nghỉ lễ nào trong năm" }}
                  columns={[
                    { title: "Ngày", dataIndex: "date", width: 140, render: (v: string) => formatDate(v) },
                    { title: "Tên", dataIndex: "name" },
                    {
                      title: "Trạng thái",
                      width: 200,
                      render: (_, row) =>
                        row.confirmed ? (
                          <Tag color="green">Chính thức</Tag>
                        ) : (
                          <span className="flex items-center gap-2">
                            <Tag color="orange">Dự kiến</Tag>
                            <Button size="small" type="link" onClick={() => confirmHoliday(row)}>
                              Xác nhận
                            </Button>
                          </span>
                        ),
                    },
                    {
                      title: "",
                      width: 60,
                      render: (_, row) => (
                        <Popconfirm title="Xóa ngày nghỉ này?" okText="Xóa" cancelText="Không" onConfirm={() => removeHoliday(row.date)}>
                          <Button size="small" danger icon={<DeleteOutlined />} aria-label="Xóa" />
                        </Popconfirm>
                      ),
                    },
                  ]}
                />
              </>
            ),
          },
        ]}
      />
      <Modal
        title={editing ? `Ngày phép năm ${year}: ${editing.name}` : ""}
        open={editing !== null}
        onCancel={() => setEditing(null)}
        onOk={saveBalance}
        confirmLoading={saving}
        okText="Lưu"
        cancelText="Hủy"
      >
        <Form form={balanceForm} layout="vertical" requiredMark={false}>
          <Form.Item name="hiredOn" label="Ngày vào làm" extra="Dùng để tính thâm niên và ngày phép theo tỷ lệ">
            <DatePicker className="w-full" format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item
            name="seniorityFrom"
            label="Tính thâm niên từ ngày"
            extra="Để trống thì lấy ngày vào làm. Nhập ngày bắt đầu thử việc, học nghề hoặc thời gian làm việc trước đó được tính (Điều 65 khoản 1, 2 Nghị định 145/2020/NĐ-CP)"
          >
            <DatePicker className="w-full" format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="override" valuePropName="checked">
            <Checkbox>Tự nhập số ngày được hưởng (thay cho cách tính theo luật: {editing?.autoEntitled ?? 0} ngày)</Checkbox>
          </Form.Item>
          {override && (
            <Form.Item name="entitledDays" label="Số ngày được hưởng" rules={[{ required: true, message: "Nhập số ngày" }]}>
              <InputNumber className="!w-full" min={0} max={60} precision={0} />
            </Form.Item>
          )}
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Form.Item name="carriedDays" label="Chuyển từ năm trước" extra="Theo thỏa thuận (Điều 113 khoản 3)">
              <InputNumber className="!w-full" min={0} max={60} precision={0} />
            </Form.Item>
            <Form.Item name="adjustment" label="Điều chỉnh (+/−)">
              <InputNumber className="!w-full" min={-60} max={60} precision={0} />
            </Form.Item>
          </div>
          <Form.Item name="note" label="Ghi chú">
            <Input maxLength={255} />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title="Ngày nghỉ lễ"
        open={addingHoliday}
        onCancel={() => setAddingHoliday(false)}
        onOk={addHoliday}
        confirmLoading={saving}
        okText="Lưu"
        cancelText="Hủy"
      >
        <Form form={holidayForm} layout="vertical" requiredMark={false}>
          <Form.Item name="date" label="Ngày" rules={[{ required: true, message: "Chọn ngày" }]}>
            <DatePicker className="w-full" format="DD/MM/YYYY" />
          </Form.Item>
          <Form.Item name="name" label="Tên ngày nghỉ" rules={[{ required: true, whitespace: true, message: "Nhập tên" }]}>
            <Input maxLength={150} placeholder="Ví dụ: Nghỉ bù Quốc khánh" />
          </Form.Item>
          <Form.Item name="confirmed" valuePropName="checked">
            <Checkbox>Đã có thông báo chính thức</Checkbox>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
