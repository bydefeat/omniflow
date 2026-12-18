"use client";

import { FilePdfOutlined } from "@ant-design/icons";
import { App, Button, Card, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Table, Tag, Typography } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyInput } from "@/modules/requests/components/money-input";
import { formatDateTime } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

import { dispatchVehicle, logTrip } from "../bookings.action";
import { DEFAULT_FUEL_PRICE } from "../bookings.constant";
import type { BookingRow, ResourceRow, TripRow, VehicleReportRow } from "../bookings.query";
import { fuelNormCheck, inspectionBlocks } from "../bookings.service";

type DispatchValues = { resourceId: string; driverName: string; driverPhone?: string; note?: string };
type LogValues = {
  odometerStart: number;
  odometerEnd: number;
  range: [Dayjs, Dayjs];
  fuelCost: string;
  tollCost: string;
  note?: string;
};

export const dispatchPdfHref = (bookingId: string) => `/api/bookings/${bookingId}/dispatch`;

export function TripLogModal({ booking, onClose }: { booking: BookingRow | TripRow | null; onClose: () => void }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<LogValues>();
  const [busy, setBusy] = useState(false);

  async function submit(values: LogValues) {
    if (!booking) return;
    setBusy(true);
    const [, error] = await logTrip({
      bookingId: booking.id,
      odometerStart: values.odometerStart,
      odometerEnd: values.odometerEnd,
      actualStart: values.range[0].toISOString(),
      actualEnd: values.range[1].toISOString(),
      fuelCost: values.fuelCost,
      tollCost: values.tollCost,
      note: values.note,
    });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã ghi nhật trình");
    onClose();
    router.refresh();
  }

  const initial =
    booking && "odometerStart" in booking && booking.odometerStart !== null
      ? {
          odometerStart: booking.odometerStart,
          odometerEnd: booking.odometerEnd ?? undefined,
          range: [dayjs(booking.actualStart), dayjs(booking.actualEnd)] as [Dayjs, Dayjs],
          fuelCost: booking.fuelCost ?? "0",
          tollCost: booking.tollCost ?? "0",
          note: booking.tripNote ?? undefined,
        }
      : booking
        ? { range: [dayjs(booking.startsAt), dayjs(booking.endsAt)] as [Dayjs, Dayjs], fuelCost: "0", tollCost: "0" }
        : undefined;

  return (
    <Modal
      title={booking ? `Nhật trình ${booking.tripCode ?? ""}` : "Nhật trình"}
      open={Boolean(booking)}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Lưu nhật trình"
      cancelText="Đóng"
      confirmLoading={busy}
      destroyOnHidden
    >
      {booking && (
        <Typography.Paragraph type="secondary">
          {booking.resourceName} ({booking.plate}) · {booking.title}
        </Typography.Paragraph>
      )}
      <Form<LogValues> form={form} layout="vertical" requiredMark={false} onFinish={submit} initialValues={initial} preserve={false}>
        <div className="grid grid-cols-2 gap-3">
          <Form.Item name="odometerStart" label="Số km khi đi" rules={[{ required: true, message: "Nhập số km" }]}>
            <InputNumber min={0} precision={0} className="w-full" />
          </Form.Item>
          <Form.Item
            name="odometerEnd"
            label="Số km khi về"
           
            dependencies={["odometerStart"]}
            rules={[
              { required: true, message: "Nhập số km" },
              ({ getFieldValue }) => ({
                validator: (_, value) =>
                  value == null || value >= (getFieldValue("odometerStart") ?? 0)
                    ? Promise.resolve()
                    : Promise.reject(new Error("Phải lớn hơn hoặc bằng số km khi đi")),
              }),
            ]}
          >
            <InputNumber min={0} precision={0} className="w-full" />
          </Form.Item>
        </div>
        <Form.Item name="range" label="Giờ đi và về thực tế" rules={[{ required: true, message: "Chọn thời gian" }]}>
          <DatePicker.RangePicker showTime={{ format: "HH:mm", minuteStep: 5 }} format="DD/MM/YYYY HH:mm" className="w-full" />
        </Form.Item>
        <div className="grid grid-cols-2 gap-3">
          <Form.Item name="fuelCost" label="Nhiên liệu (đ)" rules={[{ required: true, message: "Nhập số tiền" }]}>
            <MoneyInput max="999999999999" />
          </Form.Item>
          <Form.Item name="tollCost" label="Cầu đường, bến bãi (đ)" rules={[{ required: true, message: "Nhập số tiền" }]}>
            <MoneyInput max="999999999999" />
          </Form.Item>
        </div>
        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function DispatchModal({ trip, vehicles, onClose }: { trip: TripRow | null; vehicles: ResourceRow[]; onClose: () => void }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<DispatchValues>();
  const [busy, setBusy] = useState(false);
  const resourceId = Form.useWatch("resourceId", form);

  async function submit(values: DispatchValues) {
    if (!trip) return;
    setBusy(true);
    const [result, error] = await dispatchVehicle({ bookingId: trip.id, ...values });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(`Đã lập lệnh điều xe ${result.code}`);
    onClose();
    router.refresh();
  }

  const current = vehicles.find((v) => v.id === trip?.resourceId);
  return (
    <Modal
      title="Lệnh điều xe"
      open={Boolean(trip)}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={trip?.tripCode ? "Cập nhật lệnh" : "Lập lệnh điều xe"}
      cancelText="Đóng"
      confirmLoading={busy}
      destroyOnHidden
    >
      {trip && (
        <Typography.Paragraph type="secondary">
          {trip.title} · {formatDateTime(trip.startsAt)} → {formatDateTime(trip.endsAt)} · {trip.attendees} người · {trip.destination}
        </Typography.Paragraph>
      )}
      <Form<DispatchValues>
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={submit}
        preserve={false}
        initialValues={
          trip
            ? {
                resourceId: trip.resourceId,
                driverName: trip.driverName ?? current?.driverName ?? undefined,
                driverPhone: trip.driverPhone ?? undefined,
              }
            : undefined
        }
      >
        <Form.Item
          name="resourceId"
          label="Xe"
          extra={resourceId && resourceId !== trip?.resourceId ? "Đổi xe: hệ thống kiểm tra xe mới còn trống trong đúng khung giờ này" : undefined}
          rules={[{ required: true }]}
        >
          <Select
            options={vehicles
              .filter((v) => v.active || v.id === trip?.resourceId)
              .map((v) => {
                const expired = Boolean(trip && inspectionBlocks(v.inspectionExpires, new Date(trip.endsAt)));
                return {
                  value: v.id,
                  label: `${v.name} · ${v.plate} · ${v.capacity} chỗ${expired ? " · hết hạn đăng kiểm" : ""}`,
                  disabled: Boolean(trip && (v.capacity < trip.attendees || expired)),
                };
              })}
            onChange={(id) => {
              const driver = vehicles.find((v) => v.id === id)?.driverName;
              if (driver) form.setFieldValue("driverName", driver);
            }}
          />
        </Form.Item>
        <Form.Item name="driverName" label="Lái xe" rules={[{ required: true, min: 2, message: "Nhập tên lái xe" }]}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="driverPhone" label="Điện thoại lái xe">
          <Input maxLength={20} inputMode="tel" />
        </Form.Item>
        <Form.Item name="note" label="Ghi chú cho lái xe">
          <Input.TextArea rows={2} maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

const minutesText = (minutes: number) => `${Math.floor(minutes / 60)} giờ ${String(minutes % 60).padStart(2, "0")} phút`;

export function VehicleTrips({ month, week, trips, report, vehicles }: { month: string; week: string; trips: TripRow[]; report: VehicleReportRow[]; vehicles: ResourceRow[] }) {
  const router = useRouter();
  const [dispatching, setDispatching] = useState<TripRow | null>(null);
  const [logging, setLogging] = useState<TripRow | null>(null);
  const [fuelPrice, setFuelPrice] = useState<number>(DEFAULT_FUEL_PRICE);
  const now = new Date();

  const tripColumns = [
    { title: "Thời gian", width: 200, render: (_: unknown, r: TripRow) => `${formatDateTime(r.startsAt)} → ${formatDateTime(r.endsAt).slice(11)}` },
    { title: "Xe", width: 170, render: (_: unknown, r: TripRow) => `${r.resourceName} (${r.plate})` },
    { title: "Người dùng xe", dataIndex: "userName", width: 150 },
    { title: "Nội dung / nơi đến", render: (_: unknown, r: TripRow) => `${r.title}${r.destination ? ` · ${r.destination}` : ""}` },
    {
      title: "Lệnh / nhật trình",
      width: 200,
      render: (_: unknown, r: TripRow) =>
        !r.tripCode ? (
          <Tag color="warning">Chưa lập lệnh</Tag>
        ) : (
          <Space size={4} wrap>
            <a href={dispatchPdfHref(r.id)} target="_blank" rel="noreferrer">
              <FilePdfOutlined /> {r.tripCode}
            </a>
            {r.tripLoggedAt ? (
              <Tag color="success">{(r.odometerEnd! - r.odometerStart!).toLocaleString("vi-VN")} km</Tag>
            ) : (
              <Tag>{r.driverName}</Tag>
            )}
          </Space>
        ),
    },
    {
      key: "actions",
      width: 170,
      render: (_: unknown, r: TripRow) => (
        <Space size={0} wrap>
          {!r.tripLoggedAt && (
            <Button size="small" type="link" onClick={() => setDispatching(r)}>
              {r.tripCode ? "Sửa lệnh" : "Lập lệnh"}
            </Button>
          )}
          {r.tripCode && new Date(r.startsAt) <= now && (
            <Button size="small" type="link" onClick={() => setLogging(r)}>
              {r.tripLoggedAt ? "Sửa nhật trình" : "Ghi nhật trình"}
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const reportColumns = [
    { title: "Xe", render: (_: unknown, r: VehicleReportRow) => `${r.name} (${r.plate})` },
    { title: "Số chuyến", dataIndex: "trips", width: 100, align: "right" as const },
    { title: "Quãng đường", dataIndex: "km", width: 130, align: "right" as const, render: (v: number) => `${v.toLocaleString("vi-VN")} km` },
    { title: "Thời gian chạy", dataIndex: "minutes", width: 150, align: "right" as const, render: minutesText },
    { title: "Nhiên liệu", dataIndex: "fuelCost", width: 140, align: "right" as const, render: (v: string) => formatVnd(v) },
    {
      title: "Định mức nhiên liệu",
      width: 210,
      align: "right" as const,
      render: (_: unknown, r: VehicleReportRow) => {
        const check = fuelNormCheck({ km: r.km, fuelNorm: r.fuelNorm, fuelCost: r.fuelCost, fuelPrice });
        if (!check) return r.fuelNorm === null ? <Typography.Text type="secondary">Chưa đặt định mức</Typography.Text> : "—";
        return (
          <Space size={4} wrap className="justify-end">
            <span>
              {r.fuelNorm} l/100km · {formatVnd(BigInt(check.normCost))}
            </span>
            <Tag color={check.over ? "error" : "success"}>
              {check.over ? `Vượt ${formatVnd(BigInt(r.fuelCost) - BigInt(check.normCost))}` : "Trong định mức"}
            </Tag>
          </Space>
        );
      },
    },
    { title: "Cầu đường", dataIndex: "tollCost", width: 140, align: "right" as const, render: (v: string) => formatVnd(v) },
    {
      title: "Tổng chi phí",
      width: 150,
      align: "right" as const,
      render: (_: unknown, r: VehicleReportRow) => formatVnd(BigInt(r.fuelCost) + BigInt(r.tollCost)),
    },
  ];

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Typography.Text strong>Tháng</Typography.Text>
        <DatePicker
          picker="month"
          format="MM/YYYY"
          allowClear={false}
          value={dayjs(`${month}-01`)}
          onChange={(v) => v && router.push(`/workspace/bookings?week=${week}&month=${v.format("YYYY-MM")}&tab=trips`)}
          aria-label="Chọn tháng"
        />
        <Typography.Text strong className="ml-4">
          Giá nhiên liệu
        </Typography.Text>
        <InputNumber
          min={1}
          max={1_000_000}
          step={500}
          value={fuelPrice}
          onChange={(v) => v && setFuelPrice(v)}
          addonAfter="đ/lít"
          aria-label="Giá nhiên liệu"
        />
      </div>
      <Typography.Title level={5}>Chuyến xe đã duyệt trong tháng</Typography.Title>
      <Table rowKey="id" size="small" dataSource={trips} columns={tripColumns} pagination={false} scroll={{ x: 1000 }} />
      <Typography.Title level={5} className="!mt-6">
        Báo cáo sử dụng xe (theo nhật trình đã ghi)
      </Typography.Title>
      <Table
        rowKey="resourceId"
        size="small"
        dataSource={report}
        columns={reportColumns}
        pagination={false}
        scroll={{ x: 1100 }}
        locale={{ emptyText: "Chưa có chuyến nào ghi nhật trình trong tháng" }}
      />
      <DispatchModal trip={dispatching} vehicles={vehicles} onClose={() => setDispatching(null)} />
      <TripLogModal booking={logging} onClose={() => setLogging(null)} />
    </Card>
  );
}
