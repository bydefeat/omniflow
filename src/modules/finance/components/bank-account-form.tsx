"use client";

import { Alert, App, Button, Card, Checkbox, Descriptions, Form, Input, Popconfirm, Typography } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatDateTime } from "@/shared/libs/format.lib";

import { registerBankAccountAction, revokeBankAccountAction } from "../finance.action";

type Account = { bankName: string; holderName: string; masked: string; consentVersion: string; consentAt: Date } | null;
type Values = { bankName: string; holderName: string; accountNo: string; consent: boolean };

export function BankAccountForm({ account, consentText, consentVersion }: { account: Account; consentText: string; consentVersion: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const consent = Form.useWatch("consent", form);

  async function save(values: Values) {
    setSaving(true);
    const [, error] = await registerBankAccountAction({ ...values, consent: values.consent as true });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu tài khoản nhận tiền");
    form.resetFields();
    router.refresh();
  }

  async function revoke() {
    const [, error] = await revokeBankAccountAction();
    if (error) return message.error(error.message);
    message.success("Đã thu hồi đồng ý; các lần chi sau sẽ trả bằng tiền mặt hoặc khi bạn đăng ký lại");
    router.refresh();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Tài khoản đang dùng">
        {account ? (
          <>
            <Descriptions
              column={1}
              items={[
                { key: "bank", label: "Ngân hàng", children: account.bankName },
                { key: "holder", label: "Chủ tài khoản", children: account.holderName },
                { key: "no", label: "Số tài khoản", children: account.masked },
                { key: "consent", label: "Đồng ý", children: `Phiên bản ${account.consentVersion} lúc ${formatDateTime(account.consentAt)}` },
              ]}
            />
            <Popconfirm title="Thu hồi đồng ý và ngừng dùng tài khoản này?" okText="Thu hồi" cancelText="Không" onConfirm={revoke}>
              <Button danger>Thu hồi đồng ý</Button>
            </Popconfirm>
          </>
        ) : (
          <Typography.Text type="secondary">Chưa đăng ký. Kế toán chỉ chuyển khoản tạm ứng/hoàn ứng vào tài khoản bạn đăng ký ở đây.</Typography.Text>
        )}
      </Card>
      <Card title={account ? "Đổi tài khoản" : "Đăng ký tài khoản nhận tiền"}>
        <Form form={form} layout="vertical" onFinish={save} initialValues={{ consent: false }}>
          <Form.Item name="bankName" label="Ngân hàng, chi nhánh" rules={[{ required: true }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="holderName" label="Tên chủ tài khoản (không dấu, như trên thẻ)" rules={[{ required: true }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="accountNo" label="Số tài khoản" rules={[{ required: true, pattern: /^[\d\s]{6,30}$/, message: "6–20 chữ số" }]}>
            <Input maxLength={30} autoComplete="off" />
          </Form.Item>
          <Alert className="mb-3" type="info" title={`Thông báo xử lý dữ liệu cá nhân (phiên bản ${consentVersion})`} description={consentText} />
          <Form.Item name="consent" valuePropName="checked">
            <Checkbox>Tôi đã đọc và đồng ý với nội dung trên</Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving} disabled={!consent}>
            Lưu tài khoản
          </Button>
        </Form>
      </Card>
    </div>
  );
}
