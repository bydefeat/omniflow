"use client";

import { Alert, App, Button, Form, Input, InputNumber, Modal, Radio, Table, Tag, Tooltip, Typography } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd, maxVnd } from "@/shared/libs/money.lib";

import { prepareVoucherAction } from "../finance.action";
import {
  type AccountingRegime,
  FINANCE_KIND_LABELS,
  PAYEE_TYPE_LABELS,
  PAYMENT_STATUS_META,
  type PostingLine,
  VOUCHER_METHOD_LABELS,
} from "../finance.constant";
import type { PayableRow } from "../finance.query";
import { defaultPostings, voucherVat } from "../finance.service";
import { PostingsEditor } from "./postings-editor";

type Values = {
  method: "CASH" | "TRANSFER";
  payeeType: "EMPLOYEE" | "SUPPLIER" | "INDIVIDUAL";
  payeeName: string;
  payeeAddress?: string;
  bankName?: string;
  bankAccountNo?: string;
  beneficiaryName?: string;
  amount: string;
  description: string;
  attachedDocuments: number;
  postings: PostingLine[];
};

function postingsFor(row: PayableRow, regime: AccountingRegime, v: Pick<Values, "method" | "payeeType" | "amount">) {
  const amount = BigInt(v.amount && /^\d+$/.test(v.amount) ? v.amount : "0");
  return defaultPostings({
    regime,
    kind: row.kind,
    payeeType: v.payeeType,
    method: v.method,
    amount,
    deductibleVat: voucherVat({ committedBefore: BigInt(row.committedAmount), amount, invoiceTotal: BigInt(row.invoiceTotal), deductibleVat: BigInt(row.deductibleVat) }),
    typeDebitAccount: row.typeDebitAccount,
  });
}

function VoucherModal({ row, regime, onClose }: { row: PayableRow; regime: AccountingRegime; onClose: () => void }) {
  const router = useRouter();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const method = Form.useWatch("method", form);
  const payeeType = Form.useWatch("payeeType", form);
  const remaining = maxVnd(BigInt(row.payableAmount ?? "0") - BigInt(row.committedAmount) - BigInt(row.linkedAmount), 0n);
  const supplierName = row.supplierName ?? row.invoiceSeller;
  const supplierPayee = Boolean(supplierName) && (row.kind === "PURCHASE" || row.kind === "PAYMENT");
  const base: Pick<Values, "method" | "payeeType" | "amount"> = {
    method: "TRANSFER",
    payeeType: supplierPayee ? "SUPPLIER" : "EMPLOYEE",
    amount: remaining.toString(),
  };
  const initialValues = {
    ...base,
    ...(supplierPayee
      ? {
          payeeName: supplierName,
          payeeAddress: row.supplierAddress ?? undefined,
          bankName: row.supplierBankName ?? undefined,
          beneficiaryName: row.supplierBeneficiary ?? undefined,
        }
      : { payeeName: row.requesterName }),
    description: (row.approvedLines ? `${row.title}: ${row.approvedLines}` : row.title).slice(0, 500),
    attachedDocuments: row.attachedDocuments,
    postings: postingsFor(row, regime, base),
  };

  function choosePayee(type: Values["payeeType"]) {
    if (type === "EMPLOYEE") return form.setFieldsValue({ payeeName: row.requesterName, payeeAddress: undefined });
    if (type !== "SUPPLIER" || !supplierName) return;
    form.setFieldsValue({
      payeeName: supplierName,
      payeeAddress: row.supplierAddress ?? undefined,
      bankName: row.supplierBankName ?? undefined,
      beneficiaryName: row.supplierBeneficiary ?? undefined,
      bankAccountNo: undefined,
    });
  }

  async function submit(values: Values) {
    setSaving(true);
    setProblem(null);
    const [result, error] = await prepareVoucherAction({
      requestId: row.id,
      method: values.method,
      payeeType: values.payeeType,
      payeeName: values.payeeName,
      payeeAddress: values.payeeAddress ?? null,
      bankName: values.bankName ?? null,
      bankAccountNo: values.bankAccountNo ?? null,
      beneficiaryName: values.beneficiaryName ?? null,
      amount: values.amount,
      description: values.description,
      attachedDocuments: values.attachedDocuments ?? 0,
      postings: values.postings,
    });
    setSaving(false);
    if (error) return setProblem(error.message);
    if (result.warnings.length) modal.warning({ title: `Đã lập ${result.code}`, content: result.warnings.join("\n") });
    else message.success(`Đã lập ${result.code}, chờ Kế toán trưởng và Giám đốc ký`);
    onClose();
    router.push(`/workspace/finance/vouchers/${result.id}`);
  }

  return (
    <Modal
      open
      title={`Lập phiếu chi cho ${row.code}`}
      width={680}
      onCancel={onClose}
      okText="Lập phiếu"
      cancelText="Đóng"
      confirmLoading={saving}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Typography.Paragraph>
        Phải chi {formatVnd(row.payableAmount)} · đã lập phiếu {formatVnd(row.committedAmount)} · còn được lập <b>{formatVnd(remaining)}</b>
      </Typography.Paragraph>
      {problem && <Alert type="error" showIcon className="!mb-4" title="Chưa lập được phiếu chi" description={problem} />}
      <Form
        form={form}
        layout="vertical"
        onFinish={submit}
        onValuesChange={(changed: Partial<Values>, all: Values) => {
          if ("method" in changed || "payeeType" in changed || "amount" in changed) form.setFieldValue("postings", postingsFor(row, regime, all));
        }}
        initialValues={initialValues}
      >
        <Form.Item name="method" label="Hình thức chi">
          <Radio.Group optionType="button" options={Object.entries(VOUCHER_METHOD_LABELS).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        <Form.Item name="payeeType" label="Người nhận">
          <Radio.Group
            options={Object.entries(PAYEE_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            onChange={(e) => choosePayee(e.target.value)}
          />
        </Form.Item>
        <div className="grid grid-cols-2 gap-x-3">
          <Form.Item name="payeeName" label="Họ tên / tên đơn vị nhận tiền" rules={[{ required: true }]}>
            <Input maxLength={200} disabled={payeeType === "EMPLOYEE"} />
          </Form.Item>
          <Form.Item name="payeeAddress" label="Địa chỉ / bộ phận">
            <Input maxLength={300} />
          </Form.Item>
        </div>
        {method === "TRANSFER" && payeeType === "EMPLOYEE" && (
          <Alert className="mb-4" type="info" title="Chuyển vào tài khoản người đề nghị đã đăng ký (kèm đồng ý xử lý dữ liệu cá nhân)." />
        )}
        {method === "TRANSFER" && payeeType !== "EMPLOYEE" && (
          <div className="grid grid-cols-3 gap-x-3">
            <Form.Item name="bankName" label="Ngân hàng" rules={[{ required: true }]}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item
              name="bankAccountNo"
              label="Số tài khoản"
              extra={payeeType === "SUPPLIER" && row.supplierBankLast4 ? `Để trống: dùng tài khoản ****${row.supplierBankLast4} trong danh mục nhà cung cấp` : undefined}
              rules={[{ required: !(payeeType === "SUPPLIER" && row.supplierBankLast4), pattern: /^[\d\s]{6,30}$/, message: "6–20 chữ số" }]}
            >
              <Input maxLength={30} autoComplete="off" />
            </Form.Item>
            <Form.Item name="beneficiaryName" label="Tên người thụ hưởng" rules={[{ required: true }]}>
              <Input maxLength={200} />
            </Form.Item>
          </div>
        )}
        <div className="grid grid-cols-3 gap-x-3">
          <Form.Item name="amount" label="Số tiền chi" className="col-span-2" rules={[{ required: true }]}>
            <MoneyInput max={remaining.toString()} />
          </Form.Item>
          <Form.Item name="attachedDocuments" label="Số chứng từ gốc kèm theo">
            <InputNumber min={0} max={999} className="!w-full" />
          </Form.Item>
        </div>
        <Form.Item name="description" label="Lý do chi" rules={[{ required: true }]}>
          <Input maxLength={500} />
        </Form.Item>
        <PostingsEditor regime={regime} />
      </Form>
    </Modal>
  );
}

export function PayablesTable({ rows, regime }: { rows: PayableRow[]; regime: AccountingRegime }) {
  const [selected, setSelected] = useState<PayableRow | null>(null);
  return (
    <>
      <Table
        rowKey="id"
        dataSource={rows}
        scroll={{ x: 1450 }}
        columns={[
          { title: "Đơn", render: (_, r) => <Link href={`/workspace/finance/requests/${r.id}`}>{r.code}</Link>, width: 140 },
          { title: "Nội dung", width: 300, render: (_, r) => <>{r.title}<div className="text-xs text-gray-500">{r.requesterName} · {r.departmentName}</div></> },
          { title: "Loại", width: 150, render: (_, r) => FINANCE_KIND_LABELS[r.kind] },
          { title: "Phải chi", align: "right", width: 140, render: (_, r) => formatVnd(r.payableAmount) },
          { title: "Đã chi", align: "right", width: 140, render: (_, r) => formatVnd(r.paidAmount) },
          { title: "Đã lập phiếu", align: "right", width: 140, render: (_, r) => formatVnd(r.committedAmount) },
          {
            title: "Trạng thái",
            width: 170,
            render: (_, r) => (
              <>
                {r.paymentStatus && <Tag color={PAYMENT_STATUS_META[r.paymentStatus].color}>{PAYMENT_STATUS_META[r.paymentStatus].label}</Tag>}
                {r.unverifiedInvoices > 0 && <Tag color="warning">{r.unverifiedInvoices} HĐ chưa tra cứu</Tag>}
                {r.acceptancePending && (
                  <Link href={`/workspace/finance/requests/${r.id}`}>
                    <Tag color="warning">Chờ xác nhận biên bản nghiệm thu</Tag>
                  </Link>
                )}
              </>
            ),
          },
          { title: "Duyệt lúc", width: 140, render: (_, r) => formatDateTime(r.completedAt) },
          {
            key: "actions",
            width: 130,
            fixed: "right",
            render: (_, r) =>
              BigInt(r.committedAmount) + BigInt(r.linkedAmount) < BigInt(r.payableAmount ?? "0") &&
              (r.blockedReason || r.acceptancePending ? (
                <Tooltip title={r.blockedReason ?? "Xác nhận biên bản nghiệm thu người đề nghị tải lên trước khi lập phiếu chi"}>
                  <Button size="small" disabled>
                    Lập phiếu chi
                  </Button>
                </Tooltip>
              ) : (
                <Button size="small" type="primary" onClick={() => setSelected(r)}>
                  Lập phiếu chi
                </Button>
              )),
          },
        ]}
      />
      {selected && <VoucherModal row={selected} regime={regime} onClose={() => setSelected(null)} />}
    </>
  );
}
