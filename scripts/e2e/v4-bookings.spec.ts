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

test("B5: sửa giờ, phòng, nội dung cho buổi này và các buổi sau, trùng một buổi thì không sửa buổi nào", async () => {
  const employee = await apiAs("employee");
  const itLead = await apiAs("itLead");
  const room = await resourceId("Phòng họp Trường Sa");
  await sql`update bookings set status = 'CANCELLED', cancelled_at = now(), cancel_reason = 'Dọn E2E'
            where status <> 'CANCELLED' and title like 'E2E sửa lặp%'`;
  const offset = 100 + (Date.now() % 30);
  const first = vnDay(offset);
  const [created, createError] = await callAction<{ status: string; created: number; seriesId: string }>(employee, "createBookingSeries", {
    resourceId: room,
    title: "E2E sửa lặp giao ban",
    attendees: 4,
    ...at(first, 7, 1),
    frequency: "WEEKLY",
    weekdays: [weekdayOf(first)],
    until: vnDay(offset + 14),
  });
  expect(createError).toBeNull();
  expect(created!.created).toBe(3);
  const rows = await sql`select id, starts_at from bookings where series_id = ${created!.seriesId} order by starts_at`;
  const [blocker, blockError] = await callAction<{ id: string }>(itLead, "createBooking", {
    resourceId: room,
    title: "E2E sửa lặp chặn",
    attendees: 2,
    ...at(vnDay(offset + 14), 20, 1),
  });
  expect(blockError).toBeNull();

  const [, foreign] = await callAction(itLead, "editBookingSeries", { id: rows[1].id, resourceId: room, title: "E2E sửa lặp X", startTime: "20:00", endTime: "21:00" });
  expect(foreign?.code).toBe("FORBIDDEN");

  type EditResult = { status: string; total: number; updated: number; conflicts: { startsAt: string; userName: string }[] };
  const [clash] = await callAction<EditResult>(employee, "editBookingSeries", {
    id: rows[1].id,
    resourceId: room,
    title: "E2E sửa lặp giao ban chiều",
    startTime: "20:00",
    endTime: "21:00",
  });
  expect(clash!.status).toBe("CONFLICTS");
  expect(clash!.total).toBe(2);
  expect(clash!.conflicts).toHaveLength(1);
  expect(clash!.conflicts[0].userName).toBe(USERS.itLead.name);
  const untouched = await sql`select title from bookings where series_id = ${created!.seriesId} and title <> 'E2E sửa lặp giao ban'`;
  expect(untouched).toHaveLength(0);

  const [done, doneError] = await callAction<EditResult>(employee, "editBookingSeries", {
    id: rows[1].id,
    resourceId: room,
    title: "E2E sửa lặp giao ban chiều",
    startTime: "18:00",
    endTime: "19:30",
  });
  expect(doneError).toBeNull();
  expect(done!.updated).toBe(2);
  const after = await sql`select title, to_char(starts_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') as s,
                                 to_char(ends_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as e
                          from bookings where series_id = ${created!.seriesId} order by starts_at`;
  expect(after[0]).toMatchObject({ title: "E2E sửa lặp giao ban", s: `${first} 07:00` });
  expect(after[1]).toMatchObject({ title: "E2E sửa lặp giao ban chiều", s: `${vnDay(offset + 7)} 18:00`, e: "19:30" });
  expect(after[2]).toMatchObject({ title: "E2E sửa lặp giao ban chiều", s: `${vnDay(offset + 14)} 18:00`, e: "19:30" });
  await callAction(itLead, "cancelBooking", { id: blocker!.id, reason: "Dọn E2E" });
  await callAction(employee, "cancelBooking", { id: rows[0].id, reason: "Dọn E2E", scope: "FOLLOWING" });
});

test("B6: định mức nhiên liệu, hạn đăng kiểm hết thì không điều xe được và bảng lịch cảnh báo", async ({ browser }) => {
  const ford = await resourceId("Ford Transit");
  const [vehicle] = await sql`select *, maintenance_due::text as md, inspection_expires::text as ie from booking_resources where id = ${ford}`;
  const employee = await sql`select id from "user" where email = ${USERS.employee.email}`;
  const day = vnDay(40 + (Date.now() % 9));
  const slot = at(day, 5, 1);
  const [booking] = await sql`insert into bookings (id, resource_id, user_id, title, starts_at, ends_at, attendees, destination, status)
    values (gen_random_uuid()::text, ${ford}, ${employee[0].id}, 'E2E xe đăng kiểm', ${slot.startsAt}, ${slot.endsAt}, 2, 'Hà Nam', 'CONFIRMED')
    returning id`;
  try {
    const save = (values: Record<string, unknown>) =>
      callAction(office, "saveResource", {
        id: ford,
        kind: "VEHICLE",
        name: vehicle.name,
        capacity: vehicle.capacity,
        plate: vehicle.plate,
        driverName: vehicle.driver_name ?? undefined,
        active: true,
        ...values,
      });
    expect((await save({ fuelNorm: 12.5, maintenanceDue: vnDay(10), inspectionExpires: vnDay(-1) }))[1]).toBeNull();
    const [saved] = await sql`select fuel_norm, maintenance_due::text, inspection_expires::text from booking_resources where id = ${ford}`;
    expect(Number(saved.fuel_norm)).toBe(12.5);
    expect(saved.inspection_expires).toBe(vnDay(-1));

    const [, blocked] = await callAction(office, "dispatchVehicle", { bookingId: booking.id, resourceId: ford, driverName: "Nguyễn Văn Lái" });
    expect(blocked?.code).toBe("CONFLICT");
    expect(blocked?.message).toContain("đăng kiểm");

    const page = await pageAs(browser, "employee");
    await page.goto("/workspace/bookings");
    await expect(page.getByTestId("vehicle-alert").filter({ hasText: "Hết hạn đăng kiểm" }).first()).toBeVisible();
    await expect(page.getByTestId("vehicle-alert").filter({ hasText: "Đến hạn bảo dưỡng" }).first()).toBeVisible();
    await page.context().close();

    expect((await save({ fuelNorm: 12.5, inspectionExpires: vnDay(365) }))[1]).toBeNull();
    const [dispatched, dispatchError] = await callAction<{ code: string }>(office, "dispatchVehicle", {
      bookingId: booking.id,
      resourceId: ford,
      driverName: "Nguyễn Văn Lái",
    });
    expect(dispatchError).toBeNull();
    expect(dispatched!.code).toContain("LĐX-");
  } finally {
    await sql`delete from bookings where id = ${booking.id}`;
    await sql`update booking_resources set fuel_norm = ${vehicle.fuel_norm}, maintenance_due = ${vehicle.md},
              inspection_expires = ${vehicle.ie} where id = ${ford}`;
  }
});
