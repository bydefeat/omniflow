"use client";

import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  ExclamationCircleFilled,
  MinusCircleOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { Card, Collapse, Tag, Timeline, theme } from "antd";

import { STEP_MODE_META } from "@/modules/request-types/request-types.constant";
import { ROLE_LABELS } from "@/shared/constants/role.constant";
import { formatDateTime } from "@/shared/libs/format.lib";

import { APPROVAL_RESULT_META, STEP_STATUS_META } from "../approvals.constant";
import type { RequestFlow } from "../approvals.query";

type Instance = RequestFlow["instances"][number];
type Row = Instance["approvals"][number];

const roleName = (role: string | null) => (role ? (ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role) : null);

function roundSummary(flow: RequestFlow, round: number) {
  const rows = flow.instances.filter((i) => i.round === round).flatMap((i) => i.approvals);
  const returned = rows.filter((r) => r.round === round && r.result === "RETURNED").at(-1);
  const rejected = rows.find((r) => r.round === round && r.result === "REJECTED");
  if (rejected) return `Vòng ${round}: từ chối bởi ${rejected.actedByName ?? rejected.stepName} — ${rejected.comment ?? ""}`;
  if (returned && (round < flow.round || flow.status === "RETURNED")) {
    return `Vòng ${round}: trả lại bởi ${returned.stepName} (${returned.actedByName ?? "—"}) — ${returned.comment ?? ""}`;
  }
  if (round === flow.round) return `Vòng ${round}: ${flow.status === "IN_REVIEW" ? "đang duyệt" : "vòng hiện tại"}`;
  return `Vòng ${round}`;
}

function ApprovalRow({ row }: { row: Row }) {
  const meta = APPROVAL_RESULT_META[row.result];
  return (
    <div className="border-l-2 border-black/10 pl-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>{row.approverName ?? `Bất kỳ ${roleName(row.approverRole)}`}</span>
        <Tag color={meta.color}>{row.result === "CANCELLED" ? "Không cần xử lý" : meta.label}</Tag>
        {!row.required && <Tag title="Bước vẫn đạt khi người này không duyệt">Không bắt buộc</Tag>}
        {row.overdue && <Tag color="error">Quá hạn</Tag>}
        {row.escalatedFromId && <Tag color="purple">Chuyển lên do quá hạn</Tag>}
      </div>
      {row.result === "WAITING" && <div className="text-xs text-black/45">Hạn xử lý: {formatDateTime(row.dueAt)}</div>}
      {row.decidedAt && row.result !== "WAITING" && row.result !== "CANCELLED" && row.result !== "ESCALATED" && (
        <div className="text-xs text-black/55">
          {row.actedByName}
          {row.onBehalfOfName ? ` (duyệt thay ${row.onBehalfOfName})` : ""} · {formatDateTime(row.decidedAt)}
        </div>
      )}
      {row.signedAt && (
        <div className="text-xs text-emerald-700">
          Đã ký xác nhận lúc {formatDateTime(row.signedAt)} · SHA-256 {row.contentHash?.slice(0, 12)}…
        </div>
      )}
      {row.reassignedByName && (
        <div className="text-xs text-black/45">
          Giao lại bởi {row.reassignedByName} · {formatDateTime(row.reassignedAt)}
        </div>
      )}
      {row.comment && <div className="mt-1 rounded-md bg-black/[0.03] px-3 py-2">{row.comment}</div>}
    </div>
  );
}

function RoundBody({ flow, round }: { flow: RequestFlow; round: number }) {
  const { token } = theme.useToken();
  const icons = {
    PENDING: <ClockCircleOutlined style={{ color: token.colorTextQuaternary }} />,
    ACTIVE: <ClockCircleOutlined style={{ color: token.colorPrimary }} />,
    APPROVED: <CheckCircleFilled style={{ color: token.colorSuccess }} />,
    REJECTED: <CloseCircleFilled style={{ color: token.colorError }} />,
    RETURNED: <ExclamationCircleFilled style={{ color: token.colorWarning }} />,
    SKIPPED: <MinusCircleOutlined style={{ color: token.colorTextQuaternary }} />,
    CANCELLED: <StopOutlined style={{ color: token.colorTextQuaternary }} />,
  };
  const revision = flow.revisions.find((r) => r.revision === round);
  const consultations = flow.consultations.filter((c) => c.round === round);
  const instances = flow.instances.filter((i) => i.round === round);

  const items = [
    ...(revision
      ? [
          {
            key: "submitted",
            color: "gray",
            content: (
              <div className="pb-2 text-sm">
                <div>
                  {round === 1 ? "Gửi duyệt" : "Trình lại"} lúc {formatDateTime(revision.createdAt)}
                </div>
                {revision.signedAt && (
                  <div className="text-emerald-700">
                    Người làm đơn đã ký xác nhận lúc {formatDateTime(revision.signedAt)}
                    {revision.signerName ? ` (${revision.signerName})` : ""}
                  </div>
                )}
                {revision.sha256 && <div className="text-xs text-black/45">SHA-256 nội dung: {revision.sha256.slice(0, 16)}…</div>}
              </div>
            ),
          },
        ]
      : []),
    ...instances.map((step: Instance) => ({
      key: step.id,
      icon: icons[step.status],
      content: (
        <div className={`space-y-2 pb-2 ${step.live ? "" : "opacity-60"}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-medium ${step.status === "SKIPPED" ? "line-through" : ""}`}>
              Bước {step.stepOrder}: {step.name}
            </span>
            <Tag color={STEP_STATUS_META[step.status].color}>{STEP_STATUS_META[step.status].label}</Tag>
            <Tag color={STEP_MODE_META[step.mode].color}>
              {STEP_MODE_META[step.mode].label}
              {step.mode === "QUORUM" ? ` ${step.quorum}` : ""}
            </Tag>
            {step.origin !== "CONFIG" && <Tag color="gold">Tự động thêm</Tag>}
            {step.requiresSignature && <Tag color="green">Ký xác nhận{step.signerTitle ? ` · ${step.signerTitle}` : ""}</Tag>}
            {step.carried && <Tag>Giữ kết quả vòng trước</Tag>}
            {!step.live && <Tag>Lượt trước</Tag>}
          </div>
          {step.reason && <div className="text-xs text-black/55">{step.reason}</div>}
          {step.approvals.map((row) => (
            <ApprovalRow key={row.id} row={row} />
          ))}
        </div>
      ),
    })),
    ...consultations.map((c) => ({
      key: c.id,
      color: "blue",
      content: (
        <div className="pb-2 text-sm">
          <div>
            <span className="font-medium">{c.askedByName}</span> xin ý kiến <span className="font-medium">{c.askedToName}</span> ·{" "}
            {formatDateTime(c.createdAt)}
          </div>
          <div className="text-black/70">{c.question}</div>
          <div className="mt-1 rounded-md bg-black/[0.03] px-3 py-2">
            {c.answer ? `${c.answer} (${formatDateTime(c.answeredAt)})` : "Chưa trả lời"}
          </div>
        </div>
      ),
    })),
  ];
  return <Timeline items={items} />;
}

export function ApprovalTimeline({ flow }: { flow: RequestFlow }) {
  const rounds = [...new Set([...flow.instances.map((i) => i.round), ...flow.revisions.map((r) => r.revision)])].sort(
    (a, b) => b - a,
  );

  return (
    <Card title="Tiến trình phê duyệt">
      {flow.status === "CANCELLED" && flow.cancelReason && (
        <div className="mb-4 rounded-md bg-black/[0.04] px-3 py-2 text-sm">Đơn đã hủy: {flow.cancelReason}</div>
      )}
      {rounds.length === 0 && flow.legacy.length === 0 && <p className="text-black/45">Chưa gửi duyệt</p>}
      {rounds.length > 0 && (
        <Collapse
          ghost
          defaultActiveKey={[String(rounds[0])]}
          items={rounds.map((round) => ({
            key: String(round),
            label: roundSummary(flow, round),
            children: <RoundBody flow={flow} round={round} />,
          }))}
        />
      )}
      {flow.legacy.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="text-xs font-medium text-black/45">Lịch sử trước khi nâng cấp quy trình</div>
          {flow.legacy.map((row) => (
            <ApprovalRow key={row.id} row={row} />
          ))}
        </div>
      )}
    </Card>
  );
}
