"use client";

import { App, Button, Card, Form, Input, InputNumber, Select } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { saveOutgoingDraft } from "../documents.action";
import {
  DOCUMENT_KIND_META,
  DOCUMENT_KINDS,
  type DocumentKind,
  SIGN_MODE_META,
  SIGN_MODES,
  URGENCIES,
  URGENCY_META,
} from "../documents.constant";
import type { OutgoingDraftInput } from "../documents.validation";

export type PersonOption = { id: string; name: string; title: string; departmentName: string };
export type DepartmentChoice = { id: string; name: string };

export type OutgoingFormValues = {
  kind: DocumentKind;
  subject: string;
  urgency: OutgoingDraftInput["urgency"];
  recipients: string[];
  bases: string;
  paragraphs: string;
  authority?: string;
  articles: string;
  receivers: string[];
  copies: number;
  reviewerId?: string;
  signerId?: string;
  signMode: OutgoingDraftInput["signMode"];
  authorityTitle?: string;
  signerTitle: string;
  distribution: string[];
};

type Props = {
  id?: string;
  initial: OutgoingFormValues;
  people: PersonOption[];
  departments: DepartmentChoice[];
  repliesToId?: string;
  correctsId?: string;
};

const toLines = (text: string | undefined) => (text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);

export function OutgoingForm({ id, initial, people, departments, repliesToId, correctsId }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<OutgoingFormValues>();
  const [saving, setSaving] = useState(false);
  const kind = Form.useWatch("kind", form) ?? initial.kind;
  const signMode = Form.useWatch("signMode", form) ?? initial.signMode;
  const meta = DOCUMENT_KIND_META[kind];
  const personOptions = people.map((p) => ({ value: p.id, label: `${p.name} – ${p.title}, ${p.departmentName}` }));

  async function submit(values: OutgoingFormValues) {
    setSaving(true);
    const [result, error] = await saveOutgoingDraft({
      id,
      kind: values.kind,
      subject: values.subject,
      urgency: values.urgency,
      recipients: values.recipients ?? [],
      bases: toLines(values.bases),
      paragraphs: toLines(values.paragraphs),
      authority: values.authority,
      articles: toLines(values.articles),
      receivers: values.receivers ?? [],
      copies: values.copies,
      reviewerId: values.reviewerId ?? "",
      signerId: values.signerId ?? "",
      signMode: values.signMode,
      authorityTitle: values.authorityTitle,
      signerTitle: values.signerTitle,
      distribution: values.distribution ?? [],
      repliesToId,
      correctsId,
    });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu dự thảo và tạo phiên bản PDF mới");
    router.push(`/workspace/documents/outgoing/${result.id}`);
    router.refresh();
  }

  return (
    <Form<OutgoingFormValues> form={form} layout="vertical" requiredMark={false} initialValues={initial} onFinish={submit}>
      <div className="space-y-4">
        <Card title="Thông tin văn bản">
          <div className="grid gap-x-4 md:grid-cols-3">
            <Form.Item name="kind" label="Loại văn bản" rules={[{ required: true }]}>
              <Select
                disabled={Boolean(id)}
                options={DOCUMENT_KINDS.filter((k) => DOCUMENT_KIND_META[k].manual).map((k) => ({
                  value: k,
                  label: `${DOCUMENT_KIND_META[k].label} (${DOCUMENT_KIND_META[k].template})`,
                }))}
              />
            </Form.Item>
            <Form.Item name="urgency" label="Độ khẩn">
              <Select options={URGENCIES.map((u) => ({ value: u, label: URGENCY_META[u].label }))} />
            </Form.Item>
            <Form.Item name="copies" label="Số lượng bản" rules={[{ required: true }]}>
              <InputNumber min={1} max={99} className="w-full" />
            </Form.Item>
          </div>
          <Form.Item
            name="subject"
            label={kind === "CONG_VAN" ? "Trích yếu (in sau chữ “V/v”)" : "Trích yếu nội dung"}
            rules={[{ required: true, whitespace: true, message: "Vui lòng nhập trích yếu" }]}
          >
            <Input.TextArea autoSize maxLength={500} placeholder={kind === "CONG_VAN" ? "đề nghị cung cấp hóa đơn điện tử tháng 01/2026" : "Về việc ..."} />
          </Form.Item>
          {meta.hasRecipients && (
            <Form.Item name="recipients" label="Kính gửi" tooltip="Mỗi nơi nhận một mục; hệ thống tự thêm dấu “;” và “.” theo NĐ 30">
              <Select mode="tags" tokenSeparators={["\n"]} placeholder="Tổng giám đốc Công ty Cổ phần OmniFlow" />
            </Form.Item>
          )}
        </Card>

        <Card title="Nội dung">
          {kind === "QUYET_DINH" && (
            <Form.Item name="authority" label="Thẩm quyền ban hành" rules={[{ required: true, message: "Vui lòng nhập thẩm quyền ban hành" }]}>
              <Input placeholder="TỔNG GIÁM ĐỐC CÔNG TY CỔ PHẦN OMNIFLOW" maxLength={200} />
            </Form.Item>
          )}
          <Form.Item name="bases" label="Căn cứ (mỗi dòng một căn cứ, in nghiêng)">
            <Input.TextArea autoSize={{ minRows: 2 }} placeholder="Căn cứ Điều lệ tổ chức và hoạt động của Công ty" />
          </Form.Item>
          {kind === "QUYET_DINH" ? (
            <Form.Item name="articles" label="Các điều (mỗi dòng một điều, tự đánh số Điều 1., Điều 2.)" rules={[{ required: true, message: "Quyết định phải có ít nhất một điều" }]}>
              <Input.TextArea autoSize={{ minRows: 4 }} />
            </Form.Item>
          ) : (
            <Form.Item name="paragraphs" label="Nội dung (mỗi dòng một đoạn, căn đều hai lề, thụt đầu dòng 1,27 cm)" rules={[{ required: true, message: "Vui lòng nhập nội dung" }]}>
              <Input.TextArea autoSize={{ minRows: 6 }} />
            </Form.Item>
          )}
        </Card>

        <Card title="Ký, nơi nhận, phát hành">
          <div className="grid gap-x-4 md:grid-cols-2">
            <Form.Item name="reviewerId" label="Lãnh đạo đơn vị ký nháy nội dung" rules={[{ required: true, message: "Vui lòng chọn" }]}>
              <Select showSearch={{ optionFilterProp: "label" }} options={personOptions} />
            </Form.Item>
            <Form.Item name="signerId" label="Người có thẩm quyền ký" rules={[{ required: true, message: "Vui lòng chọn người ký" }]}>
              <Select
                showSearch={{ optionFilterProp: "label" }}
                options={personOptions}
                onChange={(value) => form.setFieldValue("signerTitle", people.find((p) => p.id === value)?.title ?? "")}
              />
            </Form.Item>
            <Form.Item name="signMode" label="Hình thức ký">
              <Select options={SIGN_MODES.map((m) => ({ value: m, label: SIGN_MODE_META[m].label }))} />
            </Form.Item>
            <Form.Item name="signerTitle" label="Chức vụ người ký" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập chức vụ" }]}>
              <Input maxLength={150} placeholder="Phó Tổng giám đốc" />
            </Form.Item>
            {signMode !== "DIRECT" && (
              <Form.Item
                name="authorityTitle"
                label={`Chức vụ người đứng đầu (in sau “${SIGN_MODE_META[signMode].prefix}”)`}
                rules={[{ required: true, whitespace: true, message: "Vui lòng nhập chức vụ người đứng đầu" }]}
              >
                <Input maxLength={150} placeholder="Tổng giám đốc" />
              </Form.Item>
            )}
          </div>
          <Form.Item name="receivers" label="Nơi nhận (in ở góc trái cuối văn bản; hệ thống tự thêm “Lưu: VT, đơn vị soạn”)">
            <Select mode="tags" placeholder="Như trên" />
          </Form.Item>
          <Form.Item name="distribution" label="Phát hành nội bộ (người hoặc phòng ban nhận được văn bản đến khi ban hành)">
            <Select
              mode="multiple"
              showSearch={{ optionFilterProp: "label" }}
              options={[
                { label: "Phòng ban", options: departments.map((d) => ({ value: `d:${d.id}`, label: d.name })) },
                { label: "Cá nhân", options: people.map((p) => ({ value: `u:${p.id}`, label: `${p.name} (${p.departmentName})` })) },
              ]}
            />
          </Form.Item>
        </Card>

        <div className="flex gap-2">
          <Button type="primary" htmlType="submit" loading={saving}>
            Lưu dự thảo
          </Button>
          <Button onClick={() => router.back()}>Hủy</Button>
        </div>
      </div>
    </Form>
  );
}
