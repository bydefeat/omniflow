"use client";

import { Alert, Steps, Tag } from "antd";

import { STEP_MODE_META } from "@/modules/request-types/request-types.constant";
import type { StepMode } from "@/modules/request-types/request-types.validation";
import { formatVnd } from "@/shared/libs/money.lib";

export type RoutePreviewData = {
  totalAmount: string;
  requiresRequesterSignature: boolean;
  problems: string[];
  steps: {
    stepOrder: number;
    name: string;
    mode: StepMode;
    quorum: number | null;
    applies: boolean;
    reason: string | null;
    origin: "CONFIG" | "LIMIT" | "BUDGET";
    requiresSignature: boolean;
    candidates: string[];
  }[];
};

export type PreviewRouteAction = (input: {
  requestTypeId: string;
  requestId?: string;
  urgency?: "NORMAL" | "URGENT" | "VERY_URGENT" | "FLASH";
  formData: Record<string, unknown>;
  items: { quantity: number | string; unitPrice: number | string }[];
}) => Promise<readonly [RoutePreviewData, null] | readonly [null, { message: string }]>;

export function RoutePreview({ preview, hasAmount }: { preview: RoutePreviewData; hasAmount: boolean }) {
  return (
    <div className="space-y-3">
      {preview.problems.map((p) => (
        <Alert key={p} type="error" showIcon title={p} />
      ))}
      {hasAmount && <div className="text-sm text-black/60">Tổng tiền tạm tính: {formatVnd(preview.totalAmount)}</div>}
      <Steps
        orientation="vertical"
        size="small"
        current={-1}
        items={preview.steps.map((s) => ({
          status: s.applies ? "process" : "wait",
          title: (
            <span className={s.applies ? undefined : "text-black/40 line-through"}>
              {s.name}
            </span>
          ),
          content: (
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap gap-1">
                <Tag color={STEP_MODE_META[s.mode].color} className="!me-0">
                  {STEP_MODE_META[s.mode].label}
                  {s.mode === "QUORUM" ? ` ${s.quorum}/${s.candidates.length}` : ""}
                </Tag>
                {s.origin !== "CONFIG" && <Tag color="orange">Tự thêm</Tag>}
                {s.requiresSignature && <Tag color="gold">Ký duyệt</Tag>}
              </div>
              {s.applies && s.candidates.length > 0 && <div className="text-black/60">{s.candidates.join(", ")}</div>}
              {s.reason && <div className={s.applies ? "text-blue-600" : "text-black/45"}>{s.reason}</div>}
            </div>
          ),
        }))}
      />
    </div>
  );
}
