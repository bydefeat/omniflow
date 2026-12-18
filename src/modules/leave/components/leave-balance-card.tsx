"use client";

import { Card, Statistic } from "antd";
import Link from "next/link";

import type { Balance } from "../leave.service";

export function LeaveBalanceCard({ balance }: { balance: Balance }) {
  return (
    <Card
      title={`Ngày phép năm ${balance.year}`}
      extra={<Link href="/workspace/requests/new">Xin nghỉ phép</Link>}
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Statistic title="Còn lại" value={balance.remaining} decimalSeparator="," suffix="ngày" />
        <Statistic title="Đang chờ duyệt" value={balance.pending} decimalSeparator="," suffix="ngày" />
        <Statistic title="Đã nghỉ" value={balance.used} decimalSeparator="," suffix="ngày" />
        <Statistic
          title="Được hưởng"
          value={balance.entitled + balance.carried + balance.adjustment}
          suffix="ngày"
        />
      </div>
      <p className="!mb-0 !mt-4 text-xs text-black/45">
        {balance.entitled} ngày theo Điều 113, 114 Bộ luật Lao động 2019
        {balance.carried ? ` · ${balance.carried} ngày chuyển từ năm trước` : ""}
        {balance.adjustment ? ` · điều chỉnh ${balance.adjustment > 0 ? "+" : ""}${balance.adjustment} ngày` : ""}. Chỉ nghỉ phép năm
        trừ vào số dư; nghỉ ốm và nghỉ việc riêng không trừ.
      </p>
    </Card>
  );
}
