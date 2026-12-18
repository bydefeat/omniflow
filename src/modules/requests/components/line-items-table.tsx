"use client";

import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { type ColumnDef, tableFeatures, useTable } from "@tanstack/react-table";
import { Button, Input, InputNumber, Select, theme } from "antd";
import type { ReactNode } from "react";

import { computeLine, computeTotals, formatVnd, isPositiveQuantity, type LineMoney, VAT_RATES, type VatRate } from "@/shared/libs/money.lib";

import { MoneyInput } from "./money-input";

export type LineItemValue = {
  key: string;
  name: string;
  unit: string;
  quantity: string | null;
  unitPrice: string | null;
  vatRate: VatRate;
};

const features = tableFeatures({});

function renderTemplate<P>(template: unknown, props: P): ReactNode {
  return typeof template === "function" ? template(props) : (template as ReactNode);
}

const ZERO: LineMoney = { amount: 0n, taxAmount: 0n, totalAmount: 0n };

export function lineMoneyOf(item: Pick<LineItemValue, "quantity" | "unitPrice" | "vatRate">): LineMoney {
  if (!item.quantity || !item.unitPrice || !isPositiveQuantity(item.quantity)) return ZERO;
  try {
    return computeLine({ quantity: item.quantity, unitPrice: item.unitPrice, vatRate: item.vatRate });
  } catch {
    return ZERO;
  }
}

export const isBlankLineItem = (item: LineItemValue) => !item.name.trim() && !item.unit.trim() && item.unitPrice == null;

export function lineItemProblem(item: LineItemValue) {
  const missing = [
    !item.name.trim() && "tên",
    !item.unit.trim() && "đơn vị tính",
    !(item.quantity && isPositiveQuantity(item.quantity)) && "số lượng",
    item.unitPrice == null && "đơn giá",
  ].filter(Boolean);
  return missing.length > 0 ? `thiếu ${missing.join(", ")}` : null;
}

export const newLineItem = (): LineItemValue => ({
  key: crypto.randomUUID(),
  name: "",
  unit: "",
  quantity: "1",
  unitPrice: null,
  vatRate: "KCT",
});

const VAT_OPTIONS = VAT_RATES.map((rate) => ({ value: rate, label: rate === "KCT" ? "KCT" : `${rate}%` }));

type Props = {
  value?: LineItemValue[];
  onChange?: (value: LineItemValue[]) => void;
};

export function LineItemsTable({ value = [], onChange }: Props) {
  const { token } = theme.useToken();

  const update = (key: string, patch: Partial<LineItemValue>) =>
    onChange?.(value.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const columns: ColumnDef<typeof features, LineItemValue>[] = [
    { id: "index", header: "#", cell: ({ row }) => row.index + 1 },
    {
      id: "name",
      header: "Tên hàng hóa / chi phí",
      cell: ({ row }) => (
        <Input
          value={row.original.name}
          maxLength={200}
          status={row.original.name.trim() ? undefined : "warning"}
          onChange={(e) => update(row.original.key, { name: e.target.value })}
        />
      ),
    },
    {
      id: "unit",
      header: "ĐVT",
      cell: ({ row }) => (
        <Input
          value={row.original.unit}
          maxLength={20}
          placeholder="Cái"
          onChange={(e) => update(row.original.key, { unit: e.target.value })}
        />
      ),
    },
    {
      id: "quantity",
      header: "Số lượng",
      cell: ({ row }) => (
        <InputNumber<string>
          stringMode
          className="!w-full"
          min="0.01"
          max="99999999.99"
          step="1"
          decimalSeparator=","
          value={row.original.quantity}
          onChange={(quantity) => update(row.original.key, { quantity: quantity == null ? null : String(quantity) })}
        />
      ),
    },
    {
      id: "unitPrice",
      header: "Đơn giá chưa thuế",
      cell: ({ row }) => (
        <MoneyInput value={row.original.unitPrice} onChange={(unitPrice) => update(row.original.key, { unitPrice })} />
      ),
    },
    {
      id: "vatRate",
      header: "Thuế suất",
      cell: ({ row }) => (
        <Select
          className="w-full"
          value={row.original.vatRate}
          options={VAT_OPTIONS}
          onChange={(vatRate) => update(row.original.key, { vatRate })}
        />
      ),
    },
    {
      id: "amount",
      header: "Tiền trước thuế",
      cell: ({ row }) => <span className="whitespace-nowrap">{formatVnd(lineMoneyOf(row.original).amount)}</span>,
    },
    {
      id: "taxAmount",
      header: "Tiền thuế",
      cell: ({ row }) => <span className="whitespace-nowrap">{formatVnd(lineMoneyOf(row.original).taxAmount)}</span>,
    },
    {
      id: "totalAmount",
      header: "Thành tiền",
      cell: ({ row }) => <span className="whitespace-nowrap">{formatVnd(lineMoneyOf(row.original).totalAmount)}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <Button
          type="text"
          danger
          icon={<DeleteOutlined />}
          aria-label="Xóa dòng"
          onClick={() => onChange?.(value.filter((item) => item.key !== row.original.key))}
        />
      ),
    },
  ];

  const table = useTable({
    features,
    data: value,
    columns,
    getRowId: (row) => row.key,
  });

  const totals = computeTotals(value.map(lineMoneyOf));
  const widths: Record<string, string> = {
    index: "w-10",
    unit: "w-20",
    quantity: "w-28",
    unitPrice: "w-44",
    vatRate: "w-24",
    amount: "w-32 text-right",
    taxAmount: "w-28 text-right",
    totalAmount: "w-32 text-right",
    actions: "w-12",
  };
  const footer: [string, bigint][] = [
    ["Cộng tiền hàng", totals.amount],
    ["Thuế GTGT", totals.taxAmount],
    ["Tổng cộng thanh toán", totals.totalAmount],
  ];

  return (
    <div>
      <div className="overflow-x-auto rounded-lg" style={{ border: `1px solid ${token.colorBorderSecondary}` }}>
        <table className="w-full min-w-[1080px] border-collapse text-sm">
          <thead style={{ background: token.colorFillAlter }}>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th key={header.id} className={`px-3 py-2 text-left font-medium ${widths[header.id] ?? ""}`}>
                    {renderTemplate(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id} style={{ borderTop: `1px solid ${token.colorBorderSecondary}` }}>
                {row.getAllCells().map((cell) => (
                  <td key={cell.id} className={`px-2 py-1.5 ${widths[cell.column.id] ?? ""}`}>
                    {renderTemplate(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {value.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-6 text-center" style={{ color: token.colorTextTertiary }}>
                  Chưa có hạng mục nào
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            {footer.map(([label, amount], index) => (
              <tr key={label} style={{ borderTop: index === 0 ? `1px solid ${token.colorBorderSecondary}` : undefined }}>
                <td colSpan={8} className="px-3 py-1.5 text-right font-medium">
                  {label}
                </td>
                <td
                  className="px-3 py-1.5 text-right whitespace-nowrap"
                  style={index === 2 ? { color: token.colorPrimary, fontWeight: 600 } : undefined}
                >
                  {formatVnd(amount)}
                </td>
                <td />
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      <Button className="!mt-3" icon={<PlusOutlined />} onClick={() => onChange?.([...value, newLineItem()])}>
        Thêm hạng mục
      </Button>
    </div>
  );
}
