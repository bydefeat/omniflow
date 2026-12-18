"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Form, Select, Typography } from "antd";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { formatVnd } from "@/shared/libs/money.lib";

import { type AccountingRegime, CHART_OF_ACCOUNTS, POSTING_SIDE_LABELS, type PostingLine, REGIME_LABELS } from "../finance.constant";

const SIDE_OPTIONS = Object.entries(POSTING_SIDE_LABELS).map(([value, label]) => ({ value, label }));

export function accountLabel(regime: AccountingRegime, account: string) {
  return `${account} – ${CHART_OF_ACCOUNTS[regime][account] ?? "ngoài danh mục"}`;
}

export function PostingsEditor({ regime }: { regime: AccountingRegime }) {
  const accounts = Object.entries(CHART_OF_ACCOUNTS[regime]).map(([value, name]) => ({ value, label: `${value} – ${name}` }));
  return (
    <div>
      <Typography.Text strong>Định khoản</Typography.Text>
      <Typography.Paragraph type="secondary" className="!mb-2 text-xs">
        Danh mục tài khoản theo {REGIME_LABELS[regime]}. Tổng Nợ và tổng Có phải bằng số tiền phiếu; định khoản khóa khi có chữ ký đầu tiên.
      </Typography.Paragraph>
      <Form.List name="postings">
        {(fields, { add, remove }) => (
          <>
            {fields.map((field) => (
              <div key={field.key} className="flex items-start gap-2" data-testid="posting-line">
                <Form.Item name={[field.name, "side"]} className="!mb-2 w-24" rules={[{ required: true }]}>
                  <Select options={SIDE_OPTIONS} aria-label="Nợ/Có" />
                </Form.Item>
                <Form.Item name={[field.name, "account"]} className="!mb-2 min-w-0 flex-1" rules={[{ required: true, message: "Chọn tài khoản" }]}>
                  <Select showSearch={{ optionFilterProp: "label" }} options={accounts} aria-label="Tài khoản" />
                </Form.Item>
                <Form.Item name={[field.name, "amount"]} className="!mb-2 w-44" rules={[{ required: true, message: "Nhập số tiền" }]}>
                  <MoneyInput />
                </Form.Item>
                <Button type="text" danger icon={<DeleteOutlined />} aria-label="Xóa dòng định khoản" onClick={() => remove(field.name)} />
              </div>
            ))}
            <Button size="small" icon={<PlusOutlined />} onClick={() => add({ side: "DEBIT", account: undefined, amount: null })}>
              Thêm dòng
            </Button>
          </>
        )}
      </Form.List>
    </div>
  );
}

export function PostingsView({ regime, postings }: { regime: AccountingRegime; postings: PostingLine[] | null }) {
  if (!postings?.length) return <>Chưa định khoản</>;
  return (
    <div className="space-y-0.5">
      {postings.map((line, i) => (
        <div key={i}>
          <b>{POSTING_SIDE_LABELS[line.side]}</b> {accountLabel(regime, line.account)}: {formatVnd(line.amount)}
        </div>
      ))}
    </div>
  );
}
