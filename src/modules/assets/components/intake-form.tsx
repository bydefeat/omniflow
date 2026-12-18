"use client";

import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, DatePicker, Form, Input, InputNumber, Select } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { PageHeader } from "@/shared/components/ui/page-header";
import { formatNumber } from "@/shared/libs/format.lib";

import { recordAssets } from "../assets.action";
import { ASSET_CATEGORIES, ASSET_CLASS_META } from "../assets.constant";
import type { IntakeCandidate } from "../assets.query";
import { classifyAsset, classReason, defaultUnitCost } from "../assets.service";

type Values = {
  name: string;
  category: (typeof ASSET_CATEGORIES)[number];
  purchaseDate: Dayjs;
  cost: string;
  usefulLifeMonths: number;
  departmentId?: string;
  note?: string;
  units: { serial?: string; holderUserId?: string }[];
};

type Props = {
  item: IntakeCandidate | null;
  people: { id: string; name: string; title: string; departmentName: string }[];
  departments: { id: string; name: string }[];
};

export function IntakeForm({ item, people, departments }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<Values>();
  const [saving, setSaving] = useState(false);
  const cost = Form.useWatch("cost", form);
  const life = Form.useWatch("usefulLifeMonths", form);
  const max = item ? Math.min(item.available, 50) : 50;
  const assetClass = cost && life ? classifyAsset(BigInt(cost), life) : null;

  async function submit(values: Values) {
    setSaving(true);
    const [result, error] = await recordAssets({
      sourceItemId: item?.itemId ?? null,
      name: values.name,
      category: values.category,
      purchaseDate: values.purchaseDate.format("YYYY-MM-DD"),
      cost: values.cost,
      usefulLifeMonths: values.usefulLifeMonths,
      departmentId: values.departmentId ?? null,
      note: values.note ?? null,
      units: values.units.map((u) => ({ serial: u.serial ?? null, holderUserId: u.holderUserId ?? null })),
    });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success(`Đã ghi tăng ${result.codes.length} tài sản: ${result.codes.join(", ")}`);
    router.push("/workspace/assets?tab=all");
  }

  return (
    <>
      <PageHeader
        title="Ghi tăng tài sản"
        subtitle={item ? `Từ đơn ${item.requestCode}: ${item.name} (còn ${formatNumber(item.available)} ${item.unit.toLowerCase()} chưa ghi tăng)` : "Ghi tăng tài sản không qua đơn mua sắm"}
        backHref={item ? "/workspace/assets?tab=intake" : "/workspace/assets"}
      />
      <Card>
        <Form<Values>
          form={form}
          layout="vertical"
          requiredMark={false}
          onFinish={submit}
          initialValues={{
            name: item?.name,
            category: ASSET_CATEGORIES[0],
            purchaseDate: dayjs(),
            cost: item ? defaultUnitCost(item) : undefined,
            usefulLifeMonths: 36,
            departmentId: item?.departmentId ?? undefined,
            units: Array.from({ length: item ? max : 1 }, () => ({ holderUserId: undefined })),
          }}
        >
          <div className="grid gap-x-4 md:grid-cols-2">
            <Form.Item name="name" label="Tên tài sản" rules={[{ required: true, min: 2, message: "Nhập tên tài sản" }]}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="category" label="Nhóm tài sản" rules={[{ required: true }]}>
              <Select options={ASSET_CATEGORIES.map((c) => ({ value: c, label: c }))} />
            </Form.Item>
            <Form.Item name="purchaseDate" label="Ngày nhận, đưa vào sử dụng" rules={[{ required: true, message: "Chọn ngày" }]}>
              <DatePicker format="DD/MM/YYYY" className="w-full" disabledDate={(d) => d.isAfter(dayjs())} />
            </Form.Item>
            <Form.Item
              name="cost"
              label="Nguyên giá mỗi đơn vị (đ, chưa gồm VAT được khấu trừ)"
              rules={[{ required: true, message: "Nhập nguyên giá" }]}
            >
              <MoneyInput className="w-full" />
            </Form.Item>
            <Form.Item name="usefulLifeMonths" label="Thời gian sử dụng dự kiến (tháng)" rules={[{ required: true }]}>
              <InputNumber min={1} max={600} className="w-full" />
            </Form.Item>
            <Form.Item name="departmentId" label="Bộ phận quản lý (khi nhập kho)">
              <Select allowClear options={departments.map((d) => ({ value: d.id, label: d.name }))} />
            </Form.Item>
          </div>
          {assetClass && (
            <Alert
              className="mb-4"
              type={assetClass === "FIXED_ASSET" ? "info" : "success"}
              showIcon
              title={`Phân loại tự động: ${ASSET_CLASS_META[assetClass].label}`}
              description={classReason(BigInt(cost), life)}
            />
          )}
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
          <Form.List name="units">
            {(fields, { add, remove }) => (
              <Card size="small" title={`Từng tài sản (${fields.length})`} className="mb-4">
                {fields.map((field, index) => (
                  <div key={field.key} className="grid items-start gap-x-3 md:grid-cols-[2rem_1fr_1fr_2rem]">
                    <span className="pt-1 text-gray-500">{index + 1}.</span>
                    <Form.Item name={[field.name, "serial"]}>
                      <Input placeholder="Số serial" maxLength={100} />
                    </Form.Item>
                    <Form.Item name={[field.name, "holderUserId"]}>
                      <Select
                        allowClear
                        placeholder="Cấp phát cho (bỏ trống = nhập kho)"
                        showSearch={{ optionFilterProp: "label" }}
                        options={people.map((p) => ({ value: p.id, label: `${p.name} · ${p.departmentName}` }))}
                      />
                    </Form.Item>
                    <Button type="text" icon={<MinusCircleOutlined />} aria-label="Bỏ dòng" disabled={fields.length === 1} onClick={() => remove(field.name)} />
                  </div>
                ))}
                <Button icon={<PlusOutlined />} disabled={fields.length >= max} onClick={() => add({})}>
                  Thêm tài sản
                </Button>
              </Card>
            )}
          </Form.List>
          <Button type="primary" htmlType="submit" loading={saving}>
            Ghi tăng
          </Button>
        </Form>
      </Card>
    </>
  );
}
