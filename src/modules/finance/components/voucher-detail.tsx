"use client";

import { Alert, App, Button, Card, Descriptions, Form, Input, Modal, Space, Tag } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd, readVndOnVoucher } from "@/shared/libs/money.lib";

import {
  acknowledgeReceiptAction,
  confirmVoucherAction,
  prepareReversalAction,
  revealVoucherAccountAction,
  signVoucherAction,
  updateVoucherPostingsAction,
  voidVoucherAction,
} from "../finance.action";
import {
  type PostingLine,
  PAYEE_TYPE_LABELS,
  REGIME_LABELS,
  SIGN_METHOD_LABELS,
  type SignMethod,
  VOUCHER_METHOD_LABELS,
  VOUCHER_STATUS_META,
} from "../finance.constant";
import type { FinanceAccess, VoucherDetailData } from "../finance.query";
import { PostingsEditor, PostingsView } from "./postings-editor";

type StepKind = "sign-chief" | "sign-director" | "confirm" | "reverse" | "void" | "postings";

const TITLES: Record<StepKind, string> = {
  "sign-chief": "Kế toán trưởng ký duyệt chi",
  "sign-director": "Giám đốc ký duyệt chi",
  confirm: "Xác nhận đã chi tiền",
  reverse: "Lập phiếu hủy chi (bút toán đảo)",
  void: "Hủy phiếu chưa chi",
  postings: "Sửa định khoản",
};

type Values = { password?: string; pin?: string; reason?: string; bankReference?: string; postings?: PostingLine[] };

export function VoucherDetail({
  data,
  access,
  viewerId,
  hasCertificate,
}: {
  data: VoucherDetailData;
  access: FinanceAccess;
  viewerId: string;
  hasCertificate: boolean;
}) {
  const router = useRouter();
  const { message } = App.useApp();
  const [step, setStep] = useState<StepKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [account, setAccount] = useState<string | null>(null);
  const [form] = Form.useForm<Values>();
  const v = data.v;
  const status = VOUCHER_STATUS_META[v.status];
  const isPayee = v.payeeUserId === viewerId;
  const involved = [v.requesterId, v.preparedById, v.chiefSignedById, v.directorSignedById].includes(viewerId);

  async function run(values: Values) {
    if (!step) return;
    setSaving(true);
    const password = values.password ?? "";
    let error: { message: string } | null = null;
    let nextId: string | null = null;
    if (step === "sign-chief" || step === "sign-director") {
      const slot = step === "sign-chief" ? "CHIEF" : "DIRECTOR";
      [, error] = await signVoucherAction(hasCertificate ? { voucherId: v.id, slot, pin: values.pin ?? "" } : { voucherId: v.id, slot, password });
    } else if (step === "postings") {
      [, error] = await updateVoucherPostingsAction({ voucherId: v.id, postings: values.postings ?? [] });
    } else if (step === "confirm") {
      [, error] = await confirmVoucherAction({ voucherId: v.id, bankReference: values.bankReference ?? null, password });
    } else if (step === "reverse") {
      const [created, failure] = await prepareReversalAction({ voucherId: v.id, reason: values.reason ?? "", password });
      error = failure;
      nextId = created?.id ?? null;
    } else {
      [, error] = await voidVoucherAction({ voucherId: v.id, reason: values.reason ?? "" });
    }
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã ghi nhận");
    setStep(null);
    form.resetFields();
    if (nextId) router.push(`/workspace/finance/vouchers/${nextId}`);
    else router.refresh();
  }

  async function reveal() {
    const [value, error] = await revealVoucherAccountAction({ voucherId: v.id });
    if (error) return message.error(error.message);
    setAccount(value);
  }

  async function acknowledge() {
    const [, error] = await acknowledgeReceiptAction({ voucherId: v.id });
    if (error) return message.error(error.message);
    message.success("Đã xác nhận nhận tiền");
    router.refresh();
  }

  const canSignChief = v.status === "DRAFT" && !v.chiefSignedById && !involved && access.signsChief;
  const canSignDirector = v.status === "DRAFT" && !v.directorSignedById && !involved && access.signsDirector;
  const canConfirm =
    v.status === "APPROVED" && !involved && (v.method === "CASH" ? access.isCashier : access.isCashier || access.roles.includes("accountant"));
  const canReverse = v.kind === "PAYMENT" && v.status === "CONFIRMED" && access.canPrepare && !data.reversal && viewerId !== v.requesterId;
  const canVoid = (v.status === "DRAFT" || v.status === "APPROVED") && (v.preparedById === viewerId || access.isChief);
  const canEditPostings = v.status === "DRAFT" && !v.chiefSignedById && !v.directorSignedById && v.preparedById === viewerId && access.canPrepare;
  const regime = v.accountingRegime === "TT133" ? "TT133" : "TT99";
  const isSigning = step === "sign-chief" || step === "sign-director";
  const signed = (name: string | null, at: Date | null, authorized: string | null, method: string | null) =>
    at
      ? `${name} · ${formatDateTime(at)}${authorized ? " (ký thay theo ủy quyền)" : ""}${method ? ` · xác nhận bằng ${SIGN_METHOD_LABELS[method as SignMethod] ?? method}` : ""}`
      : "Chưa ký";

  return (
    <>
      <PageHeader
        title={v.code}
        subtitle={`${v.kind === "REVERSAL" ? "Phiếu hủy chi" : VOUCHER_METHOD_LABELS[v.method]} · đơn ${data.requestCode}`}
        backHref="/workspace/finance/vouchers"
        extra={
          <Space wrap>
            <a href={`/workspace/finance/vouchers/${v.id}/pdf`} target="_blank" rel="noreferrer">
              <Button>In mẫu 02-TT</Button>
            </a>
            {canSignChief && <Button type="primary" onClick={() => setStep("sign-chief")}>Ký (Kế toán trưởng)</Button>}
            {canSignDirector && <Button type="primary" onClick={() => setStep("sign-director")}>Ký (Giám đốc)</Button>}
            {canConfirm && <Button type="primary" onClick={() => setStep("confirm")}>Xác nhận đã chi</Button>}
            {isPayee && v.status === "CONFIRMED" && v.kind === "PAYMENT" && !data.receivedAt && <Button onClick={acknowledge}>Tôi đã nhận đủ tiền</Button>}
            {canReverse && <Button danger onClick={() => setStep("reverse")}>Lập phiếu hủy chi</Button>}
            {canEditPostings && (
<Button onClick={() => setStep("postings")}>Sửa định khoản</Button>
            )}
            {canVoid && <Button danger onClick={() => setStep("void")}>Hủy phiếu</Button>}
          </Space>
        }
      />
      {v.status === "VOIDED" && <Alert className="mb-4" type="warning" title={`Đã hủy bởi ${data.voiderName} lúc ${formatDateTime(v.voidedAt)}: ${v.voidReason}`} />}
      {data.reversal && (
        <Alert className="mb-4" type="info" title={<>Phiếu này có phiếu hủy chi <Link href={`/workspace/finance/vouchers/${data.reversal.id}`}>{data.reversal.code}</Link></>} />
      )}
      {data.reversedCode && <Alert className="mb-4" type="info" title={`Phiếu đảo cho ${data.reversedCode}`} />}
      <Card>
        <Descriptions
          column={{ xs: 1, md: 2 }}
          items={[
            { key: "status", label: "Trạng thái", children: <Tag color={status.color}>{status.label}</Tag> },
            { key: "request", label: "Đơn", children: <Link href={`/workspace/finance/requests/${v.requestId}`}>{data.requestCode} · {data.requestTitle}</Link> },
            { key: "payee", label: "Người nhận", children: `${v.payeeName} (${PAYEE_TYPE_LABELS[v.payeeType]})` },
            { key: "address", label: "Địa chỉ", children: v.payeeAddress ?? "—" },
            { key: "amount", label: "Số tiền", children: <b>{formatVnd(v.amount)}</b> },
            { key: "words", label: "Bằng chữ", children: readVndOnVoucher(v.amount) },
            ...(v.pitWithholdingAmount ? [{ key: "pit", label: "Thuế TNCN khấu trừ dự kiến", children: formatVnd(v.pitWithholdingAmount) }] : []),
            { key: "desc", label: "Lý do chi", children: v.description },
            { key: "docs", label: "Chứng từ gốc kèm theo", children: v.attachedDocuments },
            { key: "postings", label: "Định khoản", children: <PostingsView regime={regime} postings={v.postings} /> },
            ...(v.method === "TRANSFER"
              ? [
                  {
                    key: "bank",
                    label: "Tài khoản thụ hưởng",
                    children: (
                      <Space wrap>
                        {`${v.beneficiaryName ?? ""} · ${account ?? v.maskedAccount} · ${v.bankName ?? ""}`}
                        {v.hasAccount && access.canSeeSensitive && !account && (
                          <Button size="small" type="link" onClick={reveal}>
                            Xem đầy đủ (ghi nhật ký)
                          </Button>
                        )}
                      </Space>
                    ),
                  },
                  { key: "ref", label: "Số UNC / mã giao dịch", children: v.bankReference ?? "—" },
                ]
              : []),
            { key: "prepared", label: "Người lập", children: `${data.preparerName} · ${formatDateTime(v.preparedAt)}` },
            { key: "chief", label: "Kế toán trưởng", children: signed(data.chiefName, v.chiefSignedAt, v.chiefAuthorizationId, v.chiefSignMethod) },
            { key: "director", label: "Giám đốc", children: signed(data.directorName, v.directorSignedAt, v.directorAuthorizationId, v.directorSignMethod) },
            ...(data.seals.length
              ? [
                  {
                    key: "seals",
                    label: "Dấu nội dung đã ký (SHA-256)",
                    children: (
                      <Space orientation="vertical" size={4}>
                        {data.seals.map((s) => (
                          <span key={s.slot}>
                            {s.slot}: <code>{s.prefix}…</code>{" "}
                            <Tag color={s.intact ? "success" : "error"}>{s.intact ? "Nội dung không đổi kể từ khi ký" : "Nội dung đã khác lúc ký"}</Tag>
                          </span>
                        ))}
                      </Space>
                    ),
                  },
                ]
              : []),
            { key: "cashier", label: "Thủ quỹ / người chi", children: v.confirmedAt ? `${data.confirmerName} · ${formatDateTime(v.confirmedAt)}` : "Chưa chi" },
            { key: "receipt", label: "Người nhận xác nhận", children: data.receivedAt ? formatDateTime(data.receivedAt) : "—" },
            { key: "regime", label: "Chế độ kế toán", children: REGIME_LABELS[v.accountingRegime as keyof typeof REGIME_LABELS] ?? v.accountingRegime },
          ]}
        />
      </Card>
      <Modal
        open={step !== null}
        title={step ? TITLES[step] : ""}
        width={step === "postings" ? 720 : undefined}
        onCancel={() => setStep(null)}
        okText="Xác nhận"
        cancelText="Đóng"
        okButtonProps={{ danger: step === "void" || step === "reverse" }}
        confirmLoading={saving}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={run} initialValues={step === "postings" ? { postings: v.postings ?? [] } : undefined}>
          {step === "postings" && <PostingsEditor regime={regime} />}
          {isSigning && (
            <Alert
              className="mb-4"
              type={hasCertificate ? "info" : "warning"}
              title={
                hasCertificate
                  ? `Ký duyệt chi ${formatVnd(v.amount)} bằng chứng thư số của bạn. Nhập mã PIN chứng thư số như khi ký văn bản.`
                  : "Bạn chưa kích hoạt chứng thư số. Chữ ký sẽ được xác nhận bằng mật khẩu tài khoản và ghi rõ cách xác nhận này trên phiếu. Nên kích hoạt chữ ký số tại Hồ sơ → Chữ ký số."
              }
            />
          )}
          {isSigning && hasCertificate && (
            <Form.Item name="pin" label="Mã PIN chứng thư số" rules={[{ required: true, pattern: /^\d{6,8}$/, message: "Mã PIN gồm 6–8 chữ số" }]}>
              <Input.Password autoComplete="off" inputMode="numeric" maxLength={8} />
            </Form.Item>
          )}
          {step === "confirm" && (
            <Alert className="mb-4" type="warning" title={`Xác nhận đã chi ${formatVnd(v.amount)} cho ${v.payeeName}. Sau khi xác nhận, phiếu không sửa, không xóa được.`} />
          )}
          {step === "confirm" && v.method === "TRANSFER" && (
            <Form.Item name="bankReference" label="Số ủy nhiệm chi / mã giao dịch ngân hàng" rules={[{ required: true }]}>
              <Input maxLength={50} />
            </Form.Item>
          )}
          {(step === "reverse" || step === "void") && (
            <Form.Item name="reason" label="Lý do" rules={[{ required: true }]}>
              <Input.TextArea rows={2} maxLength={500} />
            </Form.Item>
          )}
          {step !== "void" && step !== "postings" && !(isSigning && hasCertificate) && (
            <Form.Item name="password" label={isSigning ? "Mật khẩu tài khoản (chưa có chứng thư số)" : "Nhập lại mật khẩu để ký"} rules={[{ required: true }]}>
              <Input.Password autoComplete="current-password" />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </>
  );
}
