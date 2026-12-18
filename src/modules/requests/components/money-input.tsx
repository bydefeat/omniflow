"use client";

import { InputNumber } from "antd";

const MAX_VND = "999999999999999";

function format(value: string | undefined, info: { userTyping: boolean; input: string }) {
  if (info.userTyping) return info.input;
  if (value == null || value === "") return "";
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function parse(text: string | undefined) {
  const trimmed = (text ?? "").replace(/\s/g, "").replace(/đ$/i, "");
  if (!/^(\d*|\d{1,3}(\.\d{3})+)$/.test(trimmed)) return "NaN";
  return trimmed.replace(/\./g, "").replace(/^0+(?=\d)/, "");
}

type Props = {
  value?: string | null;
  onChange?: (value: string | null) => void;
  max?: string;
  status?: "warning" | "error";
  disabled?: boolean;
  placeholder?: string;
  className?: string;
};

export function MoneyInput({ value, onChange, max = MAX_VND, status, disabled, placeholder, className }: Props) {
  return (
    <InputNumber<string>
      stringMode
      className={className ?? "!w-full"}
      min="0"
      max={max}
      precision={0}
      step="1000"
      suffix="đ"
      status={status}
      disabled={disabled}
      placeholder={placeholder}
      value={value ?? null}
      formatter={format}
      parser={parse}
      onChange={(next) => onChange?.(next == null || next === "" ? null : String(next))}
    />
  );
}
