"use client";

import { DeleteOutlined, PlusOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Form, Input, InputNumber, Select, Space, Typography, Upload } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";

import { createSigningEnvelope } from "../signing.action";
import { MODE_LABELS, SIGNING_ACCEPT, SIGNING_UPLOAD_MAX_BYTES } from "../signing.constant";
import type { SignerOption } from "../signing.query";
import type { EnvelopeSignerValues } from "../signing.validation";

type Values = {
  title: string;
  note?: string;
  file: UploadFile[];
  signers: EnvelopeSignerValues[];
  sealSignerId?: string;
};

type Props = {
  viewerId: string;
  users: SignerOption[];
  sealCandidates: { id: string; name: string; label: string }[];
};

export function EnvelopeForm({ viewerId, users, sealCandidates }: Props) {
  const { message } = App.useApp();
  const router = useRouter();
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const titleOf = (id: string) => users.find((u) => u.id === id)?.title ?? "";
  const userOptions = users.map((u) => ({ value: u.id, label: `${u.name} (${u.email})` }));

  async function submit(values: Values) {
    const file = values.file?.[0]?.originFileObj;
    if (!file) return message.error("Vui lòng chọn tệp");
    const data = new FormData();
    data.set("title", values.title);
    if (values.note) data.set("note", values.note);
    data.set("file", file);
    data.set("signers", JSON.stringify(values.signers));
    if (values.sealSignerId) data.set("sealSignerId", values.sealSignerId);
    setSaving(true);
    const [result, error] = await createSigningEnvelope(data);
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã trình ký");
    router.push(`/workspace/signing/${result.id}`);
  }

  return (
    <>
      <PageHeader title="Trình ký tài liệu" />
      <Card>
        <Form<Values>
          form={form}
          layout="vertical"
          requiredMark={false}
          onFinish={submit}
          initialValues={{ signers: [{ userId: viewerId, stepOrder: 1, mode: "DIRECT", title: titleOf(viewerId) || "Người đề nghị" }] }}
        >
          <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, message: "Vui lòng nhập tiêu đề" }]}>
            <Input maxLength={200} placeholder="Đơn xin nghỉ phép từ 22/12 đến 24/12/2026" />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú cho người ký">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
          <Form.Item
            name="file"
            label="Tệp cần ký"
            valuePropName="fileList"
            getValueFromEvent={(e) => e?.fileList?.slice(-1)}
            extra="PDF (giữ nguyên, kể cả chữ ký có sẵn), Word/ODT/RTF (chuyển sang PDF bằng LibreOffice) hoặc ảnh PNG/JPG (đặt vào trang A4). Tối đa 10 MB. Văn bản điện tử ký số theo NĐ 30/2020 trình bày ở định dạng PDF."
            rules={[{ required: true, message: "Vui lòng chọn tệp" }]}
          >
            <Upload
              accept={SIGNING_ACCEPT}
              maxCount={1}
              beforeUpload={(file) => {
                if (file.size > SIGNING_UPLOAD_MAX_BYTES) {
                  message.error("Tệp tối đa 10 MB");
                  return Upload.LIST_IGNORE;
                }
                return false;
              }}
            >
              <Button icon={<UploadOutlined />}>Chọn tệp</Button>
            </Upload>
          </Form.Item>

          <Typography.Title level={5}>Người ký theo thứ tự</Typography.Title>
          <Typography.Paragraph type="secondary">
            Bước nhỏ ký trước. Những người cùng số bước ký song song, ai ký trước cũng được; đủ người mới chuyển bước sau.
          </Typography.Paragraph>
          <Form.List name="signers">
            {(fields, { add, remove }) => (
              <Space orientation="vertical" className="w-full">
                {fields.map((field) => (
                  <Space key={field.key} wrap align="start">
                    <Form.Item name={[field.name, "stepOrder"]} label="Bước" rules={[{ required: true }]}>
                      <InputNumber min={1} max={20} style={{ width: 80 }} />
                    </Form.Item>
                    <Form.Item name={[field.name, "userId"]} label="Người ký" rules={[{ required: true, message: "Chọn người ký" }]}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        options={userOptions}
                        style={{ width: 280 }}
                        onChange={(id: string) => form.setFieldValue(["signers", field.name, "title"], titleOf(id))}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, "title"]} label="Chức danh" rules={[{ required: true, message: "Nhập chức danh" }]}>
                      <Input style={{ width: 220 }} maxLength={100} />
                    </Form.Item>
                    <Form.Item name={[field.name, "mode"]} label="Hình thức" initialValue="DIRECT">
                      <Select style={{ width: 180 }} options={Object.entries(MODE_LABELS).map(([value, label]) => ({ value, label }))} />
                    </Form.Item>
                    <Button className="!mt-[30px]" icon={<DeleteOutlined />} onClick={() => remove(field.name)} disabled={fields.length === 1} />
                  </Space>
                ))}
                <Button
                  icon={<PlusOutlined />}
                  onClick={() => {
                    const signers = form.getFieldValue("signers") as EnvelopeSignerValues[];
                    add({ stepOrder: Math.max(0, ...signers.map((s) => s.stepOrder ?? 0)) + 1, mode: "DIRECT" });
                  }}
                >
                  Thêm người ký
                </Button>
              </Space>
            )}
          </Form.List>

          <Typography.Title level={5} className="!mt-6">
            Đóng dấu số của tổ chức (tùy chọn)
          </Typography.Title>
          {sealCandidates.length ? (
            <Form.Item name="sealSignerId" extra="Chỉ người đại diện theo pháp luật hoặc người được ủy quyền bằng văn bản còn hiệu lực. Ký sau cùng.">
              <Select allowClear placeholder="Không đóng dấu" options={sealCandidates.map((c) => ({ value: c.id, label: c.label }))} style={{ maxWidth: 480 }} />
            </Form.Item>
          ) : (
            <Alert type="info" showIcon message="Chưa khai báo người đại diện theo pháp luật nên chưa đóng dấu số được." className="!mb-4" />
          )}
          <Button type="primary" htmlType="submit" loading={saving}>
            Trình ký
          </Button>
        </Form>
      </Card>
    </>
  );
}
