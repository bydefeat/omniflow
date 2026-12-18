import { execFileSync } from "node:child_process";
import path from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { addAttachment, addInvoice, apiAs, callAction, clickUntilVisible, pageAs, requestTypeId, sql, USERS, type UserKey } from "./helpers";

const root = path.resolve(__dirname, "../..");
const PASSWORD = USERS.employee.password;
const cleanup: { context: APIRequestContext; requestId: string }[] = [];

type PreviewStep = { name: string; applies: boolean; reason: string | null; origin: string; mode: string };

async function userId(key: UserKey) {
  const [row] = await sql`select id from "user" where email = ${USERS[key].email}`;
  return row.id as string;
}

async function draft(context: APIRequestContext, code: string, values: Record<string, unknown>) {
  const [created, error] = await callAction<{ id: string }>(context, "createDraft", {
    reason: "Kiểm thử quy trình v2",
    formData: {},
    items: [],
    ...values,
    requestTypeId: await requestTypeId(code),
  });
  expect(error).toBeNull();
  cleanup.push({ context, requestId: created!.id });
  if (code === "ASSET_BUY") await addAttachment(created!.id);
  if (code === "PAYMENT" || code === "EXPENSE") await addInvoice(context, created!.id);
  return created!.id;
}

async function waiting(requestId: string) {
  return sql<{ id: string; approver_id: string; step_name: string; round: number }[]>`
    select id, approver_id, step_name, round from approvals
    where request_id = ${requestId} and result = 'WAITING' order by created_at, id`;
}

async function waitingFor(requestId: string, key: UserKey) {
  const id = await userId(key);
  const row = (await waiting(requestId)).find((r) => r.approver_id === id);
  expect(row, `${key} có lượt chờ duyệt`).toBeTruthy();
  return row!.id;
}

async function status(requestId: string) {
  const [row] = await sql`select status, round from requests where id = ${requestId}`;
  return row as { status: string; round: number };
}

test.afterAll(async () => {
  for (const { context, requestId } of cleanup) {
    await callAction(context, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" }).catch(() => null);
  }
});

test("KB1: xem trước lộ trình mua sắm 80 triệu có CEO, 20 triệu bỏ qua CEO", async ({ browser }) => {
  const employee = await apiAs("employee");
  const typeId = await requestTypeId("ASSET_BUY");
  const preview = async (unitPrice: number) => {
    const [data, error] = await callAction<{ steps: PreviewStep[]; problems: string[] }>(employee, "previewRoute", {
      requestTypeId: typeId,
      formData: { neededBy: "2026-12-30" },
      items: [{ quantity: 1, unitPrice }],
    });
    expect(error).toBeNull();
    return data!;
  };
  const big = await preview(80_000_000);
  expect(big.problems).toEqual([]);
  expect(big.steps.map((s) => [s.name, s.applies])).toEqual([
    ["Trưởng phòng duyệt", true],
    ["Kế toán kiểm tra", true],
    ["Giám đốc tài chính duyệt", true],
    ["Tổng giám đốc duyệt", true],
  ]);
  const small = await preview(20_000_000);
  const ceoStep = small.steps.find((s) => s.name === "Tổng giám đốc duyệt")!;
  expect(ceoStep.applies).toBe(false);
  expect(ceoStep.reason).toContain("50.000.000");

  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/requests/new");
  await page.getByLabel("Loại đơn").click();
  await page.getByTitle("Mua sắm thiết bị IT").click();
  await expect(page.getByText("Lộ trình phê duyệt (xem trước)")).toBeVisible();
  await expect(page.getByText("Trưởng phòng duyệt", { exact: true })).toBeVisible();
  await expect(page.getByText("Tổng giám đốc duyệt", { exact: true })).toBeVisible();
  let actionCalls = 0;
  page.on("request", (r) => {
    if (r.headers()["next-action"]) actionCalls++;
  });
  await page.waitForTimeout(2_000);
  expect(actionCalls).toBe(0);
  await page.context().close();
});

test("KB2 + KB4: trả lại thiếu báo giá, trình lại vòng 2 tiếp tục tại Kế toán; phó phòng duyệt thay", async ({ browser }) => {
  const employee = await apiAs("employee");
  const requestId = await draft(employee, "ASSET_BUY", {
    title: `Mua màn hình ${Date.now()}`,
    formData: { neededBy: "2026-12-30" },
    items: [{ name: "Màn hình 27 inch", unit: "Cái", quantity: "2", unitPrice: "7500000", vatRate: "KCT" }],
  });
  expect((await callAction(employee, "submitRequest", { requestId }))[1]).toBeNull();
  expect(await status(requestId)).toEqual({ status: "IN_REVIEW", round: 1 });

  const deputy = await apiAs("deputy");
  const leadApproval = await waitingFor(requestId, "itLead");
  expect((await callAction(deputy, "approveRequest", { approvalId: leadApproval }))[1]).toBeNull();
  const [byDeputy] = await sql`select acted_by_id, on_behalf_of_id from approvals where id = ${leadApproval}`;
  expect(byDeputy).toEqual({ acted_by_id: await userId("deputy"), on_behalf_of_id: await userId("itLead") });

  const accountantRows = await waiting(requestId);
  expect(new Set(accountantRows.map((r) => r.approver_id))).toEqual(
    new Set([await userId("accountant"), await userId("accountant2")]),
  );
  const accountant = await apiAs("accountant");
  const [, returnError] = await callAction(accountant, "returnRequest", {
    approvalId: await waitingFor(requestId, "accountant"),
    comment: "Thiếu báo giá",
  });
  expect(returnError).toBeNull();
  expect((await status(requestId)).status).toBe("RETURNED");
  expect(await waiting(requestId)).toHaveLength(0);

  const [, updateError] = await callAction(employee, "updateDraft", {
    id: requestId,
    title: "Mua màn hình (đã bổ sung báo giá)",
    reason: "Kiểm thử quy trình v2 — đã có báo giá",
    formData: { neededBy: "2026-12-30" },
    items: [{ name: "Màn hình 27 inch", unit: "Cái", quantity: "2", unitPrice: "7200000", vatRate: "KCT" }],
  });
  expect(updateError).toBeNull();
  expect((await callAction(employee, "resubmitRequest", { requestId }))[1]).toBeNull();
  expect(await status(requestId)).toEqual({ status: "IN_REVIEW", round: 2 });
  const round2 = await waiting(requestId);
  expect(round2.every((r) => r.round === 2 && r.step_name === "Kế toán kiểm tra")).toBe(true);
  const carried = await sql`select status, carried_from_id from step_instances where request_id = ${requestId} and round = 2 and step_order = 1`;
  expect(carried[0].status).toBe("APPROVED");
  expect(carried[0].carried_from_id).not.toBeNull();

  const page = await pageAs(browser, "accountant");
  await page.goto(`/workspace/approvals/${requestId}`);
  await expect(page.getByText("Lịch sử chỉnh sửa")).toBeVisible();
  await clickUntilVisible(
    page.getByRole("button", { name: /Vòng 2 · gửi lại lúc/ }),
    page.getByRole("cell", { name: "Dòng 1 · Đơn giá" }),
  );
  await expect(page.getByText(/Vòng 1: trả lại bởi Kế toán kiểm tra/)).toBeVisible();
  await page.context().close();

  expect((await callAction(accountant, "approveRequest", { approvalId: await waitingFor(requestId, "accountant") }))[1]).toBeNull();
  const cfo = await apiAs("cfo");
  expect((await callAction(cfo, "approveRequest", { approvalId: await waitingFor(requestId, "cfo") }))[1]).toBeNull();
  expect((await status(requestId)).status).toBe("APPROVED");

  const actions = await sql`select action from audit_logs where target_type = 'request' and target_id = ${requestId} order by created_at`;
  expect(actions.map((a) => a.action)).toEqual(
    expect.arrayContaining(["REQUEST_SUBMITTED", "REQUEST_APPROVED", "REQUEST_RETURNED", "REQUEST_RESUBMITTED"]),
  );
});

test("KB3: tờ trình tuyển dụng biểu quyết 2/3", async () => {
  const employee = await apiAs("employee");
  const requestId = await draft(employee, "RECRUIT", {
    title: `Tuyển 2 lập trình viên ${Date.now()}`,
    formData: { position: "Lập trình viên", headcount: 2 },
  });
  expect((await callAction(employee, "submitRequest", { requestId }))[1]).toBeNull();
  const lead = await apiAs("itLead");
  expect((await callAction(lead, "approveRequest", { approvalId: await waitingFor(requestId, "itLead") }))[1]).toBeNull();

  const votes = await waiting(requestId);
  expect(votes.map((v) => v.step_name)).toEqual(Array(votes.length).fill("Hội đồng tuyển dụng biểu quyết"));
  expect(new Set(votes.map((v) => v.approver_id))).toEqual(
    new Set([await userId("itLead"), await userId("cfo"), await userId("ceo")]),
  );
  const ceo = await apiAs("ceo");
  const [, rejectError] = await callAction(ceo, "rejectRequest", { approvalId: await waitingFor(requestId, "ceo"), comment: "Chưa cần" });
  expect(rejectError).toBeNull();
  expect((await status(requestId)).status).toBe("IN_REVIEW");
  expect((await callAction(lead, "approveRequest", { approvalId: await waitingFor(requestId, "itLead") }))[1]).toBeNull();
  expect((await status(requestId)).status).toBe("IN_REVIEW");
  const cfo = await apiAs("cfo");
  expect((await callAction(cfo, "approveRequest", { approvalId: await waitingFor(requestId, "cfo") }))[1]).toBeNull();
  expect((await status(requestId)).status).toBe("APPROVED");
});

test("KB8: quá hạn bước được leo thang lên cấp trên kèm thông báo; người làm đơn ký xác nhận", async () => {
  const employee = await apiAs("employee");
  const requestId = await draft(employee, "LEAVE", {
    title: `Nghỉ phép ${Date.now()}`,
    formData: { leaveKind: "Nghỉ phép năm", leaveDates: ["2026-12-28", "2026-12-29"] },
  });
  const [, unsigned] = await callAction(employee, "submitRequest", { requestId });
  expect(unsigned?.message).toContain("cam đoan");
  const [, wrong] = await callAction(employee, "submitRequest", { requestId, pledge: true, password: "sai-mat-khau" });
  expect(wrong).not.toBeNull();
  expect((await callAction(employee, "submitRequest", { requestId, pledge: true, password: PASSWORD }))[1]).toBeNull();
  const [revision] = await sql`select sha256, signed_at, signed_by_id from request_revisions where request_id = ${requestId}`;
  expect(revision.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(revision.signed_at).not.toBeNull();
  expect(revision.signed_by_id).toBe(await userId("employee"));

  const original = await waitingFor(requestId, "itLead");
  await sql`update approvals set created_at = now() - interval '14 days' where id = ${original}`;
  const output = execFileSync("npm", ["run", "--silent", "sla:remind"], { cwd: root, env: process.env, encoding: "utf8", shell: true });
  expect(output).toMatch(/leo thang [1-9]/);
  const [old] = await sql`select result from approvals where id = ${original}`;
  expect(old.result).toBe("ESCALATED");
  const [escalated] = await sql`select approver_id, escalated_from_id from approvals where request_id = ${requestId} and result = 'WAITING'`;
  expect(escalated).toEqual({ approver_id: await userId("ceo"), escalated_from_id: original });
  const notices = await sql`select type from notifications where href like ${`%${requestId}`} and type = 'APPROVAL_ESCALATED'`;
  expect(notices.length).toBeGreaterThan(0);
});

test("KB9: đề nghị thanh toán 35 triệu vượt hạn mức trưởng phòng tự thêm CFO; kế toán ký bằng mật khẩu", async () => {
  const employee = await apiAs("employee");
  const typeId = await requestTypeId("PAYMENT");
  const items = [{ name: "Thanh toán dịch vụ cloud", unit: "Tháng", quantity: "1", unitPrice: "35000000", vatRate: "KCT" }];
  const [preview] = await callAction<{ steps: PreviewStep[] }>(employee, "previewRoute", {
    requestTypeId: typeId,
    formData: { payee: "Công ty ABC" },
    items: items.map(({ quantity, unitPrice }) => ({ quantity, unitPrice })),
  });
  expect(preview!.steps.map((s) => s.origin)).toEqual(["CONFIG", "CONFIG", "LIMIT"]);
  expect(preview!.steps[2].reason).toContain("vượt hạn mức");

  const requestId = await draft(employee, "PAYMENT", { title: `Thanh toán cloud ${Date.now()}`, formData: { payee: "Công ty ABC" }, items });
  expect((await callAction(employee, "submitRequest", { requestId, pledge: true, password: PASSWORD }))[1]).toBeNull();
  const lead = await apiAs("itLead");
  expect((await callAction(lead, "approveRequest", { approvalId: await waitingFor(requestId, "itLead") }))[1]).toBeNull();
  const accountant = await apiAs("accountant");
  const accountantApproval = await waitingFor(requestId, "accountant");
  const [, missingPassword] = await callAction(accountant, "approveRequest", { approvalId: accountantApproval });
  expect(missingPassword).not.toBeNull();
  expect((await callAction(accountant, "approveRequest", { approvalId: accountantApproval, password: PASSWORD }))[1]).toBeNull();
  const [signed] = await sql`select content_hash, signed_at from approvals where id = ${accountantApproval}`;
  expect(signed.content_hash).toMatch(/^[0-9a-f]{64}$/);
  const cfoRows = await waiting(requestId);
  expect(cfoRows.map((r) => r.step_name)).toEqual([expect.stringContaining("vượt hạn mức")]);
  const cfo = await apiAs("cfo");
  expect((await callAction(cfo, "approveRequest", { approvalId: cfoRows[0].id }))[1]).toBeNull();
  expect((await status(requestId)).status).toBe("APPROVED");
});

test("rút đơn về nháp, hủy có lý do rồi nhân bản thành đơn mới", async () => {
  const employee = await apiAs("employee");
  const requestId = await draft(employee, "EXPENSE", {
    title: `Công tác ${Date.now()}`,
    formData: { destination: "Huế", tripDates: ["2026-12-20", "2026-12-21"] },
    items: [{ name: "Vé tàu", unit: "Vé", quantity: "2", unitPrice: "600000", vatRate: "KCT" }],
  });
  expect((await callAction(employee, "submitRequest", { requestId }))[1]).toBeNull();
  expect((await callAction(employee, "withdrawRequest", { requestId }))[1]).toBeNull();
  expect((await status(requestId)).status).toBe("DRAFT");
  expect((await callAction(employee, "submitRequest", { requestId }))[1]).toBeNull();
  const [, noReason] = await callAction(employee, "cancelRequest", { requestId, reason: " " });
  expect(noReason).not.toBeNull();
  expect((await callAction(employee, "cancelRequest", { requestId, reason: "Đổi kế hoạch" }))[1]).toBeNull();
  const [cancelled] = await sql`select status, cancel_reason from requests where id = ${requestId}`;
  expect(cancelled).toEqual({ status: "CANCELLED", cancel_reason: "Đổi kế hoạch" });
  const [clone, cloneError] = await callAction<{ id: string }>(employee, "cloneRequest", { requestId });
  expect(cloneError).toBeNull();
  cleanup.push({ context: employee, requestId: clone!.id });
  const [copy] = await sql`select status, cloned_from_id, title from requests where id = ${clone!.id}`;
  expect(copy.status).toBe("DRAFT");
  expect(copy.cloned_from_id).toBe(requestId);
  const [{ n }] = await sql`select count(*)::int as n from request_items where request_id = ${clone!.id}`;
  expect(n).toBe(1);
});

test("duyệt xong sinh giấy nghỉ phép, người duyệt ký số, văn thư cấp số ban hành thì đơn hoàn thành", async () => {
  const employee = await apiAs("employee");
  const requestId = await draft(employee, "LEAVE", {
    title: `Nghỉ phép ${Date.now()}`,
    formData: { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-01-04", "2027-01-05"], handover: await userId("deputy") },
  });
  expect((await callAction(employee, "submitRequest", { requestId, pledge: true, password: PASSWORD }))[1]).toBeNull();
  const lead = await apiAs("itLead");
  expect((await callAction(lead, "approveRequest", { approvalId: await waitingFor(requestId, "itLead") }))[1]).toBeNull();
  expect((await status(requestId)).status).toBe("APPROVED");

  const [doc] = await sql`
    select d.id, d.status, d.kind, d.signer_id, v.sha256
    from outgoing_documents d join document_versions v on v.document_id = d.id
    where d.request_id = ${requestId} order by v.version desc limit 1`;
  expect(doc.status).toBe("SIGNING");
  expect(doc.signer_id).toBe(await userId("itLead"));

  const [, signError] = await callAction(lead, "signOutgoing", { id: doc.id, pin: "123456", sha256: doc.sha256, accept: true });
  expect(signError).toBeNull();
  const [signed] = await sql`
    select d.status, v.sha256 from outgoing_documents d join document_versions v on v.document_id = d.id
    where d.id = ${doc.id} order by v.version desc limit 1`;
  expect(signed.status).toBe("SIGNED");

  const [register] = await sql`select id from document_registers where direction = 'OUT' order by year desc limit 1`;
  const clerk = await apiAs("clerk");
  const [, issueError] = await callAction(clerk, "issueOutgoing", { id: doc.id, registerId: register.id, sha256: signed.sha256, accept: true });
  expect(issueError).toBeNull();
  const [issued] = await sql`select status, symbol from outgoing_documents where id = ${doc.id}`;
  expect(issued.status).toBe("ISSUED");
  expect(issued.symbol).toMatch(/^\d+\/[A-ZĐ]+-OMF/);
  expect((await status(requestId)).status).toBe("COMPLETED");
  await sql`delete from leave_records where request_id = ${requestId}`;
});

test("trả lại rồi tăng số tiền thì phải duyệt lại từ đầu, không giữ bước đã duyệt", async () => {
  const employee = await apiAs("employee");
  const requestId = await draft(employee, "ASSET_BUY", {
    title: `Mua màn hình tăng giá ${Date.now()}`,
    formData: { neededBy: "2026-12-30" },
    items: [{ name: "Màn hình 27 inch", unit: "Cái", quantity: "2", unitPrice: "7500000", vatRate: "KCT" }],
  });
  expect((await callAction(employee, "submitRequest", { requestId }))[1]).toBeNull();
  const lead = await apiAs("itLead");
  expect((await callAction(lead, "approveRequest", { approvalId: await waitingFor(requestId, "itLead") }))[1]).toBeNull();
  const accountant = await apiAs("accountant");
  expect(
    (await callAction(accountant, "returnRequest", { approvalId: await waitingFor(requestId, "accountant"), comment: "Thiếu báo giá" }))[1],
  ).toBeNull();

  const [, updateError] = await callAction(employee, "updateDraft", {
    id: requestId,
    title: "Mua màn hình (giá mới cao hơn)",
    reason: "Kiểm thử quy trình v2",
    formData: { neededBy: "2026-12-30" },
    items: [{ name: "Màn hình 27 inch", unit: "Cái", quantity: "2", unitPrice: "9000000", vatRate: "KCT" }],
  });
  expect(updateError).toBeNull();
  expect((await callAction(employee, "resubmitRequest", { requestId }))[1]).toBeNull();
  const carried = await sql`select carried_from_id from step_instances where request_id = ${requestId} and round = 2 and carried_from_id is not null`;
  expect(carried).toHaveLength(0);
  expect(await waitingFor(requestId, "itLead")).toBeTruthy();
});
