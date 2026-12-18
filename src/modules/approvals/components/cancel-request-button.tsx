"use client";

import { RollbackOutlined, StopOutlined } from "@ant-design/icons";
import { App, Button, Input, Modal, Popconfirm } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { cancelRequest, withdrawRequest } from "../approvals.action";

export function CancelRequestButton({ requestId, redirectTo }: { requestId: string; redirectTo?: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  async function cancel() {
    if (!reason.trim()) return message.error("Vui lòng nhập lý do hủy");
    setLoading(true);
    const [, error] = await cancelRequest({ requestId, reason });
    setLoading(false);
    if (error) return message.error(error.message);
    setOpen(false);
    message.success("Đã hủy đơn");
    if (redirectTo) router.replace(redirectTo);
    else router.refresh();
  }

  return (
    <>
      <Button danger icon={<StopOutlined />} onClick={() => setOpen(true)}>
        Hủy đơn
      </Button>
      <Modal
        open={open}
        title="Hủy đơn này?"
        okText="Hủy đơn"
        cancelText="Không"
        okButtonProps={{ danger: true }}
        confirmLoading={loading}
        onOk={cancel}
        onCancel={() => setOpen(false)}
      >
        <p>Quy trình duyệt dừng lại và không thể khôi phục. Người duyệt và người theo dõi sẽ được báo.</p>
        <Input.TextArea
          rows={3}
          maxLength={500}
          showCount
          placeholder="Lý do hủy"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>
    </>
  );
}

export function WithdrawRequestButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);

  async function withdraw() {
    setLoading(true);
    const [, error] = await withdrawRequest({ requestId });
    setLoading(false);
    if (error) return message.error(error.message);
    message.success("Đã rút đơn về nháp");
    router.push(`/workspace/requests/${requestId}/edit`);
  }

  return (
    <Popconfirm
      title="Rút đơn về để sửa?"
      description="Chỉ rút được khi chưa ai duyệt trong vòng này. Đơn trở về nháp."
      okText="Rút về"
      cancelText="Không"
      onConfirm={withdraw}
    >
      <Button icon={<RollbackOutlined />} loading={loading}>
        Rút đơn
      </Button>
    </Popconfirm>
  );
}
