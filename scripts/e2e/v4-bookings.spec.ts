import { type APIRequestContext, expect, request, test } from "@playwright/test";

import { apiAs, BASE_URL, callAction, pageAs, signIn, sql, USERS, waitingApprovalId } from "./helpers";

const OFFICE = { email: "hanhchinh@omniflow.local", password: USERS.employee.password };

let office: APIRequestContext;

async function resourceId(name: string) {
  const [row] = await sql`select id from booking_resources where name = ${name}`;
  return row.id as string;
}

function vnDay(daysAhead: number) {
  return new Date(Date.now() + 7 * 3_600_000 + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

function at(day: string, hour: number, hours: number) {
  const start = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+07:00`);
  return { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + hours * 3_600_000).toISOString() };
}

const weekdayOf = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

test.beforeAll(async () => {
  office = await request.newContext({ baseURL: BASE_URL });
  expect((await signIn(office, OFFICE.email, OFFICE.password)).ok()).toBeTruthy();
});

test.afterAll(async () => {
  await office.dispose();
});

test("B1: đặt phòng lặp hằng tuần, báo buổi trùng, bỏ qua buổi trùng, hủy các buổi sau", async () => {
  const employee = await apiAs("employee");
  const itLead = await apiAs("itLead");
  const room = await resourceId("Phòng họp Trường Sa");
  await sql`update bookings set status = 'CANCELLED', cancelled_at = now(), cancel_reason = 'Dọn E2E'
            where resource_id = ${room} and status <> 'CANCELLED' and title like 'E2E lặp%'`;
  const first = vnDay(60 + (Date.now() % 30));
  const series = {
    resourceId: room,
    title: "E2E lặp họp nhóm",
    attendees: 6,
    ...at(first, 15, 1),
    frequency: "WEEKLY",
    weekdays: [weekdayOf(first)],
    until: vnDay(60 + (Date.now() % 30) + 21),
  };
  const blocker = new Date(new Date(series.startsAt).getTime() + 7 * 86_400_000);
  const [blocked, blockError] = await callAction<{ id: string }>(itLead, "createBooking", {
    resourceId: room,
    title: "E2E lặp chặn tuần 2",
    attendees: 2,
    startsAt: new Date(blocker.getTime() + 30 * 60_000).toISOString(),
    endsAt: new Date(blocker.getTime() + 90 * 60_000).toISOString(),
  });
  expect(blockError).toBeNull();

  type SeriesResult = { status: string; total: number; created: number; seriesId: string | null; conflicts: { startsAt: string; userName: string }[] };
  const [asked, askError] = await callAction<SeriesResult>(employee, "createBookingSeries", series);
  expect(askError).toBeNull();
  expect(asked).toMatchObject({ status: "CONFLICTS", total: 4, created: 0 });
  expect(asked!.conflicts).toHaveLength(1);
  expect(asked!.conflicts[0]).toMatchObject({ startsAt: blocker.toISOString(), userName: USERS.itLead.name });
  const [none] = await sql`select count(*)::int as n from bookings where title = ${series.title} and status <> 'CANCELLED'`;
  expect(none.n).toBe(0);

  const [made, madeError] = await callAction<SeriesResult>(employee, "createBookingSeries", { ...series, skipConflicts: true });
  expect(madeError).toBeNull();
  expect(made).toMatchObject({ status: "CREATED", total: 4, created: 3 });
  const rows = await sql`select id, starts_at from bookings where series_id = ${made!.seriesId} and status = 'CONFIRMED' order by starts_at`;
  expect(rows).toHaveLength(3);

  const [, overlap] = await callAction(itLead, "createBooking", { resourceId: room, title: "E2E lặp chen ngang", attendees: 2, ...at(first, 15, 1) });
  expect(overlap?.code).toBe("CONFLICT");

  const [, tooLong] = await callAction(employee, "createBookingSeries", { ...series, frequency: "DAILY", until: vnDay(60 + (Date.now() % 30) + 40) });
  expect(tooLong?.message).toContain("26 buổi");
  const [, vehicle] = await callAction(employee, "createBookingSeries", { ...series, resourceId: await resourceId("Toyota Innova"), destination: "Nội Bài" });
  expect(vehicle?.message).toContain("Chỉ phòng họp");

  const [, notMine] = await callAction(itLead, "cancelBooking", { id: rows[1].id, reason: "Thử hủy hộ", scope: "FOLLOWING" });
  expect(notMine?.code).toBe("FORBIDDEN");
  const [cancelled, cancelError] = await callAction<{ cancelled: number }>(employee, "cancelBooking", {
    id: rows[1].id,
    reason: "Dự án kết thúc sớm",
    scope: "FOLLOWING",
  });
  expect(cancelError).toBeNull();
  expect(cancelled!.cancelled).toBe(2);
  const left = await sql`select id from bookings where series_id = ${made!.seriesId} and status = 'CONFIRMED'`;
  expect(left.map((r) => r.id)).toEqual([rows[0].id]);
  expect((await callAction(itLead, "cancelBooking", { id: blocked!.id, reason: "Dọn E2E" }))[1]).toBeNull();
});

test("B2: đơn xe bị trả lại thì sửa lịch xe dời khung giờ, duyệt, lệnh điều xe đổi xe, nhật trình, báo cáo tháng", async ({ browser }) => {
  const employee = await apiAs("employee");
  const itLead = await apiAs("itLead");
  const innova = await resourceId("Toyota Innova");
  const ford = await resourceId("Ford Transit");
  await sql`update bookings set status = 'CANCELLED', cancelled_at = now(), cancel_reason = 'Dọn E2E'
            where status <> 'CANCELLED' and title like 'E2E xe%'`;
  const day = vnDay(30 + (Date.now() % 9));
  const [booked, error] = await callAction<{ id: string; requestId: string }>(employee, "createBooking", {
    resourceId: innova,
    title: "E2E xe đi gặp khách hàng",
    attendees: 3,
    destination: "KCN Quang Minh",
    ...at(day, 8, 2),
  });
  expect(error).toBeNull();
  const [blocker] = await callAction<{ id: string; requestId: string }>(itLead, "createBooking", {
    resourceId: innova,
    title: "E2E xe chặn giờ",
    attendees: 2,
    destination: "Nội Bài",
    ...at(day, 13, 2),
  });

  expect(
    (await callAction(office, "returnRequest", { approvalId: await waitingApprovalId(booked!.requestId), comment: "Đổi sang buổi chiều" }))[1],
  ).toBeNull();
  await sql`update requests set form_data = jsonb_set(form_data, '{tripTime}', '"chiều"') where id = ${booked!.requestId}`;
  const [, mismatch] = await callAction(employee, "resubmitRequest", { requestId: booked!.requestId });
  expect(mismatch?.message).toContain("Sửa lịch xe");

  const [, clash] = await callAction(employee, "rescheduleVehicleBooking", {
    id: booked!.id,
    ...at(day, 14, 2),
    attendees: 3,
    destination: "KCN Quang Minh",
  });
  expect(clash?.code).toBe("CONFLICT");
  const [, othersBooking] = await callAction(itLead, "rescheduleVehicleBooking", { id: booked!.id, ...at(day, 16, 2), attendees: 3, destination: "X" });
  expect(othersBooking?.code).toBe("NOT_FOUND");
  expect(
    (await callAction(employee, "rescheduleVehicleBooking", { id: booked!.id, ...at(day, 16, 2), attendees: 4, destination: "KCN Quang Minh, Mê Linh" }))[1],
  ).toBeNull();
  const [moved] = await sql`select b.starts_at, b.attendees, r.form_data from bookings b join requests r on r.id = b.request_id where b.id = ${booked!.id}`;
  expect(new Date(moved.starts_at).toISOString()).toBe(at(day, 16, 2).startsAt);
  expect(moved.form_data).toMatchObject({ passengers: 4, destination: "KCN Quang Minh, Mê Linh" });
  expect(moved.form_data.tripTime).toContain("16:00");
  const [, morningTaken] = await callAction(itLead, "createBooking", {
    resourceId: innova,
    title: "E2E xe dùng giờ cũ",
    attendees: 2,
    destination: "Hà Đông",
    ...at(day, 8, 2),
  });
  expect(morningTaken).toBeNull();

  expect((await callAction(employee, "resubmitRequest", { requestId: booked!.requestId }))[1]).toBeNull();
  expect((await callAction(office, "approveRequest", { approvalId: await waitingApprovalId(booked!.requestId) }))[1]).toBeNull();
  const [, notApprovedYet] = await callAction(office, "dispatchVehicle", { bookingId: blocker!.id, resourceId: innova, driverName: "Nguyễn Văn Tài" });
  expect(notApprovedYet?.code).toBe("CONFLICT");

  const dispatch = { bookingId: booked!.id, resourceId: ford, driverName: "Trần Văn Lực", driverPhone: "0987654321", note: "Đón tại sảnh" };
  const [, forbidden] = await callAction(employee, "dispatchVehicle", dispatch);
  expect(forbidden?.code).toBe("FORBIDDEN");
  const [order, orderError] = await callAction<{ code: string }>(office, "dispatchVehicle", dispatch);
  expect(orderError).toBeNull();
  expect(order!.code).toMatch(/^LĐX-\d{4}-\d{4}$/);
  const [switched] = await sql`select resource_id from bookings where id = ${booked!.id}`;
  expect(switched.resource_id).toBe(ford);
  const [again] = await callAction<{ code: string }>(office, "dispatchVehicle", { ...dispatch, driverPhone: "0911222333" });
  expect(again!.code).toBe(order!.code);

  const pdf = await office.get(`/api/bookings/${booked!.id}/dispatch`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await itLead.get(`/api/bookings/${booked!.id}/dispatch`)).status()).toBe(403);
  expect((await employee.get(`/api/bookings/${booked!.id}/dispatch`)).status()).toBe(200);

  const log = {
    bookingId: booked!.id,
    odometerStart: 52000,
    odometerEnd: 52064,
    actualStart: new Date(Date.now() - 4 * 3_600_000).toISOString(),
    actualEnd: new Date(Date.now() - 3_600_000).toISOString(),
    fuelCost: "420000",
    tollCost: "35000",
  };
  const [, future] = await callAction(employee, "logTrip", log);
  expect(future?.message).toContain("lệch quá 1 ngày");
  await sql`update bookings set status = 'CANCELLED', cancelled_at = now(), cancel_reason = 'Dọn E2E'
            where resource_id = ${ford} and status <> 'CANCELLED' and ends_at > now() - interval '6 hours' and starts_at < now()`;
  await sql`update bookings set starts_at = now() - interval '4 hours', ends_at = now() - interval '1 hour' where id = ${booked!.id}`;
  const [, backwards] = await callAction(employee, "logTrip", { ...log, odometerEnd: 51990 });
  expect(backwards?.message).toContain("lớn hơn hoặc bằng");
  const [, badMoney] = await callAction(employee, "logTrip", { ...log, fuelCost: "-5" });
  expect(badMoney?.message).toContain("số nguyên đồng");
  const [, notRider] = await callAction(itLead, "logTrip", log);
  expect(notRider?.code).toBe("FORBIDDEN");
  expect((await callAction(employee, "logTrip", log))[1]).toBeNull();
  const [trip] = await sql`select odometer_end - odometer_start as km, fuel_cost::text, logged_at from vehicle_trips where booking_id = ${booked!.id}`;
  expect(trip).toMatchObject({ km: 64, fuel_cost: "420000" });
  const [, rewrite] = await callAction(employee, "logTrip", { ...log, fuelCost: "990000" });
  expect(rewrite?.code).toBe("CONFLICT");
  const [, locked] = await callAction(office, "dispatchVehicle", dispatch);
  expect(locked?.message).toContain("đã ghi nhật trình");

  const page = await browser.newPage({ storageState: await office.storageState(), viewport: { width: 1280, height: 900 } });
  const month = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7);
  await page.goto(`/workspace/bookings?tab=trips&month=${month}`);
  await expect(page.getByText(order!.code)).toBeVisible();
  await expect(page.getByText("Báo cáo sử dụng xe")).toBeVisible();
  await expect(page.getByRole("row", { name: /Ford Transit/ }).last()).toContainText("km");
  await page.context().close();
  if (blocker) await callAction(itLead, "cancelBooking", { id: blocker.id, reason: "Dọn E2E" });
});

test("B3: quản lý hành chính đặt xe thì đơn chuyển lên Tổng giám đốc, không tự duyệt được", async () => {
  const day = vnDay(140 + (Date.now() % 30));
  const [booked, error] = await callAction<{ id: string; requestId: string }>(office, "createBooking", {
    resourceId: await resourceId("Ford Transit"),
    title: "E2E xe hành chính đi mua văn phòng phẩm",
    attendees: 2,
    destination: "Siêu thị Big C Thăng Long",
    ...at(day, 9, 2),
  });
  expect(error).toBeNull();
  const [waiting] = await sql`select a.id, u.email from approvals a join "user" u on u.id = a.approver_id where a.request_id = ${booked!.requestId} and a.result = 'WAITING'`;
  expect(waiting.email).toBe(USERS.ceo.email);
  const [, self] = await callAction(office, "approveRequest", { approvalId: waiting.id });
  expect(self).not.toBeNull();
  expect((await callAction(await apiAs("ceo"), "approveRequest", { approvalId: waiting.id }))[1]).toBeNull();
  const [confirmed] = await sql`select status from bookings where id = ${booked!.id}`;
  expect(confirmed.status).toBe("CONFIRMED");
  expect((await callAction(office, "cancelBooking", { id: booked!.id, reason: "Dọn E2E" }))[1]).toBeNull();
});

test("B4: lưới giờ ngày/tuần đọc được trên điện thoại 390px", async ({ browser }) => {
  const page = await pageAs(browser, "employee", { viewport: { width: 390, height: 844 } });
  const tomorrow = vnDay(1);
  await page.goto(`/workspace/bookings?week=${tomorrow}&tab=grid`);
  const grid = page.getByTestId("time-grid");
  await expect(grid).toBeVisible();
  await page.getByText("Tuần", { exact: true }).click();
  await expect(grid.getByText("Họp giao ban tuần").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await grid.getByText("Họp giao ban tuần").first().click();
  await expect(page.getByRole("dialog").getByText("Buổi thuộc lịch họp định kỳ")).toBeVisible();
  await page.context().close();
});
