"use client";

import { SaveOutlined, SendOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Checkbox, Empty, Form, Input, Modal, Select, Spin } from "antd";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { LeaveFormHint } from "@/modules/leave/components/leave-form-hint";
import { LEAVE_FORM_KEYS } from "@/modules/leave/leave.constant";
import type { LeaveFormContext } from "@/modules/leave/leave.query";
import { URGENCY_META } from "@/modules/request-types/request-types.constant";
import type { ActiveRequestType } from "@/modules/request-types/request-types.query";
import type { Urgency } from "@/modules/request-types/request-types.validation";
import { isVatRate } from "@/shared/libs/money.lib";

import { createDraft, updateDraft } from "../requests.action";
import type { DraftForEdit } from "../requests.query";
import { AttachmentsPanel } from "./attachments-panel";
import { DynamicFields, fromFormDataPayload, toFormDataPayload } from "./dynamic-fields";
import { isBlankLineItem, lineItemProblem, type LineItemValue, LineItemsTable, newLineItem } from "./line-items-table";
import { type PreviewRouteAction, RoutePreview, type RoutePreviewData } from "./route-preview";

type SubmitAction = (input: {
  requestId: string;
  password?: string;
  pledge?: boolean;
}) => Promise<readonly [unknown, { message: string } | null]>;

type Props = {
  types: ActiveRequestType[];
  draft?: DraftForEdit;
  submitAction: SubmitAction;
  previewAction: PreviewRouteAction;
  users: { id: string; name: string; employeeCode: string }[];
  resubmit?: boolean;
  leave?: LeaveFormContext;
};

type Values = {
  requestTypeId?: string;
  title: string;
  reason: string;
  urgency?: Urgency;
  followerIds?: string[];
  formData?: Record<string, unknown>;
  items?: LineItemValue[];
};

const PLEDGE = "Tôi cam đoan nội dung đề nghị là đúng sự thật và chịu trách nhiệm trước pháp luật.";

function firstFieldError(error: unknown) {
  const fieldErrors = (error as { fieldErrors?: Record<string, string[] | undefined> }).fieldErrors;
  return Object.values(fieldErrors ?? {}).flat().find(Boolean);
}

export function RequestForm({ types, draft, submitAction, previewAction, users, resubmit = false, leave }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [busy, setBusy] = useState<"draft" | "submit" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pledge, setPledge] = useState(false);
  const [password, setPassword] = useState("");
  const [preview, setPreview] = useState<{ key: string; data: RoutePreviewData | null; error?: string } | null>(null);
  const typeId = Form.useWatch("requestTypeId", form) ?? draft?.requestTypeId;
  const watchedForm = Form.useWatch("formData", form);
  const watchedItems = Form.useWatch("items", form);
  const watchedUrgency = Form.useWatch("urgency", form);
  const type = types.find((t) => t.id === typeId);
  const previewKey = JSON.stringify([typeId, watchedForm, watchedItems, watchedUrgency]);

  useEffect(() => {
    if (!type) return;
    const timer = setTimeout(async () => {
      const items = ((watchedItems as LineItemValue[] | undefined) ?? [])
        .filter((item) => !isBlankLineItem(item) && !lineItemProblem(item))
        .map((item) => ({ quantity: item.quantity ?? 0, unitPrice: item.unitPrice ?? 0, vatRate: item.vatRate }));
      const [data, error] = await previewAction({
        requestTypeId: type.id,
        requestId: draft?.id,
        urgency: watchedUrgency,
        formData: toFormDataPayload(type.formSchema, watchedForm),
        items,
      });
      setPreview({ key: previewKey, data, error: error?.message });
    }, 400);
    return () => clearTimeout(timer);
  }, [previewKey, type, watchedForm, watchedItems, watchedUrgency, draft?.id, previewAction]);

  if (draft && !types.some((t) => t.id === draft.requestTypeId)) {
    return (
      <Alert
        type="warning"
        showIcon
        title="Loại đơn của bản nháp này đã ngừng sử dụng"
        description="Bản nháp không thể tiếp tục soạn hay gửi duyệt. Bạn có thể xóa nháp và tạo đơn mới với loại đơn khác."
      />
    );
  }

  if (types.length === 0) {
    return (
      <Card>
        <Empty description="Chưa có loại đơn nào được cấu hình. Vui lòng liên hệ quản trị viên." />
      </Card>
    );
  }

  const initialValues: Values | undefined = draft && {
    requestTypeId: draft.requestTypeId,
    title: draft.title,
    reason: draft.reason,
    urgency: draft.urgency,
    followerIds: draft.followerIds,
    formData: type ? fromFormDataPayload(type.formSchema, draft.formData) : {},
    items: draft.items.map((item) => ({
      key: item.id,
      name: item.name,
      unit: item.unit,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatRate: isVatRate(item.vatRate) ? item.vatRate : "KCT",
    })),
  };

  async function persist(): Promise<string | null> {
    const values = form.getFieldsValue(true) as Values;
    const rows = type?.hasLineItems ? (values.items ?? []) : [];
    const problemIndex = rows.findIndex((item) => !isBlankLineItem(item) && lineItemProblem(item));
    if (problemIndex >= 0) {
      message.error(`Hạng mục dòng ${problemIndex + 1}: ${lineItemProblem(rows[problemIndex])}`);
      return null;
    }
    const items = rows.filter((item) => !isBlankLineItem(item));
    const payload = {
      title: values.title,
      reason: values.reason,
      urgency: values.urgency,
      followerIds: values.followerIds ?? [],
      formData: toFormDataPayload(type?.formSchema ?? [], values.formData),
      items: items.map((item) => ({
        name: item.name,
        unit: item.unit,
        quantity: item.quantity ?? "0",
        unitPrice: item.unitPrice ?? "0",
        vatRate: item.vatRate,
      })),
    };
    const [result, error] = draft
      ? await updateDraft({ ...payload, id: draft.id })
      : await createDraft({ ...payload, requestTypeId: values.requestTypeId ?? "" });
    if (error) {
      message.error(
        error.code === "INPUT_PARSE_ERROR"
          ? (firstFieldError(error) ?? "Thông tin chưa hợp lệ, vui lòng kiểm tra lại.")
          : error.message,
      );
      return null;
    }
    return result.id;
  }

  async function saveDraft() {
    await form.validateFields(["requestTypeId", "title", "reason"]);
    setBusy("draft");
    const id = await persist();
    setBusy(null);
    if (!id) return;
    message.success("Đã lưu nháp");
    if (draft) router.refresh();
    else router.replace(`/workspace/requests/${id}/edit`);
  }

  async function submit() {
    await form.validateFields();
    const items = ((form.getFieldValue("items") as LineItemValue[] | undefined) ?? []).filter(
      (item) => !isBlankLineItem(item),
    );
    if (type?.hasLineItems && items.length === 0) {
      return message.error("Cần ít nhất một hạng mục chi tiết");
    }
    setPledge(false);
    setPassword("");
    setConfirming(true);
  }

  async function confirmSubmit() {
    const signing = Boolean(type?.requiresRequesterSignature);
    if (signing && (!pledge || !password)) {
      return message.error("Vui lòng đánh dấu cam đoan và nhập lại mật khẩu để ký xác nhận");
    }
    setBusy("submit");
    const id = await persist();
    if (!id) return setBusy(null);
    const [, error] = await submitAction(signing ? { requestId: id, pledge, password } : { requestId: id });
    setBusy(null);
    setConfirming(false);
    if (error) {
      message.error(error.message);
      if (!draft) router.replace(`/workspace/requests/${id}/edit`);
      return;
    }
    message.success("Đã gửi đơn. Người duyệt sẽ nhận được thông báo.");
    router.replace("/workspace/requests");
  }

  return (
    <Form<Values>
      form={form}
      layout="vertical"
      requiredMark="optional"
      initialValues={initialValues ?? { items: [], followerIds: [] }}
      onValuesChange={(changed) => {
        if ("requestTypeId" in changed) {
          const next = types.find((t) => t.id === changed.requestTypeId);
          form.setFieldsValue({
            formData: {},
            items: next?.hasLineItems ? [newLineItem()] : [],
            urgency: next?.defaultUrgency ?? "NORMAL",
          });
        }
      }}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card title="Thông tin đề xuất">
            <Form.Item
              name="requestTypeId"
              label="Loại đơn"
              rules={[{ required: true, message: "Vui lòng chọn loại đơn" }]}
            >
              <Select
                placeholder="Chọn loại đề xuất"
                disabled={!!draft}
                options={types.map((t) => ({ value: t.id, label: t.name }))}
              />
            </Form.Item>
            {type?.description && <Alert type="info" showIcon className="!mb-6" title={type.description} />}
            <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, whitespace: true, message: "Vui lòng nhập tiêu đề" }]}>
              <Input maxLength={200} placeholder="Tóm tắt nội dung đề xuất" />
            </Form.Item>
            <Form.Item
              name="reason"
              label="Lý do / giải trình"
              rules={[{ required: true, whitespace: true, message: "Vui lòng nhập lý do" }]}
            >
              <Input.TextArea rows={4} maxLength={5000} showCount />
            </Form.Item>
            {type && <DynamicFields fields={type.formSchema} users={users} />}
            {type && leave && [LEAVE_FORM_KEYS.kind, LEAVE_FORM_KEYS.dates].every((k) => type.formSchema.some((f) => f.key === k)) && (
              <LeaveFormHint context={leave} formData={toFormDataPayload(type.formSchema, watchedForm)} />
            )}
            <div className="grid gap-x-4 md:grid-cols-2">
              <Form.Item name="urgency" label="Độ khẩn">
                <Select options={Object.entries(URGENCY_META).map(([value, m]) => ({ value, label: m.label }))} />
              </Form.Item>
              <Form.Item name="followerIds" label="Người theo dõi (CC)" extra="Nhận thông báo mỗi khi đơn chuyển bước">
                <Select
                  mode="multiple"
                  allowClear
                  maxCount={20}
                  optionFilterProp="label"
                  placeholder="Chọn người cần biết"
                  options={users.map((u) => ({ value: u.id, label: `${u.name} (${u.employeeCode})` }))}
                />
              </Form.Item>
            </div>
          </Card>

          {type?.hasLineItems && (
            <Card title="Hạng mục chi tiết">
              <Form.Item name="items" noStyle>
                <LineItemsTable />
              </Form.Item>
            </Card>
          )}

          <Card title="Tệp đính kèm">
            <AttachmentsPanel requestId={draft?.id} attachments={draft?.attachments ?? []} editable />
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Lộ trình phê duyệt (xem trước)">
            {!type ? (
              <p className="text-black/45">Chọn loại đơn để xem các cấp duyệt.</p>
            ) : !preview || preview.key !== previewKey ? (
              <div className="flex justify-center py-6">
                <Spin />
              </div>
            ) : preview.data ? (
              <RoutePreview preview={preview.data} hasAmount={type.hasLineItems} />
            ) : (
              <Alert type="warning" showIcon title={preview.error ?? "Không xem trước được lộ trình"} />
            )}
            {type && (
              <p className="!mt-4 text-xs text-black/45">
                Lộ trình tính theo nội dung đang soạn; mỗi bước cần xử lý trong {type.slaHours} giờ nếu không cấu hình riêng.
              </p>
            )}
          </Card>

          <div className="sticky bottom-20 z-10 flex flex-col gap-2 md:bottom-6">
            <Button
              type="primary"
              size="large"
              icon={<SendOutlined />}
              loading={busy === "submit"}
              disabled={busy !== null}
              onClick={submit}
            >
              {resubmit ? "Gửi lại" : "Gửi duyệt"}
            </Button>
            <Button
              size="large"
              icon={<SaveOutlined />}
              loading={busy === "draft"}
              disabled={busy !== null}
              onClick={saveDraft}
            >
              Lưu nháp
            </Button>
          </div>
        </div>
      </div>
      <Modal
        open={confirming}
        title={resubmit ? "Trình lại đơn?" : "Gửi đơn đi duyệt?"}
        okText={resubmit ? "Trình lại" : "Gửi duyệt"}
        cancelText="Xem lại"
        confirmLoading={busy === "submit"}
        onOk={confirmSubmit}
        onCancel={() => setConfirming(false)}
      >
        <p>
          Sau khi gửi, nội dung đơn bị khóa. Khi chưa ai duyệt bạn có thể rút đơn về để sửa; bạn có thể hủy đơn kèm lý do.
        </p>
        {type?.requiresRequesterSignature && (
          <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3">
            <div className="font-medium">Ký xác nhận của người đề nghị</div>
            <Checkbox checked={pledge} onChange={(e) => setPledge(e.target.checked)}>
              {PLEDGE}
            </Checkbox>
            <Input.Password
              value={password}
              autoComplete="current-password"
              placeholder="Nhập lại mật khẩu để ký"
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="text-xs text-black/55">
              Hệ thống lưu mã băm SHA-256 của toàn bộ nội dung đơn tại thời điểm ký.
            </div>
          </div>
        )}
      </Modal>
    </Form>
  );
}
