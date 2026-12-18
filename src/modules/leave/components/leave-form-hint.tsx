"use client";

import { Alert } from "antd";

import type { LeaveFormContext } from "../leave.query";
import { formatDays, leaveDays, leaveKindOf, leaveProblem, readLeave } from "../leave.service";

export function LeaveFormHint({ context, formData }: { context: LeaveFormContext; formData: Record<string, unknown> }) {
  const leave = readLeave(formData);
  const dates = formData.leaveDates;
  const from = leave?.from ?? (Array.isArray(dates) ? (dates[0] as string) : null);
  const year = from ? Number(from.slice(0, 4)) : context.balances[0].year;
  const balance = context.balances.find((b) => b.year === year) ?? context.balances[0];
  const summary = `Còn ${formatDays(balance.remaining)} ngày phép năm ${balance.year}${
    balance.pending ? ` (${formatDays(balance.pending)} ngày đang chờ duyệt)` : ""
  }`;
  if (!leave) return <Alert type="info" showIcon className="!mb-6" title={summary} />;

  const holidays = new Set(context.holidays);
  const workingDays = leaveDays(leave, holidays);
  const problem = leaveProblem({ ...leave, workingDays, available: balance.available });
  const annual = leaveKindOf(leave.kind).annual;
  return (
    <Alert
      type={problem ? "error" : "info"}
      showIcon
      className="!mb-6"
      title={summary}
      description={
        problem ??
        `Đơn này: ${formatDays(workingDays)} ngày làm việc (đã trừ cuối tuần, ngày lễ)${
          annual ? `, sau khi duyệt còn ${formatDays(balance.remaining - workingDays)} ngày` : ", không trừ phép năm"
        }.`
      }
    />
  );
}
