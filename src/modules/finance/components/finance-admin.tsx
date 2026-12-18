"use client";

import { App, Button, Card, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Radio, Select, Switch, Table, Tabs, Tag, Typography } from "antd";
import type { Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import {
  grantAuthorizationAction,
  revokeAuthorizationAction,
  saveExpenseCategoryAction,
  saveFinanceSettingAction,
  saveTypeSettingsAction,
} from "../finance.action";
import {
  CHART_OF_ACCOUNTS,
  DEFAULT_EXPENSE_ACCOUNT,
  FINANCE_KIND_LABELS,
  FINANCE_SETTING_DEFINITIONS,
  type FinanceSettings,
  OVER_BUDGET_POLICY_LABELS,
  REGIME_LABELS,
  type SettingDefinition,
  VAT_RATE_LABELS,
  type VatRateRule,
} from "../finance.constant";
import type { FinanceAdminData } from "../finance.query";

function useRun() {
  const router = useRouter();
  const { message } = App.useApp();
  return async (promise: Promise<readonly [unknown, { message: string } | null]>, ok = "Đã lưu") => {
    const [, error] = await promise;
    if (error) {
      message.error(error.message);
      return false;
    }
    message.success(ok);
    router.refresh();
    return true;
  };
}

function SettingEditor({ def, value }: { def: SettingDefinition; value: FinanceSettings[keyof FinanceSettings] }) {
  const run = useRun();
  const [draft, setDraft] = useState<unknown>(value);
  const save = () => run(saveFinanceSettingAction({ key: def.key, value: draft }));
  const control = (() => {
    switch (def.kind) {
      case "money":
        return <MoneyInput value={draft as string} onChange={(v) => setDraft(v ?? "0")} className="!w-48" />;
      case "int":
        return <InputNumber value={draft as number} min={0} onChange={(v) => setDraft(v ?? 0)} />;
      case "bool":
        return <Switch checked={draft as boolean} onChange={setDraft} />;
      case "regime":
        return <Radio.Group value={draft} onChange={(e) => setDraft(e.target.value)} options={Object.keys(REGIME_LABELS).map((k) => ({ value: k, label: k }))} />;
      case "text":
        return <Input value={draft as string} onChange={(e) => setDraft(e.target.value)} className="!w-72" />;
      case "vatRates":
        return (
          <div className="flex flex-col gap-1">
            {(draft as VatRateRule[]).map((row, i) => (
              <div key={`${row.rate}-${i}`} className="flex items-center gap-2">
                <Tag>{VAT_RATE_LABELS[row.rate]}</Tag>
                <Input
                  className="!w-36"
                  placeholder="Từ YYYY-MM-DD"
                  value={row.validFrom ?? ""}
                  onChange={(e) => setDraft((draft as VatRateRule[]).map((r, j) => (j === i ? { ...r, validFrom: e.target.value || null } : r)))}
                />
                <Input
                  className="!w-36"
                  placeholder="Đến YYYY-MM-DD"
                  value={row.validTo ?? ""}
                  onChange={(e) => setDraft((draft as VatRateRule[]).map((r, j) => (j === i ? { ...r, validTo: e.target.value || null } : r)))}
                />
              </div>
            ))}
          </div>
        );
    }
  })();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {control}
      <Button size="small" disabled={JSON.stringify(draft) === JSON.stringify(value)} onClick={save}>
        Lưu
      </Button>
    </div>
  );
}

type AuthValues = { scope: "DIRECTOR" | "CHIEF_ACCOUNTANT"; grantorId: string; granteeId: string; maxAmount: string; range: [Dayjs, Dayjs]; documentNo: string; documentDate: Dayjs };

export function FinanceAdmin({ data }: { data: FinanceAdminData }) {
  const run = useRun();
  const [authOpen, setAuthOpen] = useState(false);
  const [authForm] = Form.useForm<AuthValues>();
  const [catForm] = Form.useForm<{ code: string; name: string }>();

  const settingsTab = (
    <Table
      rowKey="key"
      pagination={false}
      dataSource={FINANCE_SETTING_DEFINITIONS}
      columns={[
        {
          title: "Cấu hình",
          width: 320,
          render: (_, d) => (
            <>
              <b>{d.label}</b>
              {d.validFrom && <div className="text-xs">Áp dụng từ {d.validFrom}</div>}
            </>
          ),
        },
        { title: "Giá trị", render: (_, d) => <SettingEditor def={d} value={data.settings[d.key]} /> },
        {
          title: "Căn cứ pháp lý",
          width: 380,
          render: (_, d) => (
            <>
              <Typography.Text className="text-xs">{d.legalBasis}</Typography.Text>
              {d.needsConfirmation && (
                <div>
                  <Tag color="warning" className="mt-1 whitespace-normal">
                    Cần xác nhận: {d.needsConfirmation}
                  </Tag>
                </div>
              )}
            </>
          ),
        },
      ]}
    />
  );

  const categoriesTab = (
    <>
      <Form
        form={catForm}
        layout="inline"
        className="mb-4"
        onFinish={async (v) => {
          if (await run(saveExpenseCategoryAction({ ...v, isActive: true }))) catForm.resetFields();
        }}
      >
        <Form.Item name="code" rules={[{ required: true }]}>
          <Input placeholder="Mã (VD: CTP)" maxLength={20} />
        </Form.Item>
        <Form.Item name="name" rules={[{ required: true }]}>
          <Input placeholder="Tên khoản mục" maxLength={200} />
        </Form.Item>
        <Button htmlType="submit">Thêm khoản mục</Button>
      </Form>
      <Table
        rowKey="id"
        pagination={false}
        dataSource={data.categories}
        columns={[
          { title: "Mã", dataIndex: "code", width: 120 },
          { title: "Tên", dataIndex: "name" },
          {
            title: "Đang dùng",
            width: 120,
            render: (_, c) => <Switch checked={c.isActive} onChange={(isActive) => run(saveExpenseCategoryAction({ id: c.id, code: c.code, name: c.name, isActive }))} />,
          },
        ]}
      />
    </>
  );

  const typesTab = (
    <Table
      rowKey="id"
      pagination={false}
      dataSource={data.types}
      scroll={{ x: 1000 }}
      columns={[
        { title: "Loại đơn", render: (_, t) => `${t.code} · ${t.name}` },
        {
          title: "Nghiệp vụ tiền",
          width: 200,
          render: (_, t) => (
            <Select
              className="w-full"
              allowClear
              placeholder="Không liên quan tiền"
              value={t.kind}
              options={Object.entries(FINANCE_KIND_LABELS).map(([value, label]) => ({ value, label }))}
              onChange={(kind) =>
                run(
                  saveTypeSettingsAction({
                    requestTypeId: t.id,
                    kind: kind ?? null,
                    expenseCategoryId: t.expenseCategoryId ?? data.categories[0]?.id ?? "",
                    overBudgetPolicy: t.overBudgetPolicy ?? "BLOCK",
                    requireInvoices: t.requireInvoices ?? false,
                    minAttachments: t.minAttachments ?? 0,
                  }),
                )
              }
            />
          ),
        },
        {
          title: "Khoản mục",
          width: 180,
          render: (_, t) =>
            t.kind && (
              <Select
                className="w-full"
                value={t.expenseCategoryId}
                options={data.categories.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(expenseCategoryId) =>
                  run(saveTypeSettingsAction({ requestTypeId: t.id, kind: t.kind, expenseCategoryId, overBudgetPolicy: t.overBudgetPolicy!, requireInvoices: t.requireInvoices!, minAttachments: t.minAttachments! }))
                }
              />
            ),
        },
        {
          title: "Khi vượt ngân sách",
          width: 280,
          render: (_, t) =>
            t.kind && (
              <Select
                className="w-full"
                value={t.overBudgetPolicy}
                options={Object.entries(OVER_BUDGET_POLICY_LABELS).map(([value, label]) => ({ value, label }))}
                onChange={(overBudgetPolicy) =>
                  run(saveTypeSettingsAction({ requestTypeId: t.id, kind: t.kind, expenseCategoryId: t.expenseCategoryId!, overBudgetPolicy, requireInvoices: t.requireInvoices!, minAttachments: t.minAttachments! }))
                }
              />
            ),
        },
        {
          title: "Bắt buộc hóa đơn",
          width: 130,
          render: (_, t) =>
            t.kind && (
              <Switch
                checked={t.requireInvoices ?? false}
                disabled={t.kind === "PAYMENT" || t.kind === "SETTLEMENT"}
                onChange={(requireInvoices) =>
                  run(saveTypeSettingsAction({ requestTypeId: t.id, kind: t.kind, expenseCategoryId: t.expenseCategoryId!, overBudgetPolicy: t.overBudgetPolicy!, requireInvoices, minAttachments: t.minAttachments! }))
                }
              />
            ),
        },
        {
          title: "Tệp tối thiểu",
          width: 110,
          render: (_, t) =>
            t.kind && (
              <InputNumber
                min={0}
                max={20}
                defaultValue={t.minAttachments ?? 0}
                onBlur={(e) => {
                  const minAttachments = Number(e.target.value || 0);
                  if (minAttachments !== t.minAttachments)
                    run(saveTypeSettingsAction({ requestTypeId: t.id, kind: t.kind, expenseCategoryId: t.expenseCategoryId!, overBudgetPolicy: t.overBudgetPolicy!, requireInvoices: t.requireInvoices!, minAttachments }));
                }}
              />
            ),
        },
        {
          title: "TK chi phí ghi Nợ (chi cho nhân viên, cá nhân)",
          width: 260,
          render: (_, t) =>
            (t.kind === "PAYMENT" || t.kind === "PURCHASE") && (
              <Select
                className="w-full"
                allowClear
                showSearch={{ optionFilterProp: "label" }}
                placeholder={`Mặc định ${DEFAULT_EXPENSE_ACCOUNT[data.settings.accountingRegime]}`}
                value={t.debitAccount ?? undefined}
                options={Object.entries(CHART_OF_ACCOUNTS[data.settings.accountingRegime]).map(([value, name]) => ({ value, label: `${value} – ${name}` }))}
                onChange={(debitAccount) =>
                  run(saveTypeSettingsAction({ requestTypeId: t.id, kind: t.kind, expenseCategoryId: t.expenseCategoryId!, overBudgetPolicy: t.overBudgetPolicy!, requireInvoices: t.requireInvoices!, minAttachments: t.minAttachments!, debitAccount: debitAccount ?? null }))
                }
              />
            ),
        },
      ]}
    />
  );

  const authTab = (
    <>
      <Button className="mb-4" type="primary" onClick={() => setAuthOpen(true)}>
        Ghi nhận văn bản ủy quyền ký chi
      </Button>
      <Table
        rowKey="id"
        pagination={false}
        dataSource={data.authorizations}
        scroll={{ x: 900 }}
        columns={[
          { title: "Văn bản", render: (_, a) => `${a.documentNo} ngày ${a.documentDate}` },
          { title: "Ký thay", render: (_, a) => (a.scope === "DIRECTOR" ? "Giám đốc" : "Kế toán trưởng") },
          { title: "Người ủy quyền → được ủy quyền", render: (_, a) => `${a.grantorName} → ${a.granteeName}` },
          { title: "Hạn mức mỗi phiếu", align: "right", render: (_, a) => formatVnd(a.maxAmount) },
          { title: "Hiệu lực", render: (_, a) => `${a.validFrom} → ${a.validTo}` },
          {
            key: "actions",
            render: (_, a) =>
              a.revokedAt ? (
                <Tag>Thu hồi {formatDateTime(a.revokedAt)}</Tag>
              ) : (
                <Popconfirm title="Thu hồi ủy quyền?" okText="Thu hồi" cancelText="Không" onConfirm={() => run(revokeAuthorizationAction({ id: a.id }))}>
                  <Button type="link" danger size="small">
                    Thu hồi
                  </Button>
                </Popconfirm>
              ),
          },
        ]}
      />
      <Modal
        open={authOpen}
        title="Văn bản ủy quyền ký chứng từ chi"
        onCancel={() => setAuthOpen(false)}
        okText="Ghi nhận"
        cancelText="Đóng"
        onOk={() => authForm.submit()}
        destroyOnHidden
      >
        <Form
          form={authForm}
          layout="vertical"
          initialValues={{ scope: "DIRECTOR" }}
          onFinish={async (v) => {
            const done = await run(
              grantAuthorizationAction({
                scope: v.scope,
                grantorId: v.grantorId,
                granteeId: v.granteeId,
                maxAmount: v.maxAmount,
                validFrom: v.range[0].format("YYYY-MM-DD"),
                validTo: v.range[1].format("YYYY-MM-DD"),
                documentNo: v.documentNo,
                documentDate: v.documentDate.format("YYYY-MM-DD"),
              }),
            );
            if (done) setAuthOpen(false);
          }}
        >
          <Form.Item name="scope" label="Ký thay">
            <Radio.Group options={[{ value: "DIRECTOR", label: "Giám đốc" }, { value: "CHIEF_ACCOUNTANT", label: "Kế toán trưởng" }]} />
          </Form.Item>
          <Form.Item name="grantorId" label="Người ủy quyền" rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={data.people.map((p) => ({ value: p.id, label: p.name }))} />
          </Form.Item>
          <Form.Item name="granteeId" label="Người được ủy quyền" rules={[{ required: true }]}>
            <Select showSearch optionFilterProp="label" options={data.people.map((p) => ({ value: p.id, label: p.name }))} />
          </Form.Item>
          <Form.Item name="maxAmount" label="Hạn mức mỗi phiếu" rules={[{ required: true }]}>
            <MoneyInput />
          </Form.Item>
          <Form.Item name="range" label="Thời hạn" rules={[{ required: true }]}>
            <DatePicker.RangePicker format="DD/MM/YYYY" className="w-full" />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="documentNo" label="Số văn bản" rules={[{ required: true }]}>
              <Input maxLength={50} />
            </Form.Item>
            <Form.Item name="documentDate" label="Ngày văn bản" rules={[{ required: true }]}>
              <DatePicker format="DD/MM/YYYY" className="w-full" />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </>
  );

  return (
    <Card>
      <Tabs
        items={[
          { key: "settings", label: "Cấu hình pháp lý", children: settingsTab },
          { key: "categories", label: "Khoản mục chi", children: categoriesTab },
          { key: "types", label: "Loại đơn tiền", children: typesTab },
          { key: "authorizations", label: "Ủy quyền ký chi", children: authTab },
        ]}
      />
    </Card>
  );
}
