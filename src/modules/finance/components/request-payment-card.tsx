"use client";

import { DollarOutlined } from "@ant-design/icons";
import { Card, List, Tag } from "antd";
import Link from "next/link";

import { formatDateTime, formatMoney } from "@/shared/libs/format.lib";

import { PAYMENT_STATUS_META, VOUCHER_STATUS_META } from "../finance.constant";
import type { RequestPayment } from "../finance.query";

export function RequestPaymentCard({ payment }: { payment: RequestPayment }) {
  const status = PAYMENT_STATUS_META[payment.paymentStatus];
  return (
    <Card
      size="small"
      data-testid="request-payment"
      title={
        <span>
          <DollarOutlined className="mr-2" />
          Thanh toán
        </span>
      }
      extra={<Tag color={status.color}>{status.label}</Tag>}
    >
      <div className="mb-2 text-sm">
        Đã chi <strong>{formatMoney(payment.paidAmount)}</strong> / {formatMoney(payment.payableAmount)}
      </div>
      {payment.vouchers.length === 0 ? (
        <div className="text-xs text-black/45">Kế toán chưa lập phiếu chi.</div>
      ) : (
        <List
          size="small"
          dataSource={payment.vouchers}
          renderItem={(v) => (
            <List.Item key={v.id} className="!px-0">
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <Link href={`/workspace/finance/vouchers/${v.id}`}>
                  {v.code}
                  {v.kind === "REVERSAL" ? " (hủy chi)" : ""}
                </Link>
                <span>{formatMoney(v.amount)}</span>
                <span>
                  <Tag color={VOUCHER_STATUS_META[v.status].color}>{VOUCHER_STATUS_META[v.status].label}</Tag>
                  {v.confirmedAt && <span className="text-xs text-black/45">{formatDateTime(v.confirmedAt)}</span>}
                </span>
              </div>
            </List.Item>
          )}
        />
      )}
    </Card>
  );
}
