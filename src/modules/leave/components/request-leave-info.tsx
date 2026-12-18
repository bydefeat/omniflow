"use client";

import { StopOutlined } from "@ant-design/icons";
import { Alert, App, Button, Input, Modal } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDate } from "@/shared/libs/format.lib";

import { cancelApprovedLeave } from "../leave.action";
import type { RequestLeave } from "../leave.query";

export function RequestLeaveInfo({ leave, owner }: { leave: RequestLeave; owner: boolean }) {
  const { balance } = leave;
  const who = owner ? "Bạn" : "Người đề xuất";
  return (
    <Alert
      type={leave.annual && balance.remaining < 0 ? "warning" : "info"}
      showIcon
      title={`${leave.kind}: ${leave.days} ngày làm việc (${formatDate(leave.startDate)} – ${formatDate(leave.endDate)})${
        leave.status === "APPROVED" ? ", đã trừ phép" : ""
      }`}
      description={
        leave.annual
          ? `${who} còn ${balance.remaining} ngày phép năm ${balance.year}${
              balance.pending ? `, trong đó ${balance.pending} ngày đang chờ duyệt` : ""
            }.`
          : "Loại nghỉ này không trừ vào ngày phép năm."
      }
    />
  );
}

export function CancelApprovedLeaveButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  async function cancel() {
    if (!reason.trim()) return message.error("Vui lòng nhập lý do hủy");
    setLoading(true);
    const [, error] = await cancelApprovedLeave({ requestId, reason });
    setLoading(false);
    if (error) return message.error(error.message);
    setOpen(false);
    message.success("Đã hủy đơn nghỉ, ngày phép đã được hoàn lại");
    router.refresh();
  }

  return (
    <>
      <Button danger icon={<StopOutlined />} onClick={() => setOpen(true)}>
        Hủy kỳ nghỉ
      </Button>
      <Modal
        open={open}
        title="Hủy kỳ nghỉ đã được duyệt?"
        okText="Hủy kỳ nghỉ"
        cancelText="Không"
        okButtonProps={{ danger: true }}
        confirmLoading={loading}
        onOk={cancel}
        onCancel={() => setOpen(false)}
      >
        <p>Ngày phép được hoàn lại, ủy quyền duyệt thay tự tạo theo đơn này bị hủy. Người đã duyệt sẽ được báo.</p>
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
