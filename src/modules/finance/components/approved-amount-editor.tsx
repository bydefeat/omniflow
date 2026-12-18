"use client";

import { App, Button, Input, InputNumber, Modal, Table, Typography } from "antd";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { compareQuantity, computeLine, formatVnd, isVatRate } from "@/shared/libs/money.lib";

import { reduceApprovedItemsAction } from "../finance.action";

export type EditableItem = {
  id: string;
  name: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  vatRate: string;
  totalAmount: string;
  approvedQuantity: string | null;
  approvedUnitPrice: string | null;
  approvedTotalAmount: string | null;
};

export const showQuantity = (q: string) => q.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

type Draft = { quantity: string | null; unitPrice: string | null; reason: string };

export function ApprovedAmountEditor({ requestId, items }: { requestId: string; items: EditableItem[] }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const current = (item: EditableItem) => ({
    quantity: item.approvedQuantity ?? item.quantity,
    unitPrice: item.approvedUnitPrice ?? item.unitPrice,
  });

  const changed = useMemo(
    () =>
      items.filter((item) => {
        const d = drafts[item.id];
        if (!d) return false;
        const c = current(item);
        try {
          return compareQuantity(d.quantity ?? c.quantity, c.quantity) !== 0 || (d.unitPrice ?? c.unitPrice) !== c.unitPrice;
        } catch {
          return true;
        }
      }),
    [drafts, items],
  );

  const totalOf = (item: EditableItem) => {
    const d = drafts[item.id];
    const c = current(item);
    if (!isVatRate(item.vatRate)) return null;
    try {
      return computeLine({ quantity: d?.quantity ?? c.quantity, unitPrice: d?.unitPrice ?? c.unitPrice, vatRate: item.vatRate }).totalAmount;
    } catch {
      return null;
    }
  };

  const newTotal = items.reduce((sum, item) => sum + (totalOf(item) ?? 0n), 0n);
  const oldTotal = items.reduce((sum, item) => sum + BigInt(item.approvedTotalAmount ?? item.totalAmount), 0n);

  function update(id: string, patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] ?? { quantity: null, unitPrice: null, reason: "" }), ...patch } }));
  }

  async function save() {
    const lines = changed.map((item) => {
      const d = drafts[item.id];
      const c = current(item);
      return {
        itemId: item.id,
        approvedQuantity: String(d.quantity ?? c.quantity),
        approvedUnitPrice: d.unitPrice ?? c.unitPrice,
        reason: d.reason,
      };
    });
    if (lines.some((l) => !l.reason.trim())) return message.error("Ghi lý do cho từng dòng duyệt giảm");
    setSaving(true);
    const [result, error] = await reduceApprovedItemsAction({ requestId, lines });
    setSaving(false);
    if (error) return message.error(error.message);
    message.success(`Đã duyệt giảm: ${formatVnd(result.before)} → ${formatVnd(result.after)}`);
    setOpen(false);
    setDrafts({});
    router.refresh();
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>Duyệt giảm số tiền</Button>
      <Modal
        title="Duyệt giảm số lượng hoặc đơn giá"
        open={open}
        width={1000}
        onCancel={() => setOpen(false)}
        okText="Lưu số được duyệt"
        cancelText="Đóng"
        okButtonProps={{ disabled: changed.length === 0, loading: saving }}
        onOk={save}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          Chỉ được giảm, không được tăng. Số đề nghị ban đầu được giữ nguyên để đối chiếu; phần chênh được trả lại ngân sách.
        </Typography.Paragraph>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={items}
          scroll={{ x: 900 }}
          columns={[
            { title: "Hạng mục", dataIndex: "name" },
            {
              title: "Đề nghị",
              width: 170,
              render: (_, item) => `${showQuantity(item.quantity)} ${item.unit} × ${formatVnd(item.unitPrice)}`,
            },
            {
              title: "SL duyệt",
              width: 110,
              render: (_, item) => (
                <InputNumber<string>
                  stringMode
                  min="0"
                  max={current(item).quantity}
                  step="1"
                  precision={2}
                  value={drafts[item.id]?.quantity ?? current(item).quantity}
                  onChange={(v) => update(item.id, { quantity: v == null ? null : String(v) })}
                  className="!w-full"
                />
              ),
            },
            {
              title: "Đơn giá duyệt",
              width: 170,
              render: (_, item) => (
                <MoneyInput
                  max={current(item).unitPrice}
                  value={drafts[item.id]?.unitPrice ?? current(item).unitPrice}
                  onChange={(v) => update(item.id, { unitPrice: v })}
                />
              ),
            },
            { title: "Thành tiền duyệt", width: 140, align: "right", render: (_, item) => formatVnd(totalOf(item)) },
            {
              title: "Lý do giảm",
              width: 220,
              render: (_, item) => (
                <Input
                  maxLength={500}
                  placeholder={changed.includes(item) ? "Bắt buộc" : ""}
                  status={changed.includes(item) && !drafts[item.id]?.reason.trim() ? "error" : undefined}
                  value={drafts[item.id]?.reason ?? ""}
                  onChange={(e) => update(item.id, { reason: e.target.value })}
                />
              ),
            },
          ]}
        />
        <div className="mt-3 text-right">
          Tổng được duyệt: <b>{formatVnd(oldTotal)}</b> → <b>{formatVnd(newTotal)}</b>
        </div>
      </Modal>
    </>
  );
}
