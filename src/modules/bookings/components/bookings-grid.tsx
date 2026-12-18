"use client";

import { Segmented, Select, Typography } from "antd";
import { useState } from "react";

import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import { GRID_HOURS, RESOURCE_KIND_META, type ResourceKind, WEEKDAY_LABELS } from "../bookings.constant";
import type { BookingRow, ResourceRow } from "../bookings.query";
import { gridBlock } from "../bookings.service";

type Props = {
  days: string[];
  today: string;
  resources: ResourceRow[];
  bookings: BookingRow[];
  onOpen: (row: BookingRow) => void;
  onCreate: (resourceId: string, day: string, hour: number) => void;
};

type Column = { key: string; label: string; sub: string; resourceId: string; day: string };

const HOUR_PX = 44;
const HOURS = Array.from({ length: GRID_HOURS.to - GRID_HOURS.from }, (_, i) => GRID_HOURS.from + i);
const hhmm = (value: Date | string) => formatDateTime(value).slice(11);

export function BookingsGrid({ days, today, resources, bookings, onOpen, onCreate }: Props) {
  const [mode, setMode] = useState<"DAY" | "WEEK">("DAY");
  const [kind, setKind] = useState<ResourceKind>("ROOM");
  const [pickedDay, setDay] = useState(days.includes(today) ? today : days[0]);
  const [pickedResource, setResource] = useState<string>();
  const ofKind = resources.filter((r) => r.kind === kind);
  const day = days.includes(pickedDay) ? pickedDay : days[0];
  const resourceId = ofKind.some((r) => r.id === pickedResource) ? pickedResource! : ofKind[0]?.id;

  const columns: Column[] =
    mode === "DAY"
      ? ofKind.map((r) => ({ key: r.id, label: r.name, sub: r.kind === "ROOM" ? `${r.capacity} chỗ` : (r.plate ?? ""), resourceId: r.id, day }))
      : resourceId
        ? days.map((d, i) => ({ key: d, label: WEEKDAY_LABELS[i], sub: formatDate(d).slice(0, 5), resourceId, day: d }))
        : [];

  const height = HOURS.length * HOUR_PX;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          value={mode}
          onChange={(v) => setMode(v as "DAY" | "WEEK")}
          options={[
            { value: "DAY", label: "Ngày" },
            { value: "WEEK", label: "Tuần" },
          ]}
        />
        <Segmented
          value={kind}
          onChange={(v) => setKind(v as ResourceKind)}
          options={(["ROOM", "VEHICLE"] as const).map((k) => ({ value: k, label: RESOURCE_KIND_META[k].label }))}
        />
        {mode === "DAY" ? (
          <Select
            aria-label="Chọn ngày"
            className="min-w-36"
            value={day}
            onChange={setDay}
            options={days.map((d, i) => ({ value: d, label: `${WEEKDAY_LABELS[i]} ${formatDate(d)}` }))}
          />
        ) : (
          <Select
            aria-label="Chọn phòng hoặc xe"
            className="min-w-48"
            value={resourceId}
            onChange={setResource}
            options={ofKind.map((r) => ({ value: r.id, label: r.name }))}
          />
        )}
      </div>
      {columns.length === 0 ? (
        <Typography.Text type="secondary">Chưa có {RESOURCE_KIND_META[kind].label.toLowerCase()} nào đang sử dụng</Typography.Text>
      ) : (
        <div className="overflow-x-auto rounded border border-gray-200" data-testid="time-grid">
          <div className="flex min-w-max">
            <div className="sticky left-0 z-20 w-12 shrink-0 border-r border-gray-200 bg-white">
              <div className="h-12 border-b border-gray-200" />
              <div className="relative" style={{ height }}>
                {HOURS.map((h, i) => (
                  <div key={h} className="absolute right-1 -translate-y-1/2 text-[11px] text-gray-500" style={{ top: i * HOUR_PX }}>
                    {i === 0 ? "" : `${String(h).padStart(2, "0")}:00`}
                  </div>
                ))}
              </div>
            </div>
            {columns.map((col) => {
              const open = col.day >= today;
              const items = bookings
                .filter((b) => b.resourceId === col.resourceId)
                .map((b) => ({ row: b, block: gridBlock(new Date(b.startsAt), new Date(b.endsAt), col.day, GRID_HOURS.from, GRID_HOURS.to) }))
                .filter((x) => x.block);
              return (
                <div key={col.key} className="w-32 shrink-0 border-r border-gray-200 last:border-r-0 sm:w-auto sm:min-w-32 sm:flex-1">
                  <div
                    className={`sticky top-0 z-10 flex h-12 flex-col justify-center border-b border-gray-200 bg-white px-2 text-xs ${
                      col.day === today && mode === "WEEK" ? "text-blue-600" : ""
                    }`}
                  >
                    <div className="truncate font-medium">{col.label}</div>
                    <div className="truncate text-gray-500">{col.sub}</div>
                  </div>
                  <div
                    className={`relative ${open ? "cursor-pointer" : "bg-gray-50"}`}
                    style={{
                      height,
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, #f0f0f0 ${HOUR_PX - 1}px, #f0f0f0 ${HOUR_PX}px)`,
                    }}
                    onClick={(e) => {
                      if (!open || e.target !== e.currentTarget) return;
                      const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                      onCreate(col.resourceId, col.day, GRID_HOURS.from + Math.floor(y / HOUR_PX));
                    }}
                  >
                    {items.map(({ row, block }) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => onOpen(row)}
                        className={`absolute inset-x-0.5 overflow-hidden rounded border px-1 py-0.5 text-left text-[11px] leading-tight ${
                          row.status === "PENDING" ? "border-dashed border-amber-400 bg-amber-50" : "border-blue-200 bg-blue-50"
                        }`}
                        style={{ top: `${block!.top}%`, height: `${block!.height}%`, minHeight: 18 }}
                      >
                        <div className="font-medium">
                          {hhmm(row.startsAt)}–{hhmm(row.endsAt)}
                        </div>
                        <div className="truncate">{row.title}</div>
                        <div className="truncate text-gray-500">{row.userName}</div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
