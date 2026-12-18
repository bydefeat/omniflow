"use client";

import { CheckOutlined, CloseOutlined, QuestionCircleOutlined, RollbackOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Form, Input, Modal, Select } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RESUME_FROM_LABELS, RETURN_TARGET_LABELS } from "@/modules/request-types/request-types.constant";

import { approveRequest, consultRequest, rejectRequest, returnRequest } from "../approvals.action";
import type { getActionableApproval } from "../approvals.query";

type Mode = "approve" | "reject" | "return" | "consult";

const MODE_TEXT: Record<Mode, { title: string; ok: string; label: string; required?: string; done: string }> = {
  approve: { title: "Phê duyệt đơn", ok: "Xác nhận duyệt", label: "Ý kiến (không bắt buộc)", done: "Đã duyệt" },
  reject: {
    title: "Từ chối đơn",
    ok: "Từ chối",
    label: "Lý do từ chối",
    required: "Vui lòng nhập lý do từ chối",
    done: "Đã từ chối đơn",
  },
  return: {
    title: "Trả lại đơn",
    ok: "Trả lại",
    label: "Lý do trả lại / nội dung cần bổ sung",
    required: "Vui lòng nêu lý do trả lại",
    done: "Đã trả lại đơn",
  },
  consult: {
    title: "Xin ý kiến",
    ok: "Gửi câu hỏi",
    label: "Nội dung cần xin ý kiến",
    required: "Vui lòng nhập nội dung",
    done: "Đã gửi yêu cầu xin ý kiến",
  },
};

type Props = {
  requestId: string;
  actionable: NonNullable<Awaited<ReturnType<typeof getActionableApproval>>>;
  users: { id: string; name: string; employeeCode: string }[];
};

export function ApprovalActions({ requestId, actionable, users }: Props) {
  const { approvalId, stepName, onBehalfOfName } = actionable;
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<{ comment?: string; password?: string; userIds?: string[] }>();
  const [mode, setMode] = useState<Mode | null>(null);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    const { comment, password, userIds } = await form.validateFields();
    setSaving(true);
    const [result, error] =
      mode === "approve"
        ? await approveRequest({ approvalId, comment, password })
        : mode === "reject"
          ? await rejectRequest({ approvalId, comment: comment ?? "" })
          : mode === "consult"
            ? await consultRequest({ requestId, userIds: userIds ?? [], question: comment ?? "" })
            : await returnRequest({ approvalId, comment: comment ?? "" });
    setSaving(false);
    if (error) {
      message.error(error.message);
      if (error.code === "CONFLICT") router.refresh();
      return;
    }
    setMode(null);
    if (mode === "consult") {
      message.success(MODE_TEXT.consult.done);
      return router.refresh();
    }
    message.success(
      mode !== "approve"
        ? MODE_TEXT[mode!].done
        : result && "completed" in result && result.completed
          ? "Đã duyệt. Đơn đã hoàn tất quy trình."
          : "Đã duyệt. Đơn được chuyển sang bước tiếp theo.",
    );
    router.push("/workspace/approvals");
    router.refresh();
  }

  function open(next: Mode) {
    form.resetFields();
    setMode(next);
  }

  return (
    <>
      <Card className="!sticky bottom-16 z-20 md:bottom-4" styles={{ body: { padding: 16 } }}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-medium">Bạn đang xử lý: {stepName}</div>
            {actionable.requiresSignature && (
              <div className="text-sm text-emerald-700">
                Bước này yêu cầu ký xác nhận{actionable.signerTitle ? ` với tư cách ${actionable.signerTitle}` : ""}
              </div>
            )}
            {onBehalfOfName && <div className="text-sm text-black/60">Duyệt thay {onBehalfOfName} (ủy quyền)</div>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="large" icon={<QuestionCircleOutlined />} className="flex-1 sm:flex-none" onClick={() => open("consult")}>
              Xin ý kiến
            </Button>
            <Button size="large" icon={<RollbackOutlined />} className="flex-1 sm:flex-none" onClick={() => open("return")}>
              Trả lại
            </Button>
            <Button danger size="large" icon={<CloseOutlined />} className="flex-1 sm:flex-none" onClick={() => open("reject")}>
              Từ chối
            </Button>
            <Button type="primary" size="large" icon={<CheckOutlined />} className="flex-1 sm:flex-none" onClick={() => open("approve")}>
              Phê duyệt
            </Button>
          </div>
        </div>
      </Card>

      <Modal
        title={mode ? MODE_TEXT[mode].title : ""}
        open={mode !== null}
        onCancel={() => setMode(null)}
        onOk={confirm}
        okText={mode ? MODE_TEXT[mode].ok : ""}
        okButtonProps={{ danger: mode === "reject" }}
        cancelText="Hủy"
        confirmLoading={saving}
        forceRender
      >
        {mode === "return" && (
          <Alert
            type="info"
            showIcon
            className="!mb-4"
            title={`Trả về: ${RETURN_TARGET_LABELS[actionable.returnTarget]}`}
            description={
              actionable.returnTarget === "REQUESTER" ? `Khi trình lại: ${RESUME_FROM_LABELS[actionable.resumeFrom]}` : undefined
            }
          />
        )}
        {mode === "reject" && (
          <Alert
            type="warning"
            showIcon
            className="!mb-4"
            title="Từ chối sẽ dừng toàn bộ quy trình duyệt và báo lý do cho người làm đơn."
          />
        )}
        <Form form={form} layout="vertical" requiredMark={false}>
          {mode === "consult" && (
            <Form.Item name="userIds" label="Hỏi ý kiến" rules={[{ required: true, message: "Chọn ít nhất một người" }]}>
              <Select
                mode="multiple"
                maxCount={10}
                optionFilterProp="label"
                options={users.map((u) => ({ value: u.id, label: `${u.name} (${u.employeeCode})` }))}
              />
            </Form.Item>
          )}
          <Form.Item
            name="comment"
            label={mode ? MODE_TEXT[mode].label : ""}
            rules={mode && MODE_TEXT[mode].required ? [{ required: true, whitespace: true, message: MODE_TEXT[mode].required }] : []}
          >
            <Input.TextArea rows={4} maxLength={1000} showCount />
          </Form.Item>
          {mode === "approve" && actionable.requiresSignature && (
            <>
              <Alert
                type="success"
                showIcon
                className="!mb-4"
                title="Ký xác nhận bước duyệt"
                description="Nhập lại mật khẩu để ký. Hệ thống lưu mã băm SHA-256 của nội dung đơn tại thời điểm ký."
              />
              <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: "Vui lòng nhập mật khẩu để ký" }]}>
                <Input.Password autoComplete="current-password" />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </>
  );
}
