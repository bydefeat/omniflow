"use client";

import { Alert, App, Button, Card, Form, Input, Modal, Popconfirm, Select, Table, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate } from "@/shared/libs/format.lib";

import { createArchiveTransfer, createCaseFile } from "../records.action";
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
  canDestroy: boolean;
  overdue: number;
  departments: { id: string; name: string }[];
  people: { id: string; name: string; departmentName: string }[];
};

export function CaseFileList({ year, years, rows, canCreate, clerk, canDestroy, overdue, departments, people }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<CaseFileInput>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<CaseFileRow[]>([]);
  const selectedDepartments = new Set(selected.map((r) => r.departmentId));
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

  async function transfer() {
    setBusy(true);
    const [created, error] = await createArchiveTransfer({ caseFileIds: selected.map((r) => r.id) });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(`Đã lập biên bản giao nhận ${created.code}, chờ hai bên ký`);
    setSelected([]);
    router.push(`/workspace/signing/${created.envelopeId}`);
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
            {canDestroy && (
              <Link href="/workspace/records/destructions">
                <Button>Hồ sơ hết hạn, tiêu hủy</Button>
              </Link>
            )}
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
      <Card
        extra={
          clerk && (
            <span className="flex items-center gap-2">
              {selectedDepartments.size > 1 && <span className="text-xs text-red-500">Chọn hồ sơ của cùng một đơn vị</span>}
              <Popconfirm
                title="Lập Biên bản giao nhận hồ sơ, tài liệu kèm Mục lục hồ sơ và gửi hai bên ký số?"
                okText="Lập biên bản"
                cancelText="Không"
                onConfirm={transfer}
                disabled={selected.length === 0 || selectedDepartments.size > 1}
              >
                <Button loading={busy} disabled={selected.length === 0 || selectedDepartments.size > 1}>
                  Lập biên bản giao nhận ({selected.length})
                </Button>
              </Popconfirm>
            </span>
          )
        }
      >
        <Table
          rowKey="id"
          size="small"
          dataSource={rows}
          pagination={false}
          scroll={{ x: 1000 }}
          rowSelection={
            clerk
              ? {
                  selectedRowKeys: selected.map((r) => r.id),
                  getCheckboxProps: (row) => ({ disabled: row.status !== "CLOSED" || Boolean(row.archiveTransferId) || row.itemCount === 0 }),
                  onChange: (_, picked) => setSelected(picked),
                }
              : undefined
          }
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
                  {row.status === "CLOSED" && row.archiveTransferId && <Tag color="processing">Chờ ký giao nhận</Tag>}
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
