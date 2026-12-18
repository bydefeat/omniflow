"use client";

import { ClockCircleOutlined } from "@ant-design/icons";
import { Alert } from "antd";

import { formatDateTime, formatDuration } from "@/shared/libs/format.lib";

import type { Whereabouts } from "../approvals.whereabouts";

export function WhereaboutsCell({ where }: { where: Whereabouts | null }) {
  if (!where) return <span className="text-black/45">—</span>;
  return (
    <div className="text-xs leading-5" data-testid="whereabouts">
      <div className="font-medium">{where.stage}</div>
      {where.holders.length > 0 && <div>{where.holders.join(", ")}</div>}
      {where.waitingSeconds != null && (
        <div className={where.overdue ? "font-medium text-red-600" : "text-black/45"}>
          {where.overdue ? "Quá hạn · " : ""}chờ {formatDuration(where.waitingSeconds)}
        </div>
      )}
    </div>
  );
}

export function WhereaboutsNotice({ where }: { where: Whereabouts | null }) {
  if (!where) return null;
  const parts = [
    where.holders.join(", "),
    where.waitingSeconds != null ? formatDuration(where.waitingSeconds) : null,
    where.dueAt ? `hạn ${formatDateTime(where.dueAt)}` : null,
  ].filter(Boolean);
  return (
    <Alert
      className="!mb-6"
      showIcon
      icon={<ClockCircleOutlined />}
      type={where.overdue ? "error" : "info"}
      data-testid="whereabouts-notice"
      title={
        <span>
          <strong>Đang chờ: {where.stage}</strong>
          {parts.length > 0 && ` — ${parts.join(" — ")}`}
          {where.overdue && " (đã quá hạn)"}
        </span>
      }
    />
  );
}
