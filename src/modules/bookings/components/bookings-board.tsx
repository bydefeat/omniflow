"use client";

import { CarOutlined, LeftOutlined, PlusOutlined, RightOutlined, TeamOutlined } from "@ant-design/icons";
import {
  App,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import { cancelBooking, createBooking, saveResource } from "../bookings.action";
import { BOOKING_STATUS_META, RESOURCE_KIND_META, type ResourceKind } from "../bookings.constant";
import type { BookingRow, ResourceRow } from "../bookings.query";
import { addDays, bookingDays, weekDays } from "../bookings.service";
import type { ResourceInput } from "../bookings.validation";

type Props = {
  week: string;
  today: string;
  viewerId: string;
  manager: boolean;
  resources: ResourceRow[];
  bookings: BookingRow[];
  mine: BookingRow[];
};

type BookingValues = {
  resourceId: string;
  title: string;
  range: [Dayjs, Dayjs];
  attendees: number;
  destination?: string;
  note?: string;
};

const WEEKDAY = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const hhmm = (value: Date | string) => formatDateTime(value).slice(11);

function BookingChip({ row, day, onOpen }: { row: BookingRow; day: string; onOpen: (row: BookingRow) => void }) {
  const sameDay = formatDate(row.startsAt) === formatDate(row.endsAt);
  const time = sameDay ? `${hhmm(row.startsAt)}–${hhmm(row.endsAt)}` : `${formatDate(row.startsAt).slice(0, 5)} ${hhmm(row.startsAt)} → ${formatDate(row.endsAt).slice(0, 5)} ${hhmm(row.endsAt)}`;
  return (
    <button
      type="button"
      data-day={day}
      onClick={() => onOpen(row)}
      className={`mb-1 block w-full cursor-pointer rounded border px-1.5 py-1 text-left text-xs ${
        row.status === "PENDING" ? "border-dashed border-amber-400 bg-amber-50" : "border-blue-200 bg-blue-50"
      }`}
    >
      <div className="font-medium">{time}</div>
      <div className="truncate">{row.title}</div>
      <div className="truncate text-gray-500">{row.userName}</div>
    </button>
  );
}

export function BookingsBoard({ week, today, viewerId, manager, resources, bookings, mine }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [form] = Form.useForm<BookingValues>();
  const [resourceForm] = Form.useForm<ResourceInput>();
  const [bookingOpen, setBookingOpen] = useState(false);
  const [resourceOpen, setResourceOpen] = useState(false);
  const [detail, setDetail] = useState<BookingRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const days = weekDays(week);
  const activeResources = resources.filter((r) => r.active);
  const selectedId = Form.useWatch("resourceId", form);
  const selected = resources.find((r) => r.id === selectedId);

  function go(target: string) {
    router.push(`/workspace/bookings?week=${target}`);
  }

  function openBooking(resourceId?: string, day?: string) {
    form.resetFields();
    const start = day ? dayjs(`${day}T09:00`) : dayjs().add(1, "hour").startOf("hour");
    form.setFieldsValue({ resourceId, range: [start, start.add(1, "hour")], attendees: 1 });
    setBookingOpen(true);
  }

  async function submitBooking(values: BookingValues) {
    setBusy(true);
    const [result, error] = await createBooking({
      resourceId: values.resourceId,
      title: values.title,
      startsAt: values.range[0].toISOString(),
      endsAt: values.range[1].toISOString(),
      attendees: values.attendees,
      destination: values.destination,
      note: values.note,
    });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(result.status === "PENDING" ? "Đã gửi đề nghị sử dụng xe, chờ hành chính duyệt" : "Đã đặt phòng họp");
    setBookingOpen(false);
    router.refresh();
  }

  async function cancel() {
    if (!detail) return;
    setBusy(true);
    const [, error] = await cancelBooking({ id: detail.id, reason });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã hủy lịch");
    setDetail(null);
    setReason("");
    router.refresh();
  }

  function editResource(resource?: ResourceRow) {
    resourceForm.resetFields();
    resourceForm.setFieldsValue(
      resource
        ? {
            id: resource.id,
            kind: resource.kind,
            name: resource.name,
            capacity: resource.capacity,
            plate: resource.plate ?? undefined,
            location: resource.location ?? undefined,
            driverName: resource.driverName ?? undefined,
            active: resource.active,
          }
        : { kind: "ROOM", capacity: 10, active: true },
    );
    setResourceOpen(true);
  }

  async function submitResource(values: ResourceInput) {
    setBusy(true);
    const [, error] = await saveResource({ ...values, id: resourceForm.getFieldValue("id") });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã lưu");
    setResourceOpen(false);
    router.refresh();
  }

  const resourceLabel = (r: ResourceRow) => (
    <div>
      <div className="font-medium">
        {r.kind === "ROOM" ? <TeamOutlined /> : <CarOutlined />} {r.name}
      </div>
      <Typography.Text type="secondary" className="text-xs">
        {r.kind === "ROOM" ? `${r.capacity} chỗ${r.location ? ` · ${r.location}` : ""}` : `${r.plate} · ${r.capacity} chỗ`}
      </Typography.Text>
    </div>
  );

  const canCancel = (row: BookingRow) =>
    row.status !== "CANCELLED" && new Date(row.endsAt) > new Date() && (row.userId === viewerId || manager);

  const weekColumns = [
    { title: "Phòng / xe", key: "resource", fixed: "left" as const, width: 170, render: (_: unknown, r: ResourceRow) => resourceLabel(r) },
    ...days.map((day, i) => ({
      title: (
        <span className={day === today ? "text-blue-600" : undefined}>
          {WEEKDAY[i]} {formatDate(day).slice(0, 5)}
        </span>
      ),
      key: day,
      width: 130,
      onCell: () => ({ className: "align-top" }),
      render: (_: unknown, r: ResourceRow) => (
        <div className="min-h-16">
          {bookings
            .filter((b) => b.resourceId === r.id && bookingDays(new Date(b.startsAt), new Date(b.endsAt), [day]).length > 0)
            .map((b) => (
              <BookingChip key={b.id} row={b} day={day} onOpen={setDetail} />
            ))}
          {day >= today && (
            <Button
              size="small"
              type="text"
              icon={<PlusOutlined />}
              aria-label={`Đặt ${r.name} ngày ${formatDate(day)}`}
              onClick={() => openBooking(r.id, day)}
            />
          )}
        </div>
      ),
    })),
  ];

  const mineColumns = [
    { title: "Phòng / xe", dataIndex: "resourceName", render: (name: string, row: BookingRow) => `${name}${row.plate ? ` (${row.plate})` : ""}` },
    { title: "Thời gian", width: 260, render: (_: unknown, row: BookingRow) => `${formatDateTime(row.startsAt)} → ${formatDateTime(row.endsAt)}` },
    { title: "Nội dung", dataIndex: "title" },
    {
      title: "Trạng thái",
      width: 170,
      render: (_: unknown, row: BookingRow) => (
        <Space size={4} wrap>
          <Tag color={BOOKING_STATUS_META[row.status].color}>{BOOKING_STATUS_META[row.status].label}</Tag>
          {row.requestId && row.requestCode && <Link href={`/workspace/requests/${row.requestId}`}>{row.requestCode}</Link>}
        </Space>
      ),
    },
    {
      key: "actions",
      width: 90,
      render: (_: unknown, row: BookingRow) =>
        canCancel(row) && (
          <Button size="small" type="link" danger onClick={() => setDetail(row)}>
            Hủy
          </Button>
        ),
    },
  ];

  const resourceColumns = [
    { title: "Tên", render: (_: unknown, r: ResourceRow) => resourceLabel(r) },
    { title: "Loại", dataIndex: "kind", width: 120, render: (k: ResourceKind) => RESOURCE_KIND_META[k].label },
    { title: "Lái xe", dataIndex: "driverName", width: 160, render: (v: string | null) => v ?? "—" },
    { title: "Trạng thái", dataIndex: "active", width: 130, render: (v: boolean) => <Tag color={v ? "success" : "default"}>{v ? "Đang dùng" : "Ngừng dùng"}</Tag> },
    { key: "edit", width: 80, render: (_: unknown, r: ResourceRow) => <Button size="small" type="link" onClick={() => editResource(r)}>Sửa</Button> },
  ];

  const kindOfForm = Form.useWatch("kind", resourceForm);

  return (
    <>
      <PageHeader
        title="Phòng họp & xe"
        subtitle="Phòng họp được xác nhận ngay; xe công cần Hành chính duyệt qua đơn Đề nghị sử dụng xe"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openBooking()}>
            Đặt lịch
          </Button>
        }
      />
      <Tabs
        items={[
          {
            key: "week",
            label: "Lịch tuần",
            children: (
              <Card>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <Button icon={<LeftOutlined />} onClick={() => go(addDays(week, -7))} aria-label="Tuần trước" />
                  <Button onClick={() => go(today)}>Tuần này</Button>
                  <Button icon={<RightOutlined />} onClick={() => go(addDays(week, 7))} aria-label="Tuần sau" />
                  <Typography.Text strong>
                    Tuần {formatDate(days[0]).slice(0, 5)} – {formatDate(days[6])}
                  </Typography.Text>
                  <Space size={4} className="ml-auto">
                    <Tag color="blue">Đã xác nhận</Tag>
                    <Tag color="orange">Chờ duyệt</Tag>
                  </Space>
                </div>
                <Table
                  rowKey="id"
                  size="small"
                  bordered
                  dataSource={activeResources}
                  columns={weekColumns}
                  pagination={false}
                  scroll={{ x: 1080 }}
                />
              </Card>
            ),
          },
          {
            key: "mine",
            label: `Lịch của tôi (${mine.filter((m) => m.status !== "CANCELLED").length})`,
            children: (
              <Card>
                <Table rowKey="id" size="small" dataSource={mine} columns={mineColumns} pagination={false} scroll={{ x: 800 }} />
              </Card>
            ),
          },
          ...(manager
            ? [
                {
                  key: "resources",
                  label: "Danh mục phòng & xe",
                  children: (
                    <Card extra={<Button onClick={() => editResource()}>Thêm phòng/xe</Button>}>
                      <Table rowKey="id" size="small" dataSource={resources} columns={resourceColumns} pagination={false} />
                    </Card>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Modal
        title="Đặt phòng họp / xe"
        open={bookingOpen}
        onCancel={() => setBookingOpen(false)}
        onOk={() => form.submit()}
        okText={selected?.kind === "VEHICLE" ? "Gửi đề nghị" : "Đặt phòng"}
        cancelText="Đóng"
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form<BookingValues> form={form} layout="vertical" requiredMark={false} onFinish={submitBooking}>
          <Form.Item name="resourceId" label="Phòng họp hoặc xe" rules={[{ required: true, message: "Vui lòng chọn" }]}>
            <Select
              options={(["ROOM", "VEHICLE"] as const).map((kind) => ({
                label: RESOURCE_KIND_META[kind].label,
                options: activeResources
                  .filter((r) => r.kind === kind)
                  .map((r) => ({ value: r.id, label: `${r.name} · ${kind === "ROOM" ? `${r.capacity} chỗ` : `${r.plate}, ${r.capacity} chỗ`}` })),
              }))}
            />
          </Form.Item>
          <Form.Item name="title" label="Nội dung" rules={[{ required: true, min: 3, message: "Nhập nội dung tối thiểu 3 ký tự" }]}>
            <Input maxLength={200} placeholder={selected?.kind === "VEHICLE" ? "Đi gặp khách hàng tại..." : "Họp giao ban, phỏng vấn..."} />
          </Form.Item>
          <Form.Item name="range" label="Thời gian" rules={[{ required: true, message: "Vui lòng chọn thời gian" }]}>
            <DatePicker.RangePicker
              showTime={{ format: "HH:mm", minuteStep: 15 }}
              format="DD/MM/YYYY HH:mm"
              className="w-full"
              disabledDate={(d) => d.isBefore(dayjs().startOf("day"))}
            />
          </Form.Item>
          <Form.Item
            name="attendees"
            label={selected ? RESOURCE_KIND_META[selected.kind].attendeesLabel : "Số người"}
            rules={[{ required: true, message: "Nhập số người" }]}
            extra={selected ? `Tối đa ${selected.capacity} người` : undefined}
          >
            <InputNumber min={1} max={selected?.capacity ?? 500} className="w-full" />
          </Form.Item>
          {selected?.kind === "VEHICLE" && (
            <Form.Item name="destination" label="Nơi đến" rules={[{ required: true, whitespace: true, message: "Nhập nơi đến" }]}>
              <Input maxLength={300} />
            </Form.Item>
          )}
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Chi tiết lịch đặt"
        open={Boolean(detail)}
        onCancel={() => {
          setDetail(null);
          setReason("");
        }}
        footer={
          detail && canCancel(detail) ? (
            <Button danger loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>
              Hủy lịch này
            </Button>
          ) : null
        }
      >
        {detail && (
          <>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Phòng / xe">
                {detail.resourceName}
                {detail.plate ? ` (${detail.plate})` : ""}
              </Descriptions.Item>
              <Descriptions.Item label="Nội dung">{detail.title}</Descriptions.Item>
              <Descriptions.Item label="Thời gian">
                {formatDateTime(detail.startsAt)} → {formatDateTime(detail.endsAt)}
              </Descriptions.Item>
              <Descriptions.Item label="Người đặt">{detail.userName}</Descriptions.Item>
              <Descriptions.Item label="Số người">{detail.attendees}</Descriptions.Item>
              {detail.destination && <Descriptions.Item label="Nơi đến">{detail.destination}</Descriptions.Item>}
              {detail.note && <Descriptions.Item label="Ghi chú">{detail.note}</Descriptions.Item>}
              <Descriptions.Item label="Trạng thái">
                <Tag color={BOOKING_STATUS_META[detail.status].color}>{BOOKING_STATUS_META[detail.status].label}</Tag>
                {detail.requestId && detail.requestCode && (
                  <Link href={`/workspace/requests/${detail.requestId}`}>Đơn {detail.requestCode}</Link>
                )}
              </Descriptions.Item>
            </Descriptions>
            {canCancel(detail) && (
              <Input
                className="mt-4"
                placeholder="Lý do hủy (bắt buộc)"
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </>
        )}
      </Modal>

      <Modal
        title="Phòng họp / xe"
        open={resourceOpen}
        onCancel={() => setResourceOpen(false)}
        onOk={() => resourceForm.submit()}
        okText="Lưu"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Form<ResourceInput> form={resourceForm} layout="vertical" requiredMark={false} onFinish={submitResource}>
          <Form.Item name="kind" label="Loại" rules={[{ required: true }]}>
            <Select options={(["ROOM", "VEHICLE"] as const).map((k) => ({ value: k, label: RESOURCE_KIND_META[k].label }))} />
          </Form.Item>
          <Form.Item name="name" label="Tên" rules={[{ required: true, min: 2, message: "Nhập tên" }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="capacity"
            label={kindOfForm === "VEHICLE" ? RESOURCE_KIND_META.VEHICLE.capacityLabel : RESOURCE_KIND_META.ROOM.capacityLabel}
            rules={[{ required: true }]}
          >
            <InputNumber min={1} max={500} className="w-full" />
          </Form.Item>
          {kindOfForm === "VEHICLE" ? (
            <>
              <Form.Item name="plate" label="Biển số" rules={[{ required: true, message: "Nhập biển số" }]}>
                <Input maxLength={20} />
              </Form.Item>
              <Form.Item name="driverName" label="Lái xe">
                <Input maxLength={100} />
              </Form.Item>
            </>
          ) : (
            <Form.Item name="location" label="Vị trí">
              <Input maxLength={200} />
            </Form.Item>
          )}
          <Form.Item name="active" label="Đang sử dụng" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
