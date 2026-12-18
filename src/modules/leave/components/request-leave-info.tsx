"use client";

import { CheckOutlined, CloseOutlined, StopOutlined } from "@ant-design/icons";
import { Alert, App, Button, Input, Modal, Space } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDateTime } from "@/shared/libs/format.lib";

import { cancelApprovedLeave, decideLeaveCancellation, requestLeaveCancellation } from "../leave.action";
import type { RequestLeave } from "../leave.query";
import { formatDays, leavePeriodText } from "../leave.service";

export function RequestLeaveInfo({ leave, owner }: { leave: RequestLeave; owner: boolean }) {
  const { balance } = leave;
  const who = owner ? "Bạn" : "Người đề xuất";
  const period = leavePeriodText({ from: leave.startDate, to: leave.endDate, ...leave });
  const summary = leave.annual
    ? `${who} còn ${formatDays(balance.remaining)} ngày phép năm ${balance.year}${
        balance.pending ? `, trong đó ${formatDays(balance.pending)} ngày đang chờ duyệt` : ""
      }.`
    : "Loại nghỉ này không trừ vào ngày phép năm.";
  return (
    <Alert
      type={leave.cancelRequestedAt || (leave.annual && balance.remaining < 0) ? "warning" : "info"}
      showIcon
      title={`${leave.kind}: ${formatDays(leave.days)} ngày làm việc, ${period}${leave.status === "APPROVED" ? ", đã trừ phép" : ""}`}
      description={
        leave.cancelRequestedAt ? (
          <>
            <div>{summary}</div>
            <div>
              {who} đã xin hủy kỳ nghỉ lúc {formatDateTime(leave.cancelRequestedAt)}, đang chờ người duyệt cuối hoặc trưởng phòng xác nhận. Lý do: {leave.cancelReason}
            </div>
          </>
        ) : (
          summary
        )
      }
    />
  );
}

export function LeaveCancelDecision({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { message, modal } = App.useApp();
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);

  async function decide(accept: boolean) {
    setLoading(true);
    const [, error] = await decideLeaveCancellation({ requestId, accept, comment: accept ? undefined : comment });
    setLoading(false);
    if (error) return message.error(error.message);
    setOpen(false);
    message.success(accept ? "Đã hủy kỳ nghỉ, giấy nghỉ phép đã được thu hồi" : "Đã báo người đề xuất không đồng ý hủy");
    router.refresh();
  }

  return (
    <>
      <Space wrap>
        <Button
          type="primary"
          danger
          icon={<CheckOutlined />}
          loading={loading}
          onClick={() =>
            modal.confirm({
              title: "Đồng ý hủy kỳ nghỉ?",
              content: "Giấy nghỉ phép đã ban hành sẽ bị thu hồi, ngày phép được hoàn lại, ủy quyền duyệt thay theo đơn bị hủy.",
              okText: "Đồng ý hủy",
              cancelText: "Không",
              okButtonProps: { danger: true },
              onOk: () => decide(true),
            })
          }
        >
          Đồng ý hủy kỳ nghỉ
        </Button>
        <Button icon={<CloseOutlined />} onClick={() => setOpen(true)}>
          Không đồng ý hủy
        </Button>
      </Space>
      <Modal
        open={open}
        title="Không đồng ý hủy kỳ nghỉ"
        okText="Gửi"
        cancelText="Đóng"
        confirmLoading={loading}
        okButtonProps={{ disabled: !comment.trim() }}
        onOk={() => decide(false)}
        onCancel={() => setOpen(false)}
      >
        <Input.TextArea
          rows={3}
          maxLength={500}
          showCount
          placeholder="Lý do không đồng ý"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </Modal>
    </>
  );
}

export function CancelApprovedLeaveButton({ requestId, completed = false }: { requestId: string; completed?: boolean }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  async function cancel() {
    if (!reason.trim()) return message.error("Vui lòng nhập lý do hủy");
    setLoading(true);
    const [, error] = await (completed ? requestLeaveCancellation : cancelApprovedLeave)({ requestId, reason });
    setLoading(false);
    if (error) return message.error(error.message);
    setOpen(false);
    message.success(completed ? "Đã gửi yêu cầu hủy kỳ nghỉ, chờ xác nhận" : "Đã hủy đơn nghỉ, ngày phép đã được hoàn lại");
    router.refresh();
  }

  return (
    <>
      <Button danger icon={<StopOutlined />} onClick={() => setOpen(true)}>
        {completed ? "Xin hủy kỳ nghỉ" : "Hủy kỳ nghỉ"}
      </Button>
      <Modal
        open={open}
        title={completed ? "Xin hủy kỳ nghỉ đã cấp giấy nghỉ phép?" : "Hủy kỳ nghỉ đã được duyệt?"}
        okText={completed ? "Gửi yêu cầu hủy" : "Hủy kỳ nghỉ"}
        cancelText="Không"
        okButtonProps={{ danger: true }}
        confirmLoading={loading}
        onOk={cancel}
        onCancel={() => setOpen(false)}
      >
        <p>
          {completed
            ? "Người duyệt cuối hoặc trưởng phòng xác nhận thì giấy nghỉ phép bị thu hồi, ngày phép được hoàn lại, ủy quyền duyệt thay tự tạo theo đơn bị hủy."
            : "Ngày phép được hoàn lại, ủy quyền duyệt thay tự tạo theo đơn này bị hủy. Người đã duyệt sẽ được báo."}
        </p>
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
