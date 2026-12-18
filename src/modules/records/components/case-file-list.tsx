"use client";

import { Alert, App, Button, Card, Form, Input, Modal, Select, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate } from "@/shared/libs/format.lib";

import { createCaseFile } from "../records.action";
import { CASE_FILE_STATUS_META, RETENTION_OPTIONS } from "../records.constant";
import type { CaseFileRow } from "../records.query";
import { archiveOverdue } from "../records.service";
import type { CaseFileInput } from "../records.validation";

type Props = {
  year: number;
  years: number[];
  rows: CaseFileRow[];
  canCreate: boolean;
  clerk: boolean;
  overdue: number;
  departments: { id: string; name: string }[];
  people: { id: string; name: string; departmentName: string }[];
};

export function CaseFileList({ year, years, rows, canCreate, clerk, overdue, departments, people }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<CaseFileInput>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const yearOptions = [...new Set([year, new Date().getFullYear(), ...years])].sort((a, b) => b - a);

  async function submit(values: CaseFileInput) {
    setBusy(true);
    const [created, error] = await createCaseFile({ ...values, year });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã lập hồ sơ");
    setOpen(false);
    router.push(`/workspace/records/${created.id}`);
  }

  return (
    <>
      <PageHeader
        title={`Danh mục hồ sơ năm ${year}`}
        subtitle="Lập hồ sơ công việc, kết thúc và nộp lưu vào Lưu trữ cơ quan theo Nghị định 30/2020/NĐ-CP"
        extra={
          <>
            <Select
              value={year}
              style={{ width: 130 }}
              options={yearOptions.map((y) => ({ value: y, label: `Năm ${y}` }))}
              onChange={(y) => router.push(`/workspace/records?year=${y}`)}
            />
            <a href={`/api/records/catalog?year=${year}`} target="_blank" rel="noreferrer">
              <Button>In danh mục</Button>
            </a>
            {canCreate && (
              <Button
                type="primary"
                onClick={() => {
                  form.resetFields();
                  form.setFieldsValue({ retention: "10 năm", ownerDepartmentId: departments.length === 1 ? departments[0].id : undefined });
                  setOpen(true);
                }}
              >
                Lập hồ sơ
              </Button>
            )}
          </>
        }
      />
      {clerk && overdue > 0 && (
        <Alert
          className="mb-4"
          type="warning"
          showIcon
          title={`${overdue} hồ sơ đã kết thúc quá 01 năm nhưng chưa nộp lưu vào Lưu trữ cơ quan`}
        />
      )}
      <Card>
        <Table
          rowKey="id"
          size="small"
          dataSource={rows}
          pagination={false}
          scroll={{ x: 1000 }}
          columns={[
            { title: "Số, ký hiệu", dataIndex: "code", width: 110, render: (code: string, row) => <Link href={`/workspace/records/${row.id}`}>{code}</Link> },
            { title: "Tiêu đề hồ sơ", dataIndex: "title" },
            { title: "Thời hạn bảo quản", dataIndex: "retention", width: 130 },
            {
              title: "Đơn vị / người lập",
              width: 220,
              render: (_: unknown, row) => (
                <div>
                  <div>{row.departmentName}</div>
                  <div className="text-xs text-gray-500">{row.keeperName}</div>
                </div>
              ),
            },
            { title: "Số văn bản", dataIndex: "itemCount", width: 100, align: "right" },
            {
              title: "Trạng thái",
              width: 190,
              render: (_: unknown, row) => (
                <div>
                  <Tag color={CASE_FILE_STATUS_META[row.status].color}>{CASE_FILE_STATUS_META[row.status].label}</Tag>
                  {row.status === "ARCHIVED" && <div className="text-xs text-gray-500">ngày {formatDate(row.archivedAt)}</div>}
                  {row.status === "CLOSED" && archiveOverdue(row.closedAt ? new Date(row.closedAt) : null) && (
                    <Tag color="error">Quá hạn nộp lưu</Tag>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        title={`Lập hồ sơ năm ${year}`}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="Lập hồ sơ"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Form<CaseFileInput> form={form} layout="vertical" requiredMark={false} onFinish={submit}>
          <Form.Item name="code" label="Số, ký hiệu hồ sơ" rules={[{ required: true, message: "Nhập số, ký hiệu" }]} extra="Ví dụ: 01.HC, 05.IT">
            <Input maxLength={30} />
          </Form.Item>
          <Form.Item name="title" label="Tiêu đề hồ sơ" rules={[{ required: true, min: 5, message: "Nhập tiêu đề tối thiểu 5 ký tự" }]}>
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
          <Form.Item name="retention" label="Thời hạn bảo quản" rules={[{ required: true }]}>
            <Select options={RETENTION_OPTIONS.map((r) => ({ value: r, label: r }))} />
          </Form.Item>
          <Form.Item name="ownerDepartmentId" label="Đơn vị lập hồ sơ" rules={[{ required: true, message: "Chọn đơn vị" }]}>
            <Select options={departments.map((d) => ({ value: d.id, label: d.name }))} />
          </Form.Item>
          <Form.Item name="keeperId" label="Người lập hồ sơ" rules={[{ required: true, message: "Chọn người lập hồ sơ" }]}>
            <Select
              showSearch={{ optionFilterProp: "label" }}
              options={people.map((p) => ({ value: p.id, label: `${p.name} · ${p.departmentName}` }))}
            />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
