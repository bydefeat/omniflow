"use client";

import { App, Alert, Button, Card, DatePicker, Descriptions, Form, Input, Modal, Radio, Select, Space, Table, Tag, Tooltip, Typography } from "antd";
import dayjs from "dayjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import {
  addInvoiceAction,
  confirmSettlementAction,
  removeInvoiceAction,
  saveFinanceDetailsAction,
  verifyInvoiceAction,
} from "../finance.action";
import {
  FINANCE_KIND_LABELS,
  INVOICE_LOOKUP_URL,
  INVOICE_PAYMENT_METHOD_LABELS,
  INVOICE_RELATION_LABELS,
  ORGANIZATION,
  PAYMENT_STATUS_META,
  SETTLEMENT_OUTCOME_LABELS,
  VERIFICATION_LABELS,
  VOUCHER_STATUS_META,
} from "../finance.constant";
import type { RequestFinancePanelData, SupplierRow } from "../finance.query";
import { invoiceComparison } from "../finance.service";
import { ApprovedAmountEditor } from "./approved-amount-editor";

const EDITABLE = ["DRAFT", "NEEDS_INFO", "RETURNED"];

export type FinanceViewer = {
  isRequester: boolean;
  canPrepare: boolean;
  canSettle: boolean;
  canReduce: boolean;
};

type OpenAdvance = { requestId: string; code: string | null; title: string; amount: string; dueDate: string };

type InvoiceValues = {
  relation: "ORIGINAL" | "REPLACEMENT" | "ADJUSTMENT";
  decrease: boolean;
  templateCode: string;
  symbol: string;
  number: string;
  issueDate: dayjs.Dayjs;
  sellerTaxCode: string;
  sellerName: string;
  buyerTaxCode: string;
  subtotalAmount: string;
  taxAmount: string;
  paymentMethod: "CASH" | "NON_CASH";
  originalTemplateCode?: string;
  originalSymbol?: string;
  originalNumber?: string;
};

function InvoiceModal({
  requestId,
  open,
  onClose,
  suppliers,
  supplierId,
}: {
  requestId: string;
  open: boolean;
  onClose: () => void;
  suppliers: SupplierRow[];
  supplierId: string | null;
}) {
  const router = useRouter();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<InvoiceValues>();
  const [saving, setSaving] = useState(false);
  const relation = Form.useWatch("relation", form);

  async function submit(values: InvoiceValues) {
    const sign = values.relation === "ADJUSTMENT" && values.decrease ? "-" : "";
    setSaving(true);
    const [result, error] = await addInvoiceAction({
      requestId,
      templateCode: values.templateCode,
      symbol: values.symbol,
      number: values.number,
      issueDate: values.issueDate.format("YYYY-MM-DD"),
      sellerTaxCode: values.sellerTaxCode,
      sellerName: values.sellerName,
      buyerTaxCode: values.buyerTaxCode?.trim() || null,
      subtotalAmount: sign + (values.subtotalAmount ?? "0"),
      taxAmount: sign + (values.taxAmount ?? "0"),
      paymentMethod: values.paymentMethod,
      relation: values.relation,
      original:
        values.relation === "ORIGINAL"
          ? null
          : { templateCode: values.originalTemplateCode ?? "", symbol: values.originalSymbol ?? "", number: values.originalNumber ?? "" },
      attachmentId: null,
    });
    setSaving(false);
    if (error) return message.error(error.message);
    if (result.warnings.length) modal.warning({ title: "Đã thêm hóa đơn, có lưu ý", content: result.warnings.map((w) => <p key={w}>{w}</p>) });
    else message.success("Đã thêm hóa đơn");
    form.resetFields();
    onClose();
    router.refresh();
  }

  return (
    <Modal
      title="Thêm hóa đơn GTGT"
      open={open}
      width={760}
      onCancel={onClose}
      okText="Thêm hóa đơn"
      cancelText="Đóng"
      confirmLoading={saving}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={submit}
        initialValues={{ relation: "ORIGINAL", templateCode: "1", paymentMethod: "NON_CASH", buyerTaxCode: ORGANIZATION.taxCode, decrease: false }}
      >
        <Form.Item name="relation" label="Loại hóa đơn">
          <Radio.Group optionType="button" options={Object.entries(INVOICE_RELATION_LABELS).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        {relation && relation !== "ORIGINAL" && (
          <Space.Compact className="mb-4 w-full">
            <Form.Item name="originalTemplateCode" noStyle rules={[{ required: true }]}>
              <Input placeholder="Mẫu số HĐ gốc" style={{ width: "25%" }} />
            </Form.Item>
            <Form.Item name="originalSymbol" noStyle rules={[{ required: true }]}>
              <Input placeholder="Ký hiệu HĐ gốc" style={{ width: "35%" }} />
            </Form.Item>
            <Form.Item name="originalNumber" noStyle rules={[{ required: true }]}>
              <Input placeholder="Số HĐ gốc" style={{ width: "40%" }} />
            </Form.Item>
          </Space.Compact>
        )}
        <div className="grid grid-cols-4 gap-x-3">
          <Form.Item name="templateCode" label="Mẫu số" rules={[{ required: true, pattern: /^[1-9]$/, message: "1 chữ số 1–9" }]}>
            <Input maxLength={1} />
          </Form.Item>
          <Form.Item name="symbol" label="Ký hiệu" rules={[{ required: true, message: "VD: C26TAA" }]} normalize={(v: string) => v?.toUpperCase()}>
            <Input maxLength={6} placeholder="C26TAA" />
          </Form.Item>
          <Form.Item name="number" label="Số hóa đơn" rules={[{ required: true, pattern: /^\d{1,8}$/, message: "Tối đa 8 chữ số" }]}>
            <Input maxLength={8} />
          </Form.Item>
          <Form.Item name="issueDate" label="Ngày lập" rules={[{ required: true }]}>
            <DatePicker format="DD/MM/YYYY" className="w-full" disabledDate={(d) => d.isAfter(dayjs(), "day")} />
          </Form.Item>
        </div>
        <div className="grid grid-cols-3 gap-x-3">
          {suppliers.length > 0 && (
            <Form.Item label="Chọn từ danh mục nhà cung cấp" className="col-span-3">
              <Select
                showSearch
                allowClear
                defaultValue={supplierId ?? undefined}
                optionFilterProp="label"
                placeholder="Tên hoặc mã số thuế"
                options={suppliers.map((s) => ({ value: s.id, label: `${s.name} · ${s.taxCode}` }))}
                onChange={(id) => {
                  const picked = suppliers.find((s) => s.id === id);
                  if (picked) form.setFieldsValue({ sellerTaxCode: picked.taxCode, sellerName: picked.name });
                }}
              />
            </Form.Item>
          )}
          <Form.Item name="sellerTaxCode" label="MST người bán" rules={[{ required: true, pattern: /^\d{10}(-\d{3})?$|^\d{12}$/, message: "10 số, 10-3 số hoặc 12 số" }]}>
            <Input maxLength={14} />
          </Form.Item>
          <Form.Item name="sellerName" label="Tên người bán" className="col-span-2" rules={[{ required: true }]}>
            <Input maxLength={300} />
          </Form.Item>
        </div>
        <div className="grid grid-cols-3 gap-x-3">
          <Form.Item name="buyerTaxCode" label="MST người mua" extra={`Công ty: ${ORGANIZATION.taxCode}`}>
            <Input maxLength={14} />
          </Form.Item>
          <Form.Item name="subtotalAmount" label="Tiền hàng trước thuế" rules={[{ required: true }]}>
            <MoneyInput />
          </Form.Item>
          <Form.Item name="taxAmount" label="Tiền thuế GTGT" rules={[{ required: true }]}>
            <MoneyInput />
          </Form.Item>
        </div>
        <Form.Item name="paymentMethod" label="Hình thức thanh toán cho người bán">
          <Radio.Group options={Object.entries(INVOICE_PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        {relation === "ADJUSTMENT" && (
          <Form.Item name="decrease" label="Chiều điều chỉnh">
            <Radio.Group options={[{ value: false, label: "Điều chỉnh tăng" }, { value: true, label: "Điều chỉnh giảm" }]} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}

function PasswordModal(props: {
  title: string;
  open: boolean;
  onClose: () => void;
  onSubmit: (values: { password: string; amount?: string | null }) => Promise<boolean>;
  amountLabel?: string;
}) {
  const [form] = Form.useForm<{ password: string; amount?: string | null }>();
  const [saving, setSaving] = useState(false);
  return (
    <Modal
      title={props.title}
      open={props.open}
      onCancel={props.onClose}
      okText="Xác nhận"
      cancelText="Đóng"
      confirmLoading={saving}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={async (values) => {
          setSaving(true);
          const done = await props.onSubmit(values);
          setSaving(false);
          if (done) props.onClose();
        }}
      >
        {props.amountLabel && (
          <Form.Item name="amount" label={props.amountLabel} rules={[{ required: true }]}>
            <MoneyInput />
          </Form.Item>
        )}
        <Form.Item name="password" label="Nhập lại mật khẩu để ký xác nhận" rules={[{ required: true }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function RequestFinancePanel({
  data,
  viewer,
  openAdvances,
  suppliers,
}: {
  data: RequestFinancePanelData;
  viewer: FinanceViewer;
  openAdvances: OpenAdvance[];
  suppliers: SupplierRow[];
}) {
  const router = useRouter();
  const { message, modal } = App.useApp();
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const editable = EDITABLE.includes(data.status);
  const canEditInvoices =
    (viewer.isRequester && editable) ||
    (viewer.canPrepare && !viewer.isRequester && data.kind === "PURCHASE" && data.approvedAmount != null && data.paymentStatus !== "PAID");
  const activeInvoices = data.invoices.filter((i) => !i.voidedAt);
  const invoiceTotal = activeInvoices.reduce((s, i) => s + BigInt(i.totalAmount), 0n);

  const comparison = invoiceComparison({
    invoiceTotal,
    invoiceCount: activeInvoices.length,
    proposed: data.totalAmount == null ? null : BigInt(data.totalAmount),
    approved: data.approvedAmount == null ? null : BigInt(data.approvedAmount),
  });
  const supplier = suppliers.find((s) => s.id === data.supplierId);

  async function saveDetails(patch: { settlementDueDate?: string | null; advanceRequestId?: string | null; supplierId?: string | null }) {
    const [, error] = await saveFinanceDetailsAction({ requestId: data.id, ...patch });
    if (error) return message.error(error.message);
    message.success("Đã lưu");
    router.refresh();
  }

  function removeInvoice(invoiceId: string) {
    let reason = "";
    modal.confirm({
      title: data.code ? "Hủy hóa đơn khỏi đơn" : "Xóa hóa đơn khỏi bản nháp",
      content: data.code ? <Input placeholder="Lý do hủy" onChange={(e) => (reason = e.target.value)} /> : "Hóa đơn chưa nộp sẽ bị xóa.",
      okText: data.code ? "Hủy hóa đơn" : "Xóa",
      okButtonProps: { danger: true },
      cancelText: "Không",
      onOk: async () => {
        const [, error] = await removeInvoiceAction({ invoiceId, reason });
        if (error) {
          message.error(error.message);
          throw error;
        }
        router.refresh();
      },
    });
  }

  function verify(invoiceId: string) {
    let result: "VALID" | "INVALID" = "VALID";
    let note = "";
    modal.confirm({
      title: "Ghi nhận kết quả tra cứu hóa đơn",
      width: 520,
      content: (
        <div className="flex flex-col gap-3">
          <Typography.Text>
            Tra cứu trên <a href={INVOICE_LOOKUP_URL} target="_blank" rel="noreferrer">{INVOICE_LOOKUP_URL}</a> rồi ghi kết quả. Kết quả không sửa được sau khi lưu.
          </Typography.Text>
          <Radio.Group defaultValue="VALID" onChange={(e) => (result = e.target.value)} options={Object.entries(VERIFICATION_LABELS).map(([value, label]) => ({ value, label }))} />
          <Input.TextArea rows={2} placeholder="Ghi chú (bắt buộc nếu không hợp lệ)" onChange={(e) => (note = e.target.value)} />
        </div>
      ),
      okText: "Lưu kết quả",
      cancelText: "Đóng",
      onOk: async () => {
        const [, error] = await verifyInvoiceAction({ invoiceId, result, note });
        if (error) {
          message.error(error.message);
          throw error;
        }
        router.refresh();
      },
    });
  }

  const budgetItems = data.budget
    ? [
        { key: "plan", label: `Dự toán ${data.categoryName} ${data.budget.year}`, children: formatVnd(data.budget.plan) },
        { key: "reserved", label: "Đang giữ chỗ", children: formatVnd(data.budget.reserved) },
        { key: "consumed", label: "Đã chi", children: formatVnd(data.budget.consumed) },
        { key: "available", label: "Còn lại", children: <b>{formatVnd(data.budget.available)}</b> },
        { key: "mine", label: "Đơn này đang giữ", children: formatVnd(data.reservedForRequest) },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <Card
        size="small"
        title={`Tài chính · ${FINANCE_KIND_LABELS[data.kind!]}`}
        extra={viewer.canReduce && <ApprovedAmountEditor requestId={data.id} items={data.items} />}
      >
        <Descriptions
          size="small"
          column={{ xs: 1, md: 2 }}
          items={[
            { key: "total", label: "Tổng đề nghị", children: formatVnd(data.totalAmount) },
            { key: "approved", label: "Được duyệt", children: formatVnd(data.approvedAmount) },
            { key: "payable", label: "Phải chi", children: formatVnd(data.payableAmount) },
            {
              key: "paid",
              label: "Đã chi",
              children: (
                <>
                  {formatVnd(data.paidAmount)}{" "}
                  {data.paymentStatus && <Tag color={PAYMENT_STATUS_META[data.paymentStatus].color}>{PAYMENT_STATUS_META[data.paymentStatus].label}</Tag>}
                </>
              ),
            },
            ...budgetItems,
          ]}
        />
        {!data.budget && data.code == null && (
          <Typography.Text type="secondary">Ngân sách được kiểm tra khi nộp đơn theo phòng ban và khoản mục {data.categoryName}.</Typography.Text>
        )}
      </Card>

      {(data.kind === "PURCHASE" || data.kind === "PAYMENT") && (
        <Card size="small" title="Nhà cung cấp">
          {viewer.isRequester && editable ? (
            <Select
              showSearch
              allowClear
              className="w-full max-w-xl"
              optionFilterProp="label"
              placeholder="Chọn nhà cung cấp trong danh mục"
              value={data.supplierId ?? undefined}
              onChange={(id) => saveDetails({ supplierId: id ?? null })}
              options={suppliers.filter((s) => s.isActive || s.id === data.supplierId).map((s) => ({ value: s.id, label: `${s.name} · MST ${s.taxCode}` }))}
            />
          ) : supplier ? (
            <span>
              <b>{supplier.name}</b> · MST {supplier.taxCode}
              {supplier.bankAccountLast4 && ` · TK ****${supplier.bankAccountLast4} ${supplier.bankName ?? ""}`}
            </span>
          ) : (
            <Typography.Text type="secondary">Chưa chọn nhà cung cấp</Typography.Text>
          )}
        </Card>
      )}

      {data.kind === "ADVANCE" && (
        <Card size="small" title="Tạm ứng">
          <Space wrap>
            <span>Hạn hoàn ứng:</span>
            {viewer.isRequester && editable ? (
              <DatePicker
                format="DD/MM/YYYY"
                value={data.settlementDueDate ? dayjs(data.settlementDueDate) : null}
                disabledDate={(d) => d.isBefore(dayjs(), "day")}
                onChange={(d) => saveDetails({ settlementDueDate: d ? d.format("YYYY-MM-DD") : null })}
              />
            ) : (
              <b>{data.settlementDueDate ? dayjs(data.settlementDueDate).format("DD/MM/YYYY") : "—"}</b>
            )}
            {data.advance && <Tag color={data.advance.status === "OPEN" ? "warning" : "success"}>{data.advance.status === "OPEN" ? "Chưa quyết toán" : "Đã tất toán"}</Tag>}
          </Space>
        </Card>
      )}

      {data.kind === "SETTLEMENT" && (
        <Card size="small" title="Quyết toán tạm ứng">
          <Space wrap className="mb-2">
            <span>Khoản tạm ứng:</span>
            {viewer.isRequester && editable ? (
              <Select
                className="min-w-72"
                placeholder="Chọn khoản tạm ứng"
                value={data.advanceRequestId}
                onChange={(v) => saveDetails({ advanceRequestId: v })}
                options={openAdvances.map((a) => ({ value: a.requestId, label: `${a.code} · ${formatVnd(a.amount)} · hạn ${dayjs(a.dueDate).format("DD/MM/YYYY")}` }))}
              />
            ) : (
              <b>{data.advanceCode ?? "—"}</b>
            )}
          </Space>
          {data.settlementOutcome && (
            <Alert
              type={data.settlementConfirmedAt ? "success" : "info"}
              title={`${SETTLEMENT_OUTCOME_LABELS[data.settlementOutcome]}: ${formatVnd(data.settlementDifference && BigInt(data.settlementDifference) < 0n ? -BigInt(data.settlementDifference) : data.settlementDifference)}`}
              description={data.settlementConfirmedAt ? `Kế toán đã xác nhận lúc ${formatDateTime(data.settlementConfirmedAt)}` : undefined}
              action={
                viewer.canSettle && !data.settlementConfirmedAt && data.settlementOutcome !== "PAY_EXTRA" ? (
                  <Button size="small" type="primary" onClick={() => setSettleOpen(true)}>
                    {data.settlementOutcome === "REFUND" ? "Xác nhận đã thu" : "Xác nhận tất toán"}
                  </Button>
                ) : undefined
              }
            />
          )}
          <PasswordModal
            title={data.settlementOutcome === "REFUND" ? "Xác nhận đã thu tiền tạm ứng thừa" : "Xác nhận tất toán tạm ứng"}
            open={settleOpen}
            onClose={() => setSettleOpen(false)}
            amountLabel={data.settlementOutcome === "REFUND" ? "Số tiền đã thu" : undefined}
            onSubmit={async (values) => {
              const [, error] = await confirmSettlementAction({ requestId: data.id, receivedAmount: values.amount ?? null, password: values.password });
              if (error) {
                message.error(error.message);
                return false;
              }
              message.success("Đã tất toán khoản tạm ứng");
              router.refresh();
              return true;
            }}
          />
        </Card>
      )}

      <Card
        size="small"
        title={`Hóa đơn (${activeInvoices.length}) · tổng ${formatVnd(invoiceTotal)}`}
        extra={canEditInvoices && <Button onClick={() => setInvoiceOpen(true)}>Thêm hóa đơn</Button>}
      >
        {data.requireInvoices && data.totalAmount && invoiceTotal !== BigInt(data.totalAmount) && editable && (
          <Alert className="mb-3" type="warning" title={`Tổng hóa đơn ${formatVnd(invoiceTotal)} chưa khớp tổng đề nghị ${formatVnd(data.totalAmount)}; chưa nộp được đơn`} />
        )}
        {activeInvoices.length > 0 && (
          <Descriptions
            className="mb-3"
            size="small"
            column={3}
            items={[
              { key: "invoices", label: "Tổng hóa đơn", children: <b>{formatVnd(invoiceTotal)}</b> },
              { key: "proposed", label: "Tổng đề nghị", children: formatVnd(data.totalAmount) },
              { key: "approved", label: "Được duyệt", children: formatVnd(data.approvedAmount) },
            ]}
          />
        )}
        {comparison && <Alert className="mb-3" type="warning" showIcon title={comparison} />}
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={data.invoices}
          scroll={{ x: 900 }}
          rowClassName={(r) => (r.voidedAt ? "opacity-50" : "")}
          columns={[
            {
              title: "Hóa đơn",
              render: (_, r) => (
                <>
                  <div>
                    {r.templateCode}
                    {r.symbol} · số {r.number}
                  </div>
                  <Typography.Text type="secondary" className="text-xs">
                    {dayjs(r.issueDate).format("DD/MM/YYYY")} · {INVOICE_RELATION_LABELS[r.relation]}
                  </Typography.Text>
                </>
              ),
            },
            { title: "Người bán", render: (_, r) => <>{r.sellerName}<div className="text-xs">MST {r.sellerTaxCode}</div></> },
            { title: "Tổng tiền", align: "right", width: 140, render: (_, r) => formatVnd(r.totalAmount) },
            {
              title: "Tình trạng",
              width: 220,
              render: (_, r) => (
                <Space size={[4, 4]} wrap>
                  {r.voidedAt && <Tag>Đã hủy: {r.voidReason}</Tag>}
                  {r.verificationResult && (
                    <Tooltip title={`${r.verifiedByName ?? ""} · ${formatDateTime(r.verifiedAt)} ${r.verificationNote ?? ""}`}>
                      <Tag color={r.verificationResult === "VALID" ? "success" : "error"}>{VERIFICATION_LABELS[r.verificationResult]}</Tag>
                    </Tooltip>
                  )}
                  {!r.voidedAt && !r.verificationResult && <Tag color="warning">Chưa tra cứu</Tag>}
                  {r.vatNonDeductible && <Tag color="orange">Không khấu trừ GTGT</Tag>}
                  {r.citNonDeductible && <Tag color="orange">Không tính chi phí được trừ</Tag>}
                  {r.warnings.length > 0 && (
                    <Tooltip title={r.warnings.join("\n")}>
                      <Tag color="gold">{r.warnings.length} lưu ý</Tag>
                    </Tooltip>
                  )}
                </Space>
              ),
            },
            {
              key: "actions",
              width: 150,
              render: (_, r) =>
                !r.voidedAt && (
                  <Space size={0}>
                    {viewer.canPrepare && !viewer.isRequester && !r.verificationResult && (
                      <Button type="link" size="small" onClick={() => verify(r.id)}>
                        Ghi tra cứu
                      </Button>
                    )}
                    {canEditInvoices && (
                      <Button type="link" size="small" danger onClick={() => removeInvoice(r.id)}>
                        {data.code ? "Hủy" : "Xóa"}
                      </Button>
                    )}
                  </Space>
                ),
            },
          ]}
        />
        <InvoiceModal
          requestId={data.id}
          open={invoiceOpen}
          onClose={() => setInvoiceOpen(false)}
          suppliers={suppliers.filter((s) => s.isActive)}
          supplierId={data.supplierId}
        />
      </Card>

      {data.reductions.length > 0 && (
        <Card size="small" title="Lịch sử duyệt giảm">
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={data.reductions}
            columns={[
              { title: "Hạng mục", dataIndex: "itemName" },
              { title: "Từ", align: "right", render: (_, r) => formatVnd(r.fromTotal) },
              { title: "Còn", align: "right", render: (_, r) => formatVnd(r.toTotal) },
              { title: "Lý do", dataIndex: "reason" },
              { title: "Người duyệt", render: (_, r) => `${r.actorName} · ${formatDateTime(r.createdAt)}` },
            ]}
          />
        </Card>
      )}

      {data.vouchers.length > 0 && (
        <Card size="small" title="Phiếu chi">
          <Table
            rowKey="id"
            size="small"
            pagination={false}
            dataSource={data.vouchers}
            columns={[
              { title: "Số phiếu", render: (_, r) => <Link href={`/workspace/finance/vouchers/${r.id}`}>{r.code}</Link> },
              { title: "Loại", render: (_, r) => (r.kind === "REVERSAL" ? "Hủy chi" : r.method === "CASH" ? "Tiền mặt" : "Chuyển khoản") },
              { title: "Số tiền", align: "right", render: (_, r) => formatVnd(r.kind === "REVERSAL" ? `-${r.amount}` : r.amount) },
              { title: "Trạng thái", render: (_, r) => <Tag color={VOUCHER_STATUS_META[r.status].color}>{VOUCHER_STATUS_META[r.status].label}</Tag> },
            ]}
          />
        </Card>
      )}
    </div>
  );
}
