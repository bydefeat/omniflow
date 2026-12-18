import { type APIRequestContext, expect, request, test } from "@playwright/test";

import { apiAs, BASE_URL, callAction, pageAs, signIn, sql, USERS, waitingApprovalId } from "./helpers";

const OFFICE = { email: "hanhchinh@omniflow.local", password: USERS.employee.password };
const PIN = "123456";

let office: APIRequestContext;

async function resourceId(name: string) {
  const [row] = await sql`select id from booking_resources where name = ${name}`;
  return row.id as string;
}

async function userId(email: string) {
  const [row] = await sql`select id from "user" where email = ${email}`;
  return row.id as string;
}

function slot(daysAhead: number, hour: number, hours: number) {
  const day = new Date(Date.now() + 7 * 3_600_000 + daysAhead * 86_400_000).toISOString().slice(0, 10);
  const start = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+07:00`);
  return { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + hours * 3_600_000).toISOString() };
}

async function signStep(context: APIRequestContext, envelopeId: string) {
  const [version] = await sql`
    select v.sha256 from signing_envelope_versions v join signing_envelopes e on e.id = v.envelope_id
    where e.id = ${envelopeId} and v.version = e.current_version`;
  const [, error] = await callAction(context, "signSigningStep", {
    envelopeId,
    page: 0,
    rect: [60, 60, 160, 60],
    pin: PIN,
    previewSha256: version.sha256,
    accepted: true,
  });
  expect(error).toBeNull();
}

test.beforeAll(async () => {
  office = await request.newContext({ baseURL: BASE_URL });
  expect((await signIn(office, OFFICE.email, OFFICE.password)).ok()).toBeTruthy();
});

test.afterAll(async () => {
  await office.dispose();
});

test("HC1: đặt phòng họp xác nhận ngay, trùng giờ bị chặn bởi ràng buộc CSDL, hủy có lý do", async ({ browser }) => {
  const employee = await apiAs("employee");
  const itLead = await apiAs("itLead");
  const room = await resourceId("Phòng họp nhỏ 3A");
  const time = slot(20 + (Date.now() % 50), 10, 2);
  const meeting = `Họp nhóm kiểm thử E2E ${Date.now()}`;
  const [booked, error] = await callAction<{ id: string; status: string }>(employee, "createBooking", {
    resourceId: room,
    title: meeting,
    attendees: 4,
    ...time,
  });
  expect(error).toBeNull();
  expect(booked!.status).toBe("CONFIRMED");

  const [, overlap] = await callAction(itLead, "createBooking", {
    resourceId: room,
    title: "Họp trùng giờ",
    attendees: 2,
    startsAt: new Date(new Date(time.startsAt).getTime() + 3_600_000).toISOString(),
    endsAt: new Date(new Date(time.endsAt).getTime() + 3_600_000).toISOString(),
  });
  expect(overlap?.code).toBe("CONFLICT");

  const [, tooMany] = await callAction(itLead, "createBooking", { resourceId: room, title: "Họp đông", attendees: 30, ...slot(90, 8, 1) });
  expect(tooMany?.message).toContain("chỉ có 6 chỗ");

  const [, notMine] = await callAction(itLead, "cancelBooking", { id: booked!.id, reason: "Thử hủy hộ" });
  expect(notMine?.code).toBe("FORBIDDEN");
  expect((await callAction(employee, "cancelBooking", { id: booked!.id, reason: "Đổi lịch họp" }))[1]).toBeNull();

  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/bookings");
  await expect(page.getByRole("heading", { name: "Phòng họp & xe" })).toBeVisible();
  await expect(page.getByText("Họp giao ban tuần").first()).toBeVisible();
  await page.getByRole("tab", { name: /Lịch của tôi/ }).click();
  await expect(page.getByText(meeting)).toBeVisible();
  await expect(page.getByText("Đã hủy").first()).toBeVisible();
  await page.context().close();
});

test("HC2: đặt xe tạo đơn Đề nghị sử dụng xe, hành chính duyệt thì xác nhận, từ chối thì nhả lịch", async () => {
  const employee = await apiAs("employee");
  const car = await resourceId("Ford Transit");
  const time = slot(40 + (Date.now() % 40), 7, 10);
  const [booked, error] = await callAction<{ id: string; status: string; requestId: string }>(employee, "createBooking", {
    resourceId: car,
    title: "Đưa đoàn đi khảo sát nhà máy",
    attendees: 10,
    destination: "KCN Thăng Long, Đông Anh",
    ...time,
  });
  expect(error).toBeNull();
  expect(booked!.status).toBe("PENDING");
  const [request] = await sql`select r.status, t.code from requests r join request_types t on t.id = r.request_type_id where r.id = ${booked!.requestId}`;
  expect(request).toMatchObject({ status: "IN_REVIEW", code: "VEHICLE" });

  const [, held] = await callAction(await apiAs("itLead"), "createBooking", {
    resourceId: car,
    title: "Xe trùng giờ khi đang chờ duyệt",
    attendees: 2,
    destination: "Nội Bài",
    ...time,
  });
  expect(held?.code).toBe("CONFLICT");

  const [, approveError] = await callAction(office, "approveRequest", { approvalId: await waitingApprovalId(booked!.requestId) });
  expect(approveError).toBeNull();
  const [confirmed] = await sql`select status from bookings where id = ${booked!.id}`;
  expect(confirmed.status).toBe("CONFIRMED");

  const other = slot(40 + (Date.now() % 40), 19, 2);
  const [second] = await callAction<{ id: string; requestId: string }>(employee, "createBooking", {
    resourceId: car,
    title: "Đón khách sân bay",
    attendees: 3,
    destination: "Sân bay Nội Bài",
    ...other,
  });
  const [, rejectError] = await callAction(office, "rejectRequest", {
    approvalId: await waitingApprovalId(second!.requestId),
    comment: "Xe đã có lịch bảo dưỡng",
  });
  expect(rejectError).toBeNull();
  const [released] = await sql`select status, cancel_reason from bookings where id = ${second!.id}`;
  expect(released).toMatchObject({ status: "CANCELLED", cancel_reason: "Đề nghị sử dụng xe bị từ chối" });

  expect((await callAction(employee, "cancelBooking", { id: booked!.id, reason: "Hoãn chuyến khảo sát" }))[1]).toBeNull();

  const third = slot(40 + (Date.now() % 40), 15, 2);
  const [withdrawn] = await callAction<{ id: string; requestId: string }>(employee, "createBooking", {
    resourceId: car,
    title: "Chuyến xe sẽ rút lại",
    attendees: 2,
    destination: "Hà Đông",
    ...third,
  });
  expect((await callAction(employee, "withdrawRequest", { requestId: withdrawn!.requestId }))[1]).toBeNull();
  const [freed] = await sql`select status from bookings where id = ${withdrawn!.id}`;
  expect(freed.status).toBe("CANCELLED");
  const [, resubmit] = await callAction(employee, "submitRequest", { requestId: withdrawn!.requestId });
  expect(resubmit?.message).toContain("đặt lại xe");
});

test("HC3: ghi tăng từ đơn mua sắm, phân loại TSCĐ/CCDC, bàn giao ký số hai bên thì đổi người giữ", async ({ browser }) => {
  const [item] = await sql`
    select i.id from request_items i join requests r on r.id = i.request_id join request_types t on t.id = r.request_type_id
    where t.code = 'ASSET_BUY' and r.status in ('APPROVED', 'COMPLETED') and i.name like 'Máy tính xách tay%'
      and (select count(*) from assets a where a.source_item_id = i.id) < floor(coalesce(i.approved_quantity, i.quantity))
    limit 1`;
  test.skip(!item, "Cần dữ liệu demo đơn mua sắm đã duyệt còn hạng mục chưa ghi tăng");
  const serial = `E2E-${Date.now()}`;
  const intake = {
    sourceItemId: item.id,
    name: "Máy tính xách tay Dell Latitude 5450",
    category: "Máy tính, thiết bị CNTT",
    purchaseDate: new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10),
    cost: "32500000",
    usefulLifeMonths: 36,
    units: [{ serial, holderUserId: null }],
  };
  const [, forbidden] = await callAction(await apiAs("employee"), "recordAssets", intake);
  expect(forbidden?.code).toBe("FORBIDDEN");
  const [recorded, error] = await callAction<{ assetClass: string; codes: string[] }>(office, "recordAssets", intake);
  expect(error).toBeNull();
  expect(recorded!.assetClass).toBe("FIXED_ASSET");
  expect(recorded!.codes[0]).toMatch(/^TS-\d{4}-\d{4}$/);
  const [, exhausted] = await callAction(office, "recordAssets", intake);
  expect(exhausted?.code).toBe("CONFLICT");

  const [tool] = await callAction<{ assetClass: string }>(office, "recordAssets", {
    ...intake,
    sourceItemId: null,
    name: "Bàn phím cơ",
    cost: "1500000",
    units: [{ serial: null, holderUserId: null }],
  });
  expect(tool!.assetClass).toBe("TOOL");

  const [asset] = await sql`select id from assets where serial = ${serial}`;
  const giverId = await userId(USERS.employee.email);
  const receiverId = await userId("nhanvien2.it@omniflow.local");
  await sql`update assets set holder_user_id = ${giverId}, status = 'IN_USE' where id = ${asset.id}`;
  const [handover, handoverError] = await callAction<{ id: string; envelopeId: string }>(office, "createHandover", {
    toUserId: receiverId,
    reason: "Điều chuyển máy tính cho nhân viên mới",
    items: [{ assetId: asset.id, condition: "Mới 100%" }],
  });
  expect(handoverError).toBeNull();
  const [, again] = await callAction(office, "createHandover", {
    toUserId: await userId(USERS.deputy.email),
    reason: "Bàn giao trùng",
    items: [{ assetId: asset.id, condition: "Mới" }],
  });
  expect(again?.code).toBe("CONFLICT");

  await signStep(await apiAs("employee"), handover!.envelopeId);
  const [halfway] = await sql`select holder_user_id, pending_handover_id from assets where id = ${asset.id}`;
  expect(halfway).toMatchObject({ holder_user_id: giverId, pending_handover_id: handover!.id });

  const receiver = await request.newContext({ baseURL: BASE_URL });
  expect((await signIn(receiver, "nhanvien2.it@omniflow.local", USERS.employee.password)).ok()).toBeTruthy();
  await signStep(receiver, handover!.envelopeId);
  await receiver.dispose();
  const [done] = await sql`select holder_user_id, pending_handover_id, status from assets where id = ${asset.id}`;
  expect(done).toMatchObject({ holder_user_id: receiverId, pending_handover_id: null, status: "IN_USE" });
  const [closed] = await sql`select status from asset_handovers where id = ${handover!.id}`;
  expect(closed.status).toBe("COMPLETED");

  const page = await browser.newPage({ storageState: await office.storageState() });
  await page.goto(`/workspace/assets/${asset.id}`);
  await expect(page.getByText("Nguyên giá từ 30.000.000 đ").first()).toBeVisible();
  await expect(page.getByText(/Bàn giao: Võ Hoàng Nam → Hồ Minh Tú/)).toBeVisible();
  await page.goto("/workspace/assets?tab=handovers");
  await expect(page.getByText("Đã bàn giao").first()).toBeVisible();
  await page.close();
});

test("HC0: dữ liệu demo hành chính hiển thị được (đơn mua sắm nguồn, biên bản chờ ký)", async ({ browser }) => {
  const [source] = await sql`select distinct r.id, r.code from assets a join requests r on r.id = a.source_request_id limit 1`;
  test.skip(!source, "Chưa chạy seed --demo");
  const page = await pageAs(browser, "employee");
  await page.goto(`/workspace/requests/${source.id}`);
  await expect(page.getByText(source.code).first()).toBeVisible();
  await page.goto("/workspace/assets?tab=handovers");
  await expect(page.getByText(/BG-\d{4}-\d{4}/).first()).toBeVisible();
  await page.context().close();
});

test("HC4: lập hồ sơ, đưa văn bản vào, kết thúc, nộp lưu và in mục lục văn bản", async ({ browser }) => {
  const clerk = await apiAs("clerk");
  const [it] = await sql`select id from departments where code = 'PB_IT'`;
  const keeperId = await userId(USERS.itLead.email);
  const code = `E2E.${Date.now() % 100000}`;
  const year = Number(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 4));
  const [, employeeError] = await callAction(await apiAs("employee"), "createCaseFile", {
    code,
    title: "Hồ sơ kiểm thử không được phép",
    year,
    retention: "10 năm",
    ownerDepartmentId: it.id,
    keeperId,
  });
  expect(employeeError?.code).toBe("FORBIDDEN");
  const [file, error] = await callAction<{ id: string }>(clerk, "createCaseFile", {
    code,
    title: "Hồ sơ kiểm thử E2E lập và nộp lưu",
    year,
    retention: "20 năm",
    ownerDepartmentId: it.id,
    keeperId,
  });
  expect(error).toBeNull();

  const [incoming] = await sql`
    select d.id from incoming_documents d where not exists (select 1 from case_file_items c where c.incoming_id = d.id) limit 1`;
  const itLead = await apiAs("itLead");
  if (incoming) {
    expect((await callAction(itLead, "addCaseItem", { caseFileId: file!.id, kind: "INCOMING", targetId: incoming.id, pages: 2 }))[1]).toBeNull();
  }
  const [req] = await sql`
    select r.id from requests r where r.status <> 'DRAFT' and r.department_id = ${it.id}
      and not exists (select 1 from case_file_items c where c.request_id = r.id) limit 1`;
  expect(req, "cần một đơn của phòng IT chưa vào hồ sơ").toBeTruthy();
  expect((await callAction(itLead, "addCaseItem", { caseFileId: file!.id, kind: "REQUEST", targetId: req.id, pages: 3 }))[1]).toBeNull();
  const [, duplicate] = await callAction(clerk, "addCaseItem", { caseFileId: file!.id, kind: "REQUEST", targetId: req.id });
  expect(duplicate?.code).toBe("FORBIDDEN");

  const [, earlyArchive] = await callAction(clerk, "archiveCaseFile", { caseFileId: file!.id });
  expect(earlyArchive?.code).toBe("CONFLICT");
  expect((await callAction(itLead, "closeCaseFile", { caseFileId: file!.id }))[1]).toBeNull();
  const [, leadArchive] = await callAction(itLead, "archiveCaseFile", { caseFileId: file!.id });
  expect(leadArchive?.code).toBe("FORBIDDEN");
  const [transfer, transferError] = await callAction<{ envelopeId: string }>(clerk, "archiveCaseFile", { caseFileId: file!.id });
  expect(transferError).toBeNull();
  await signStep(itLead, transfer!.envelopeId);
  await signStep(clerk, transfer!.envelopeId);
  const [archived] = await sql`select status, archived_at from case_files where id = ${file!.id}`;
  expect(archived.status).toBe("ARCHIVED");

  const pdf = await clerk.get(`/api/records/${file!.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await (await apiAs("employee")).get(`/api/records/${file!.id}/pdf`)).status()).toBe(403);
  expect((await clerk.get(`/api/records/catalog?year=${year}`)).status()).toBe(200);

  const page = await pageAs(browser, "clerk");
  await page.goto(`/workspace/records?year=${year}`);
  await expect(page.getByRole("heading", { name: `Danh mục hồ sơ năm ${year}` })).toBeVisible();
  await page.getByRole("link", { name: code }).click();
  await page.waitForURL(`**/workspace/records/${file!.id}`);
  await expect(page.getByText("Đã nộp lưu").first()).toBeVisible();
  await expect(page.getByText("Văn bản trong hồ sơ")).toBeVisible();
  await page.context().close();
});
