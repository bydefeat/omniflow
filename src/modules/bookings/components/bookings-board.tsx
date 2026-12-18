"use client";

import { CarOutlined, FilePdfOutlined, LeftOutlined, PlusOutlined, RightOutlined, TeamOutlined } from "@ant-design/icons";
import {
  App,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  TimePicker,
  Typography,
} from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeader } from "@/shared/components/ui/page-header";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";

import { cancelBooking, createBooking, createBookingSeries, editBookingSeries, rescheduleVehicleBooking, saveResource } from "../bookings.action";
import {
  BOOKING_LIMITS,
  BOOKING_STATUS_META,
  REPEAT_FREQUENCIES,
  RESOURCE_KIND_META,
  type ResourceKind,
  WEEKDAY_LABELS,
} from "../bookings.constant";
import type { BookingRow, ResourceRow, TripRow, VehicleReportRow } from "../bookings.query";
import { addDays, bookingDays, vehicleAlerts, weekDays, weekdayIndex } from "../bookings.service";
import type { ResourceInput } from "../bookings.validation";
import { BookingsGrid } from "./bookings-grid";
import { dispatchPdfHref, TripLogModal, VehicleTrips } from "./vehicle-trips";

type Props = {
  week: string;
  today: string;
  viewerId: string;
  manager: boolean;
  resources: ResourceRow[];
  bookings: BookingRow[];
  mine: BookingRow[];
  tab?: string;
  month: string;
  trips: TripRow[];
  report: VehicleReportRow[];
};

type BookingValues = {
  resourceId: string;
  title: string;
  range: [Dayjs, Dayjs];
  attendees: number;
  destination?: string;
  note?: string;
  repeat?: boolean;
  frequency?: keyof typeof REPEAT_FREQUENCIES;
  weekdays?: number[];
  until?: Dayjs;
};

type RescheduleValues = { range: [Dayjs, Dayjs]; attendees: number; destination: string };

type SeriesEditValues = { resourceId: string; title: string; time: [Dayjs, Dayjs] };

type ResourceValues = Omit<ResourceInput, "maintenanceDue" | "inspectionExpires"> & {
  maintenanceDue?: Dayjs | null;
  inspectionExpires?: Dayjs | null;
};

const WEEKDAY = WEEKDAY_LABELS;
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

export function BookingsBoard({ week, today, viewerId, manager, resources, bookings, mine, tab, month, trips, report }: Props) {
  const router = useRouter();
  const { message, modal } = App.useApp();
  const [rescheduleForm] = Form.useForm<RescheduleValues>();
  const [rescheduling, setRescheduling] = useState<BookingRow | null>(null);
  const [logging, setLogging] = useState<BookingRow | null>(null);
  const [scope, setScope] = useState<"ONE" | "FOLLOWING">("ONE");
  const [form] = Form.useForm<BookingValues>();
  const [resourceForm] = Form.useForm<ResourceValues>();
  const [seriesForm] = Form.useForm<SeriesEditValues>();
  const [editingSeries, setEditingSeries] = useState<BookingRow | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [resourceOpen, setResourceOpen] = useState(false);
  const [detail, setDetail] = useState<BookingRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const days = weekDays(week);
  const activeResources = resources.filter((r) => r.active);
  const selectedId = Form.useWatch("resourceId", form);
  const selected = resources.find((r) => r.id === selectedId);
  const repeat = Form.useWatch("repeat", form);
  const frequency = Form.useWatch("frequency", form);

  function go(target: string) {
    router.push(`/workspace/bookings?week=${target}`);
  }

  function openBooking(resourceId?: string, day?: string, hour = 9) {
    form.resetFields();
    const start = day ? dayjs(`${day}T${String(hour).padStart(2, "0")}:00`) : dayjs().add(1, "hour").startOf("hour");
    form.setFieldsValue({
      resourceId,
      range: [start, start.add(1, "hour")],
      attendees: 1,
      frequency: "WEEKLY",
      weekdays: [weekdayIndex(start.format("YYYY-MM-DD"))],
      until: start.add(4, "week"),
    });
    setBookingOpen(true);
  }

  function booked(text: string) {
    message.success(text);
    setBookingOpen(false);
    router.refresh();
  }

  async function submitSeries(values: BookingValues, skipConflicts: boolean): Promise<void> {
    setBusy(true);
    const [result, error] = await createBookingSeries({
      resourceId: values.resourceId,
      title: values.title,
      startsAt: values.range[0].toISOString(),
      endsAt: values.range[1].toISOString(),
      attendees: values.attendees,
      note: values.note,
      frequency: values.frequency ?? "WEEKLY",
      weekdays: values.weekdays ?? [],
      until: values.until!.format("YYYY-MM-DD"),
      skipConflicts,
    });
    setBusy(false);
    if (error) {
      message.error(error.message);
      return;
    }
    if (result.status === "CREATED") {
      booked(`Đã đặt ${result.created}/${result.total} buổi${result.conflicts.length ? `, bỏ qua ${result.conflicts.length} buổi trùng lịch` : ""}`);
      return;
    }
    const free = result.total - result.conflicts.length;
    modal.confirm({
      title: `${result.conflicts.length}/${result.total} buổi trùng lịch đã có`,
      width: 560,
      content: (
        <ul className="mt-2 max-h-64 list-disc overflow-y-auto pl-5" data-testid="series-conflicts">
          {result.conflicts.map((c) => (
            <li key={c.startsAt}>
              {formatDateTime(c.startsAt)}–{hhmm(c.endsAt)}: {c.title} ({c.userName})
            </li>
          ))}
        </ul>
      ),
      okText: free > 0 ? `Bỏ qua buổi trùng, đặt ${free} buổi còn lại` : "Đóng",
      okButtonProps: { disabled: free === 0 },
      cancelText: "Không đặt, để tôi chọn lại",
      onOk: () => submitSeries(values, true),
    });
  }

  async function submitBooking(values: BookingValues) {
    if (values.repeat && selected?.kind === "ROOM") return submitSeries(values, false);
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
    booked(result.status === "PENDING" ? "Đã gửi đề nghị sử dụng xe, chờ hành chính duyệt" : "Đã đặt phòng họp");
  }

  async function cancel() {
    if (!detail) return;
    setBusy(true);
    const [result, error] = await cancelBooking({ id: detail.id, reason, scope: detail.seriesId ? scope : "ONE" });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success(result.cancelled > 1 ? `Đã hủy ${result.cancelled} buổi` : "Đã hủy lịch");
    closeDetail();
    router.refresh();
  }

  function closeDetail() {
    setDetail(null);
    setReason("");
    setScope("ONE");
  }

  function openSeriesEdit(row: BookingRow) {
    seriesForm.setFieldsValue({ resourceId: row.resourceId, title: row.title, time: [dayjs(row.startsAt), dayjs(row.endsAt)] });
    setEditingSeries(row);
    closeDetail();
  }

  async function submitSeriesEdit(values: SeriesEditValues) {
    if (!editingSeries) return;
    setBusy(true);
    const [result, error] = await editBookingSeries({
      id: editingSeries.id,
      resourceId: values.resourceId,
      title: values.title,
      startTime: values.time[0].format("HH:mm"),
      endTime: values.time[1].format("HH:mm"),
    });
    setBusy(false);
    if (error) return message.error(error.message);
    if (result.status === "CONFLICTS") {
      modal.warning({
        title: `${result.conflicts.length}/${result.total} buổi trùng lịch đã có, chưa sửa buổi nào`,
        width: 560,
        content: (
          <ul className="mt-2 max-h-64 list-disc overflow-y-auto pl-5" data-testid="series-edit-conflicts">
            {result.conflicts.map((c) => (
              <li key={c.startsAt}>
                {formatDateTime(c.startsAt)}–{hhmm(c.endsAt)}: {c.title} ({c.userName})
              </li>
            ))}
          </ul>
        ),
        okText: "Để tôi chọn lại",
      });
      return;
    }
    message.success(`Đã sửa ${result.updated} buổi`);
    setEditingSeries(null);
    router.refresh();
  }

  function openReschedule(row: BookingRow) {
    rescheduleForm.setFieldsValue({
      range: [dayjs(row.startsAt), dayjs(row.endsAt)],
      attendees: row.attendees,
      destination: row.destination ?? "",
    });
    setRescheduling(row);
  }

  async function submitReschedule(values: RescheduleValues) {
    if (!rescheduling) return;
    setBusy(true);
    const [, error] = await rescheduleVehicleBooking({
      id: rescheduling.id,
      startsAt: values.range[0].toISOString(),
      endsAt: values.range[1].toISOString(),
      attendees: values.attendees,
      destination: values.destination,
    });
    setBusy(false);
    if (error) return message.error(error.message);
    message.success("Đã đổi lịch xe và cập nhật đơn. Mở đơn để gửi lại");
    setRescheduling(null);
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
            fuelNorm: resource.fuelNorm,
            maintenanceDue: resource.maintenanceDue ? dayjs(resource.maintenanceDue) : null,
            inspectionExpires: resource.inspectionExpires ? dayjs(resource.inspectionExpires) : null,
            active: resource.active,
          }
        : { kind: "ROOM", capacity: 10, active: true },
    );
    setResourceOpen(true);
  }

  async function submitResource(values: ResourceValues) {
    setBusy(true);
    const [, error] = await saveResource({
      ...values,
      id: resourceForm.getFieldValue("id"),
      maintenanceDue: values.maintenanceDue?.format("YYYY-MM-DD") ?? null,
      inspectionExpires: values.inspectionExpires?.format("YYYY-MM-DD") ?? null,
    });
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
      {r.kind === "VEHICLE" &&
        vehicleAlerts(r, today).map((a) => (
          <Tag key={a.text} color={a.level} className="!mt-1 !whitespace-normal" data-testid="vehicle-alert">
            {a.text}
          </Tag>
        ))}
    </div>
  );

  const canEditSeries = (row: BookingRow) =>
    Boolean(row.seriesId) && row.status !== "CANCELLED" && new Date(row.startsAt) > new Date() && (row.userId === viewerId || manager);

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
      width: 200,
      render: (_: unknown, row: BookingRow) => (
        <Space size={0} wrap>
          {row.status === "PENDING" && row.requestStatus === "RETURNED" && (
            <Button size="small" type="link" onClick={() => openReschedule(row)}>
              Sửa lịch xe
            </Button>
          )}
          {row.tripCode && row.status === "CONFIRMED" && (
            <a href={dispatchPdfHref(row.id)} target="_blank" rel="noreferrer" className="px-2 text-xs">
              <FilePdfOutlined /> {row.tripCode}
            </a>
          )}
          {row.tripCode && row.status === "CONFIRMED" && new Date(row.startsAt) <= new Date() && (
            <Button size="small" type="link" onClick={() => setLogging(row)}>
              {row.tripLoggedAt ? "Sửa nhật trình" : "Ghi nhật trình"}
            </Button>
          )}
          {canCancel(row) && (
            <Button size="small" type="link" danger onClick={() => setDetail(row)}>
              Hủy
            </Button>
          )}
        </Space>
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
        defaultActiveKey={tab}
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
            key: "grid",
            label: "Lưới giờ",
            children: (
              <Card>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <Button icon={<LeftOutlined />} onClick={() => go(addDays(week, -7))} aria-label="Tuần trước" />
                  <Button onClick={() => go(today)}>Tuần này</Button>
                  <Button icon={<RightOutlined />} onClick={() => go(addDays(week, 7))} aria-label="Tuần sau" />
                  <Typography.Text strong>
                    Tuần {formatDate(days[0]).slice(0, 5)} – {formatDate(days[6])}
                  </Typography.Text>
                </div>
                <BookingsGrid
                  key={week}
                  days={days}
                  today={today}
                  resources={activeResources}
                  bookings={bookings}
                  onOpen={setDetail}
                  onCreate={(resourceId, day, hour) => openBooking(resourceId, day, hour)}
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
                  key: "trips",
                  label: "Điều xe & nhật trình",
                  children: <VehicleTrips month={month} week={week} trips={trips} report={report} vehicles={resources.filter((r) => r.kind === "VEHICLE")} />,
                },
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
          {selected?.kind === "ROOM" && (
            <Form.Item name="repeat" valuePropName="checked" className="!mb-2">
              <Checkbox>Lặp lại (họp định kỳ)</Checkbox>
            </Form.Item>
          )}
          {selected?.kind === "ROOM" && repeat && (
            <div className="mb-4 rounded border border-gray-200 p-3">
              <Form.Item name="frequency" label="Tần suất" className="!mb-2">
                <Radio.Group
                  optionType="button"
                  options={Object.entries(REPEAT_FREQUENCIES).map(([value, label]) => ({ value, label }))}
                />
              </Form.Item>
              {frequency === "WEEKLY" && (
                <Form.Item name="weekdays" label="Vào các thứ" className="!mb-2" rules={[{ required: true, type: "array", min: 1, message: "Chọn ít nhất một thứ" }]}>
                  <Checkbox.Group options={WEEKDAY.map((label, value) => ({ label, value }))} />
                </Form.Item>
              )}
              <Form.Item
                name="until"
                label="Đến hết ngày"
                className="!mb-0"
                extra={`Tối đa ${BOOKING_LIMITS.series.maxOccurrences} buổi, trong vòng 6 tháng. Buổi nào trùng lịch, hệ thống sẽ hỏi trước khi đặt.`}
                rules={[{ required: true, message: "Chọn ngày kết thúc" }]}
              >
                <DatePicker format="DD/MM/YYYY" className="w-full" disabledDate={(d) => d.isBefore(dayjs().startOf("day"))} />
              </Form.Item>
            </div>
          )}
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Chi tiết lịch đặt"
        open={Boolean(detail)}
        onCancel={closeDetail}
        footer={
          detail && (canCancel(detail) || canEditSeries(detail)) ? (
            <Space>
              {canEditSeries(detail) && <Button onClick={() => openSeriesEdit(detail)}>Sửa các buổi sau</Button>}
              {canCancel(detail) && (
                <Button danger loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>
                  Hủy lịch này
                </Button>
              )}
            </Space>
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
              {detail.seriesId && <Descriptions.Item label="Lặp lại">Buổi thuộc lịch họp định kỳ</Descriptions.Item>}
              {detail.tripCode && (
                <Descriptions.Item label="Lệnh điều xe">
                  <a href={dispatchPdfHref(detail.id)} target="_blank" rel="noreferrer">
                    {detail.tripCode}
                  </a>{" "}
                  · Lái xe {detail.driverName}
                  {detail.driverPhone ? ` (${detail.driverPhone})` : ""}
                </Descriptions.Item>
              )}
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
            {canCancel(detail) && detail.seriesId && (
              <Radio.Group
                className="mt-4"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                options={[
                  { value: "ONE", label: "Chỉ hủy buổi này" },
                  { value: "FOLLOWING", label: "Hủy buổi này và các buổi sau" },
                ]}
              />
            )}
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
        <Form<ResourceValues> form={resourceForm} layout="vertical" requiredMark={false} onFinish={submitResource}>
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
              <Form.Item name="fuelNorm" label="Định mức nhiên liệu" extra="Dùng để so chi phí nhiên liệu thực tế trong báo cáo tháng">
                <InputNumber min={0.1} max={99.9} step={0.5} precision={1} addonAfter="lít/100km" className="w-full" />
              </Form.Item>
              <div className="grid grid-cols-2 gap-3">
                <Form.Item name="inspectionExpires" label="Hạn đăng kiểm" extra="Hết hạn thì không lập lệnh điều xe được">
                  <DatePicker format="DD/MM/YYYY" className="w-full" />
                </Form.Item>
                <Form.Item name="maintenanceDue" label="Hạn bảo dưỡng">
                  <DatePicker format="DD/MM/YYYY" className="w-full" />
                </Form.Item>
              </div>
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

      <Modal
        title="Sửa lịch xe"
        open={Boolean(rescheduling)}
        onCancel={() => setRescheduling(null)}
        onOk={() => rescheduleForm.submit()}
        okText="Lưu lịch mới"
        cancelText="Đóng"
        confirmLoading={busy}
      >
        <Typography.Paragraph type="secondary">
          Đề nghị đang bị trả lại để sửa. Đổi giờ ở đây thì khung giờ đang giữ chuyển sang giờ mới (nếu xe còn trống) và đơn được cập nhật theo; sau đó mở đơn
          để gửi lại.
        </Typography.Paragraph>
        <Form<RescheduleValues> form={rescheduleForm} layout="vertical" requiredMark={false} onFinish={submitReschedule}>
          <Form.Item name="range" label="Thời gian" rules={[{ required: true, message: "Vui lòng chọn thời gian" }]}>
            <DatePicker.RangePicker
              showTime={{ format: "HH:mm", minuteStep: 15 }}
              format="DD/MM/YYYY HH:mm"
              className="w-full"
              disabledDate={(d) => d.isBefore(dayjs().startOf("day"))}
            />
          </Form.Item>
          <Form.Item name="attendees" label="Số người đi" rules={[{ required: true, message: "Nhập số người" }]}>
            <InputNumber min={1} max={500} className="w-full" />
          </Form.Item>
          <Form.Item name="destination" label="Nơi đến" rules={[{ required: true, whitespace: true, message: "Nhập nơi đến" }]}>
            <Input maxLength={300} />
          </Form.Item>
        </Form>
        {rescheduling?.requestId && <Link href={`/workspace/requests/${rescheduling.requestId}`}>Mở đơn {rescheduling.requestCode}</Link>}
      </Modal>

      <Modal
        title="Sửa buổi này và các buổi sau"
        open={Boolean(editingSeries)}
        onCancel={() => setEditingSeries(null)}
        onOk={() => seriesForm.submit()}
        okText="Lưu các buổi"
        cancelText="Đóng"
        confirmLoading={busy}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          Áp dụng cho buổi {editingSeries ? formatDate(editingSeries.startsAt) : ""} và mọi buổi sau chưa hủy của lịch định kỳ. Nếu một buổi bất kỳ trùng lịch đã có
          thì không buổi nào bị sửa.
        </Typography.Paragraph>
        <Form<SeriesEditValues> form={seriesForm} layout="vertical" requiredMark={false} onFinish={submitSeriesEdit}>
          <Form.Item name="resourceId" label="Phòng họp" rules={[{ required: true, message: "Vui lòng chọn phòng" }]}>
            <Select options={activeResources.filter((r) => r.kind === "ROOM").map((r) => ({ value: r.id, label: `${r.name} · ${r.capacity} chỗ` }))} />
          </Form.Item>
          <Form.Item name="title" label="Nội dung" rules={[{ required: true, min: 3, message: "Nhập nội dung tối thiểu 3 ký tự" }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="time" label="Giờ họp" rules={[{ required: true, message: "Chọn giờ bắt đầu và kết thúc" }]}>
            <TimePicker.RangePicker format="HH:mm" minuteStep={15} className="w-full" />
          </Form.Item>
        </Form>
      </Modal>

      <TripLogModal booking={logging} onClose={() => setLogging(null)} />
    </>
  );
}
