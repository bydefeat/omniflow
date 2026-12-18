"use client";

import { DollarOutlined } from "@ant-design/icons";
import { Button } from "antd";
import Link from "next/link";

export function FinanceLink({ requestId, label = "Hóa đơn & tài chính" }: { requestId: string; label?: string }) {
  return (
    <Link href={`/workspace/finance/requests/${requestId}`}>
      <Button icon={<DollarOutlined />}>{label}</Button>
    </Link>
  );
}
