import { execFileSync } from "node:child_process";
import path from "node:path";

import { type APIRequestContext, expect, request as playwrightRequest, test } from "@playwright/test";

import { apiAs, BASE_URL, callAction, createSubmittedExpense, pageAs, requestTypeId, signIn, sql, USERS, type UserKey, waitForMail } from "./helpers";

const root = path.resolve(__dirname, "../..");
const PASSWORD = USERS.employee.password;
const cleanup: { context: APIRequestContext; requestId: string }[] = [];
const stamp = Date.now();

async function userId(key: UserKey) {
  const [row] = await sql`select id from "user" where email = ${USERS[key].email}`;
  return row.id as string;
}

async function codeOf(requestId: string) {
  const [row] = await sql`select code from requests where id = ${requestId}`;
  return row.code as string;
}

function runReminders() {
  return execFileSync(process.execPath, [path.join(root, "node_modules/tsx/dist/cli.mjs"), "--env-file=.env", "scripts/sla-reminders.ts"], {
    cwd: root,
    encoding: "utf8",
  });
}

test.afterAll(async () => {
  for (const { context, requestId } of cleanup) {
    await callAction(context, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" }).catch(() => null);
  }
});

test("đơn đang duyệt hiện bước hiện tại, người đang giữ và thời gian chờ ở danh sách và chi tiết", async ({ browser }) => {
  const employee = await apiAs("employee");
  const requestId = await createSubmittedExpense(employee, `Công tác Đà Nẵng theo dõi ${stamp}`);
  cleanup.push({ context: employee, requestId });
  const code = await codeOf(requestId);
  const [waiting] = await sql`
    select a.step_name, u.name from approvals a join "user" u on u.id = a.approver_id
    where a.request_id = ${requestId} and a.result = 'WAITING'`;

  const page = await pageAs(browser, "employee");
  await page.goto(`/workspace/requests?q=${code}`);
  const cell = page.getByRole("row", { name: new RegExp(code) }).getByTestId("whereabouts");
  await expect(cell).toContainText(waiting.step_name);
  await expect(cell).toContainText(waiting.name);
  await expect(cell).toContainText("chờ");

  await page.goto(`/workspace/requests/${requestId}`);
  const notice = page.getByTestId("whereabouts-notice");
  await expect(notice).toContainText(`Đang chờ: ${waiting.step_name}`);
  await expect(notice).toContainText(waiting.name);
  await expect(notice).toContainText("hạn");

  const admin = await pageAs(browser, "admin");
  await admin.goto(`/administrator/requests?q=${code}`);
  await expect(admin.getByRole("row", { name: new RegExp(code) }).getByTestId("whereabouts")).toContainText(waiting.name);
  await page.context().close();
  await admin.context().close();
});

test("ô tìm kiếm chung tìm đơn không dấu và chỉ trả về bản ghi người dùng được xem", async ({ browser }) => {
  const employee = await apiAs("employee");
  const requestId = await createSubmittedExpense(employee, `Hội thảo Đà Lạt tìm kiếm ${stamp}`);
  cleanup.push({ context: employee, requestId });
  const code = await codeOf(requestId);

  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/dashboard");
  const box = page.getByRole("searchbox", { name: "Tìm kiếm toàn hệ thống" });
  await box.fill(`hoi thao da lat tim kiem ${stamp}`);
  await box.press("Enter");
  await expect(page).toHaveURL(/\/workspace\/search\?q=/);
  await expect(page.getByTestId("search-results")).toContainText(code);

  const outsider = await pageAs(browser, "clerk");
  await outsider.goto(`/workspace/search?q=${code}`);
  await expect(outsider.getByText("Đơn đề xuất (0)")).toBeVisible();
  await expect(outsider.getByTestId("search-results")).not.toContainText(code);

  const lead = await pageAs(browser, "itLead");
  await lead.goto(`/workspace/search?q=${code}`);
  await expect(lead.getByTestId("search-results")).toContainText(code);
  await page.context().close();
  await outsider.context().close();
  await lead.context().close();
});

test("trưởng phòng xem tổng quan đơn vị, xuất CSV; nhân viên không vào được", async ({ browser }) => {
  const lead = await pageAs(browser, "itLead");
  await lead.goto("/workspace/dashboard");
  await lead.getByRole("link", { name: "Tổng quan đơn vị" }).first().click();
  await expect(lead).toHaveURL(/\/workspace\/unit/);
  await expect(lead.getByText("Thời gian duyệt trung bình theo loại đơn")).toBeVisible();
  await expect(lead.getByText(/Chi tiêu so với ngân sách/)).toBeVisible();
  await expect(lead.getByText("Tổng số đơn")).toBeVisible();

  const api = await apiAs("itLead");
  const csv = await api.get("/api/exports/unit-overview");
  expect(csv.status()).toBe(200);
  const body = await csv.text();
  expect(body).toContain("Đang ở bước");
  expect(body).toContain("Người đang giữ");

  const employee = await apiAs("employee");
  expect((await employee.get("/api/exports/unit-overview")).status()).toBe(403);
  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/dashboard");
  await expect(page.getByRole("link", { name: "Tổng quan đơn vị" })).toHaveCount(0);
  await page.goto("/workspace/unit");
  await expect(page.getByText("Không có quyền truy cập")).toBeVisible();
  await lead.context().close();
  await page.context().close();
});

test("duyệt xong: người ký nhận thông báo và việc cần làm, người đề nghị thấy thẻ văn bản đầu ra", async ({ browser }) => {
  const employee = await apiAs("employee");
  const [created, error] = await callAction<{ id: string }>(employee, "createDraft", {
    title: `Nghỉ phép theo dõi ${stamp}`,
    reason: "Việc gia đình",
    formData: { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-02-04", "2027-02-05"], handover: await userId("deputy") },
    items: [],
    requestTypeId: await requestTypeId("LEAVE"),
  });
  expect(error).toBeNull();
  const requestId = created!.id;
  expect((await callAction(employee, "submitRequest", { requestId, pledge: true, password: PASSWORD }))[1]).toBeNull();
  const leadApi = await apiAs("itLead");
  const [approval] = await sql`select id from approvals where request_id = ${requestId} and result = 'WAITING'`;
  expect((await callAction(leadApi, "approveRequest", { approvalId: approval.id }))[1]).toBeNull();

  const [doc] = await sql`select id, subject from outgoing_documents where request_id = ${requestId}`;
  const [notice] = await sql`
    select title, href from notifications
    where user_id = ${await userId("itLead")} and href = ${`/workspace/documents/outgoing/${doc.id}`}`;
  expect(notice.title).toContain("Văn bản chờ bạn ký");
  if (process.env.DEFEAT_SMTP_CONNECTION_URL) {
    const [{ n }] = await sql`select count(*)::int as n from email_outbox where recipient = ${USERS.itLead.email} and subject like ${`%${doc.subject.slice(0, 40)}%`}`;
    expect(n).toBeGreaterThan(0);
  }

  const page = await pageAs(browser, "employee");
  await page.goto(`/workspace/requests/${requestId}`);
  const card = page.getByTestId("request-document");
  await expect(card).toContainText("Chờ ký ban hành");
  await expect(card).toContainText(USERS.itLead.name);
  await expect(card.getByRole("link", { name: "Xem PDF" })).toHaveAttribute("href", `/api/documents/${doc.id}/pdf`);
  await expect(page.getByTestId("whereabouts-notice")).toContainText(USERS.itLead.name);
  const pdf = await (await apiAs("employee")).get(`/api/documents/${doc.id}/pdf?download=1`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");

  const lead = await pageAs(browser, "itLead");
  await lead.goto("/workspace/dashboard");
  const inbox = lead.getByTestId("inbox");
  await expect(inbox).toContainText(`Văn bản đi: ${doc.subject}`);
  await expect(lead.getByTestId("inbox-badge-outgoing").first()).not.toHaveText("");
  await lead.goto("/workspace/signing");
  await expect(lead.getByTestId("outgoing-todo-link")).toBeVisible();
  await page.context().close();
  await lead.context().close();
  await sql`delete from leave_records where request_id = ${requestId}`;
});

test("huy hiệu chờ duyệt khớp danh sách sau khi duyệt", async ({ browser }) => {
  const employee = await apiAs("employee");
  const requestId = await createSubmittedExpense(employee, `Badge ${stamp}`);
  cleanup.push({ context: employee, requestId });
  const leadId = await userId("itLead");
  const pending = async () =>
    Number(
      (
        await sql`select count(*)::int as n from approvals a join requests r on r.id = a.request_id
          where a.result = 'WAITING' and r.status = 'IN_REVIEW' and a.approver_id = ${leadId} and r.requester_id <> ${leadId}`
      )[0].n,
    );
  const lead = await pageAs(browser, "itLead");
  await lead.goto("/workspace/approvals");
  const badge = lead.locator("aside").getByTestId("inbox-badge-approvals");
  const before = await pending();
  expect(before).toBeGreaterThan(0);
  await expect(badge).toHaveText(String(before));
  const [approval] = await sql`select id from approvals where request_id = ${requestId} and result = 'WAITING' and approver_id = ${leadId}`;
  expect((await callAction(await apiAs("itLead"), "approveRequest", { approvalId: approval.id }))[1]).toBeNull();
  await lead.locator("aside").getByRole("link", { name: "Tổng quan", exact: true }).click();
  await expect(lead).toHaveURL(/\/workspace\/dashboard/);
  await expect(badge).toHaveText(before - 1 > 0 ? String(before - 1) : "");
  await lead.context().close();
});

test("nhắc hạn văn bản đến và trình ký tồn đọng: gửi một lần mỗi ngày, có email", async () => {
  const [employeeId, leadId, clerkId] = await Promise.all([userId("employee"), userId("itLead"), userId("clerk")]);
  const registerId = crypto.randomUUID();
  const incomingId = crypto.randomUUID();
  const envelopeId = crypto.randomUUID();
  await sql`insert into document_registers (id, year, direction, code, name) values (${registerId}, 2026, 'IN', ${`E2E${stamp}`.slice(0, 30)}, 'Sổ kiểm thử nhắc hạn')`;
  await sql`
    insert into incoming_documents (id, register_id, arrival_number, status, sender_name, original_symbol, original_date, kind_name, subject, received_by_id, leader_id, directed_at, deadline)
    values (${incomingId}, ${registerId}, 1, 'PROCESSING', 'Sở Tài chính', ${`E2E/${stamp}`}, '2026-12-01', 'Công văn', ${`Báo cáo quyết toán nhắc hạn ${stamp}`}, ${clerkId}, ${leadId}, now(), (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1)`;
  await sql`insert into incoming_assignments (id, incoming_id, role, user_id, assigned_by_id) values (${crypto.randomUUID()}, ${incomingId}, 'LEAD', ${employeeId}, ${leadId})`;
  await sql`insert into signing_envelopes (id, title, created_by_id) values (${envelopeId}, ${`Hợp đồng tồn đọng ${stamp}`}, ${leadId})`;
  await sql`
    insert into signing_envelope_signers (id, envelope_id, step_order, user_id, title, status, updated_at)
    values (${crypto.randomUUID()}, ${envelopeId}, 1, ${employeeId}, 'Nhân viên', 'PENDING', now() - interval '5 days')`;

  try {
    const output = runReminders();
    expect(output).toMatch(/Nhắc [1-9]\d* văn bản đến/);
    const count = async (userId: string, like: string) =>
      Number((await sql`select count(*)::int as n from notifications where user_id = ${userId} and title like ${like}`)[0].n);
    expect(await count(employeeId, `%Quá hạn xử lý văn bản đến%${stamp}%`)).toBe(1);
    expect(await count(leadId, `%Văn bản bạn chỉ đạo đã quá hạn%${stamp}%`)).toBe(1);
    expect(await count(employeeId, `%Nhắc ký: "Hợp đồng tồn đọng ${stamp}"%`)).toBe(1);
    if (process.env.DEFEAT_SMTP_CONNECTION_URL) {
      await waitForMail((mail) => mail.to.includes(USERS.employee.email) && mail.data.includes(incomingId));
    }

    runReminders();
    expect(await count(employeeId, `%Quá hạn xử lý văn bản đến%${stamp}%`)).toBe(1);
    expect(await count(employeeId, `%Nhắc ký: "Hợp đồng tồn đọng ${stamp}"%`)).toBe(1);
  } finally {
    await sql`delete from notifications where title like ${`%${stamp}%`}`;
    await sql`delete from reminder_log where item_id = ${incomingId} or item_id in (select id from signing_envelope_signers where envelope_id = ${envelopeId})`;
    await sql`delete from signing_envelopes where id = ${envelopeId}`;
    await sql`delete from incoming_assignments where incoming_id = ${incomingId}`;
    await sql`delete from incoming_documents where id = ${incomingId}`;
    await sql`delete from document_registers where id = ${registerId}`;
  }
});

async function contextFor(email: string) {
  const context = await playwrightRequest.newContext({ baseURL: BASE_URL });
  const response = await signIn(context, email, PASSWORD);
  expect(response.ok(), `sign-in ${email}`).toBeTruthy();
  return context;
}

async function notified(email: string, like: string) {
  const [row] = await sql`
    select count(*)::int as n from notifications n join "user" u on u.id = n.user_id
    where u.email = ${email} and n.title like ${like}`;
  return row.n as number;
}

test("phiếu chi: báo ký cho KTT và giám đốc, báo thủ quỹ khi đủ chữ ký, báo người đề nghị khi đã chi; nhắc hoàn ứng quá hạn", async ({ browser }) => {
  test.setTimeout(180_000);
  const employee = await apiAs("employee");
  const requestId = await createSubmittedExpense(employee, `Chi phí theo dõi chi tiền ${stamp}`);
  const contexts = new Map<string, APIRequestContext>();
  const as = async (email: string) => {
    if (!contexts.has(email)) contexts.set(email, await contextFor(email));
    return contexts.get(email)!;
  };
  for (let guard = 0; guard < 8; guard++) {
    const [row] = await sql`select status from requests where id = ${requestId}`;
    if (row.status !== "IN_REVIEW") break;
    const [next] = await sql`
      select a.id, u.email from approvals a join "user" u on u.id = a.approver_id
      join step_instances s on s.id = a.step_instance_id
      where a.request_id = ${requestId} and a.result = 'WAITING' and s.status = 'ACTIVE' order by a.created_at limit 1`;
    const [, error] = await callAction(await as(next.email), "approveRequest", { approvalId: next.id, password: PASSWORD });
    expect(error, next.email).toBeNull();
  }
  const [approved] = await sql`select status, code, payable_amount::text as payable from requests where id = ${requestId}`;
  expect(approved.status).toBe("APPROVED");
  const actors = (await sql`select distinct u.email from approvals a join "user" u on u.id = a.acted_by_id where a.request_id = ${requestId}`).map((r) => r.email);
  const preparer = await as(["ketoan@omniflow.local", "ketoan2@omniflow.local"].find((e) => !actors.includes(e))!);
  for (const invoice of await sql`select id from request_invoices where request_id = ${requestId} and voided_at is null and verified_at is null`) {
    expect((await callAction(preparer, "verifyInvoiceAction", { invoiceId: invoice.id, result: "VALID", note: "" }))[1]).toBeNull();
  }
  const [voucher, prepareError] = await callAction<{ id: string; code: string }>(preparer, "prepareVoucherAction", {
    requestId,
    method: "CASH",
    payeeType: "EMPLOYEE",
    payeeName: USERS.employee.name,
    payeeAddress: null,
    bankName: null,
    bankAccountNo: null,
    beneficiaryName: null,
    amount: approved.payable,
    description: `Chi ${approved.code}`,
    attachedDocuments: 1,
  });
  expect(prepareError).toBeNull();
  const code = voucher!.code;
  expect(await notified("ketoantruong@omniflow.local", `Phiếu chi ${code}%chờ ký duyệt%`)).toBe(1);
  expect(await notified(USERS.ceo.email, `Phiếu chi ${code}%chờ ký duyệt%`)).toBe(1);

  const ceoPage = await pageAs(browser, "ceo");
  await ceoPage.goto("/workspace/dashboard");
  await expect(ceoPage.getByTestId("inbox")).toContainText(`Phiếu chi ${code}`);
  await ceoPage.context().close();

  expect((await callAction(await as("ketoantruong@omniflow.local"), "signVoucherAction", { voucherId: voucher!.id, slot: "CHIEF", password: PASSWORD }))[1]).toBeNull();
  expect(await notified("thuquy@omniflow.local", `Phiếu chi ${code} đủ chữ ký%`)).toBe(0);
  expect((await callAction(await as(USERS.ceo.email), "signVoucherAction", { voucherId: voucher!.id, slot: "DIRECTOR", password: PASSWORD }))[1]).toBeNull();
  expect(await notified("thuquy@omniflow.local", `Phiếu chi ${code} đủ chữ ký%`)).toBe(1);

  const [inboxCounts] = await callAction<{ vouchers: number }>(await as("thuquy@omniflow.local"), "getMyInboxCounts");
  expect(inboxCounts!.vouchers).toBeGreaterThan(0);
  expect((await callAction(await as("thuquy@omniflow.local"), "confirmVoucherAction", { voucherId: voucher!.id, bankReference: null, password: PASSWORD }))[1]).toBeNull();
  expect(await notified(USERS.employee.email, `${approved.code}: đã chi tiền mặt%${code}%`)).toBe(1);

  const page = await pageAs(browser, "employee");
  await page.goto(`/workspace/requests/${requestId}`);
  const card = page.getByTestId("request-payment");
  await expect(card).toContainText("Đã chi đủ");
  await expect(card.getByRole("link", { name: code })).toHaveAttribute("href", `/workspace/finance/vouchers/${voucher!.id}`);
  await page.context().close();

  await sql`insert into advances (request_id, requester_id, amount, due_date) select id, requester_id, payable_amount, (now() at time zone 'Asia/Ho_Chi_Minh')::date - 3 from requests where id = ${requestId}`;
  try {
    runReminders();
    runReminders();
    expect(await notified(USERS.employee.email, `Tạm ứng ${approved.code}%quá hạn hoàn ứng%`)).toBe(1);
    expect(await notified("ketoantruong@omniflow.local", `Tạm ứng ${approved.code}%quá hạn hoàn ứng%`)).toBe(1);
  } finally {
    await sql.begin(async (tx) => {
      await tx`alter table advances disable trigger advances_no_delete`;
      await tx`delete from advances where request_id = ${requestId}`;
      await tx`alter table advances enable trigger advances_no_delete`;
    });
    await sql`delete from reminder_log where item_id = ${requestId}`;
  }
  for (const context of contexts.values()) await context.dispose();
});
