"use client";

import { UploadOutlined } from "@ant-design/icons";
import { App, Button, Card, DatePicker, Form, Input, Select, Upload, type UploadFile } from "antd";
import type { Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { registerIncoming } from "../documents.action";
import { URGENCIES, URGENCY_META } from "../documents.constant";

type Values = {
  senderName: string;
  originalSymbol: string;
  originalDate: Dayjs;
  kindName: string;
  subject: string;
  urgency: (typeof URGENCIES)[number];
  leaderId?: string;
  file: UploadFile[];
};

export function IncomingForm({ leaders }: { leaders: { id: string; name: string; title: string }[] }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);

  async function submit(values: Values) {
    const file = values.file?.[0]?.originFileObj;
    if (!file) return message.error("Vui lòng chọn tệp văn bản đến");
    const data = new FormData();
    data.set("senderName", values.senderName);
    data.set("originalSymbol", values.originalSymbol);
    data.set("originalDate", values.originalDate.format("YYYY-MM-DD"));
    data.set("kindName", values.kindName);
    data.set("subject", values.subject);
    data.set("urgency", values.urgency);
    data.set("leaderId", values.leaderId ?? "");
    data.set("file", file);
    setSaving(true);
    const [result, error] = await registerIncoming(data);
    setSaving(false);
    if (error) return message.error(error.message);
    message.success(`Đã vào sổ, số đến ${String(result.arrivalNumber).padStart(2, "0")}`);
    router.push(`/workspace/documents/incoming/${result.id}`);
  }

  return (
    <Card>
      <Form<Values> layout="vertical" requiredMark={false} initialValues={{ urgency: "NORMAL", kindName: "Công văn" }} onFinish={submit}>
        <div className="grid gap-x-4 md:grid-cols-2">
          <Form.Item name="senderName" label="Cơ quan, tổ chức gửi (tác giả)" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập" }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="kindName" label="Tên loại văn bản" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập" }]}>
            <Select
              showSearch
              options={["Công văn", "Quyết định", "Thông báo", "Tờ trình", "Kế hoạch", "Báo cáo", "Giấy mời", "Hợp đồng"].map((v) => ({ value: v, label: v }))}
            />
          </Form.Item>
          <Form.Item name="originalSymbol" label="Số, ký hiệu văn bản" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập" }]}>
            <Input maxLength={60} placeholder="1520/CTHN-TTHT" />
          </Form.Item>
          <Form.Item name="originalDate" label="Ngày văn bản" rules={[{ required: true, message: "Vui lòng chọn ngày" }]}>
            <DatePicker format="DD/MM/YYYY" className="w-full" />
          </Form.Item>
        </div>
        <Form.Item name="subject" label="Trích yếu nội dung" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập" }]}>
          <Input.TextArea autoSize maxLength={500} />
        </Form.Item>
        <div className="grid gap-x-4 md:grid-cols-2">
          <Form.Item name="urgency" label="Độ khẩn">
            <Select options={URGENCIES.map((u) => ({ value: u, label: URGENCY_META[u].label }))} />
          </Form.Item>
          <Form.Item name="leaderId" label="Trình lãnh đạo cho ý kiến chỉ đạo (có thể trình sau)">
            <Select allowClear showSearch={{ optionFilterProp: "label" }} options={leaders.map((l) => ({ value: l.id, label: `${l.name} – ${l.title}` }))} />
          </Form.Item>
        </div>
        <Form.Item name="file" label="Tệp văn bản (PDF bản điện tử hoặc bản quét, tối đa 10 MB)" valuePropName="fileList" getValueFromEvent={(e) => e?.fileList?.slice(-1)} rules={[{ required: true, message: "Vui lòng chọn tệp" }]}>
          <Upload beforeUpload={() => false} maxCount={1} accept=".pdf,.png,.jpg,.jpeg,.doc,.docx">
            <Button icon={<UploadOutlined />}>Chọn tệp</Button>
          </Upload>
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={saving}>
          Vào sổ văn bản đến
        </Button>
      </Form>
    </Card>
  );
}
