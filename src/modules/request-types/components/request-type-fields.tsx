"use client";

import { Form, Input, InputNumber, Select, Switch } from "antd";

import { DOCUMENT_KIND_META, DOCUMENT_KINDS } from "@/modules/documents/documents.constant";

import { URGENCY_META } from "../request-types.constant";

export function RequestTypeFields() {
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Form.Item
          name="code"
          label="Mã loại đơn"
          rules={[{ required: true, message: "Vui lòng nhập mã" }]}
          normalize={(v: string) => v.toUpperCase()}
        >
          <Input maxLength={30} placeholder="EXPENSE" />
        </Form.Item>
        <Form.Item name="name" label="Tên loại đơn" rules={[{ required: true, message: "Vui lòng nhập tên" }]}>
          <Input maxLength={100} placeholder="Thanh toán công tác" />
        </Form.Item>
      </div>
      <Form.Item name="description" label="Mô tả / quy định">
        <Input.TextArea maxLength={500} rows={3} showCount />
      </Form.Item>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Form.Item
          name="slaHours"
          label="Thời hạn xử lý mỗi bước (giờ)"
          rules={[{ required: true, message: "Vui lòng nhập thời hạn" }]}
        >
          <InputNumber min={1} max={720} className="!w-full" />
        </Form.Item>
        <Form.Item
          name="hasLineItems"
          label="Có bảng hạng mục chi tiết"
          valuePropName="checked"
          extra="Bật cho đơn tài chính / mua sắm: nhập tên hàng, số lượng, đơn giá, tự tính tổng tiền."
        >
          <Switch />
        </Form.Item>
      </div>
      <div className="grid gap-x-4 sm:grid-cols-3">
        <Form.Item name="defaultUrgency" label="Độ khẩn mặc định">
          <Select options={Object.entries(URGENCY_META).map(([value, m]) => ({ value, label: m.label }))} />
        </Form.Item>
        <Form.Item
          name="allowOverBudget"
          label="Cho phép trình vượt ngân sách"
          valuePropName="checked"
          extra="Vượt ngân sách thì lộ trình tự thêm bước Tổng giám đốc duyệt."
        >
          <Switch />
        </Form.Item>
        <Form.Item
          name="requiresRequesterSignature"
          label="Người làm đơn ký xác nhận"
          valuePropName="checked"
          extra="Khi nộp phải cam đoan và nhập lại mật khẩu; lưu mã băm nội dung."
        >
          <Switch />
        </Form.Item>
      </div>
      <Form.Item
        name="outputDocumentKind"
        label="Văn bản phát hành khi duyệt xong"
        extra="Đơn được duyệt bước cuối sẽ tự sinh văn bản này, chuyển văn thư cấp số và lãnh đạo ký ban hành. Để trống nếu không cần văn bản."
      >
        <Select
          allowClear
          placeholder="Không phát hành văn bản"
          options={DOCUMENT_KINDS.map((value) => ({ value, label: DOCUMENT_KIND_META[value].label }))}
        />
      </Form.Item>
    </>
  );
}
