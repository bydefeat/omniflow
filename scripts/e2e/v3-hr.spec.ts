import { type APIRequestContext, expect, test } from "@playwright/test";

import { addWorkingHours } from "../../src/shared/libs/work-calendar.lib";
import { apiAs, callAction, pageAs, requestTypeId, sql, USERS, type UserKey } from "./helpers";

const PASSWORD = USERS.employee.password;
const created: { context: APIRequestContext; requestId: string }[] = [];
const manualDelegations: string[] = [];

async function userId(key: UserKey) {
  const [row] = await sql`select id from "user" where email = ${USERS[key].email}`;
  return row.id as string;
}

async function draft(context: APIRequestContext, code: string, title: string, formData: Record<string, unknown>) {
  const [row, error] = await callAction<{ id: string }>(context, "createDraft", {
    title: `${title} ${Date.now()}`,
    reason: "Kiểm thử nghiệp vụ nhân sự v3",
    formData,
    items: [],
    requestTypeId: await requestTypeId(code),
  });
  expect(error).toBeNull();
  created.push({ context, requestId: row!.id });
  return row!.id;
}

async function leave(context: APIRequestContext, formData: Record<string, unknown>) {
  const requestId = await draft(context, "LEAVE", "Nghỉ phép", formData);
  const [, error] = await callAction(context, "submitRequest", { requestId, pledge: true, password: PASSWORD });
  return { requestId, error };
}

async function overtime(context: APIRequestContext, date: string, from: string, to: string) {
  const requestId = await draft(context, "OVERTIME", "Làm thêm giờ", { overtimeDate: date, overtimeFrom: from, overtimeTo: to });
  const [, error] = await callAction(context, "submitRequest", { requestId });
  return { requestId, error };
}

async function approveAll(requestId: string, key: UserKey) {
  const context = await apiAs(key);
  const approver = await userId(key);
  for (;;) {
    const [row] = await sql`select id from approvals where request_id = ${requestId} and result = 'WAITING' and approver_id = ${approver}`;
    if (!row) return;
    expect((await callAction(context, "approveRequest", { approvalId: row.id }))[1]).toBeNull();
  }
}

async function record(requestId: string) {
  const [row] = await sql`
    select status, days::float8 as days, annual, delegation_id, cancel_requested_at, cancel_reason
    from leave_records where request_id = ${requestId}`;
  return row as
    | { status: string; days: number; annual: boolean; delegation_id: string | null; cancel_requested_at: Date | null; cancel_reason: string | null }
    | undefined;
}

async function usedDays(key: UserKey, year: number) {
  const [row] = await sql`
    select coalesce(sum(days) filter (where status = 'APPROVED'), 0)::float8 as used
    from leave_records where user_id = ${await userId(key)} and year = ${year} and annual`;
  return row.used as number;
}

test.afterAll(async () => {
  for (const { context, requestId } of created.reverse()) {
    const [row] = await sql`select status from requests where id = ${requestId}`;
    if (row?.status === "COMPLETED") {
      await sql`delete from leave_records where request_id = ${requestId}`;
    } else if (row?.status === "APPROVED") {
      await callAction(context, "cancelApprovedLeave", { requestId, reason: "Dọn dữ liệu kiểm thử" }).catch(() => null);
    } else {
      await callAction(context, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" }).catch(() => null);
    }
    await callAction(context, "deleteDraft", { requestId }).catch(() => null);
  }
  if (manualDelegations.length) await sql`update delegations set status = 'CANCELLED' where id in ${sql(manualDelegations)}`;
});

test("phép năm: chặn vượt số dư, trùng lịch, nghỉ kết hôn quá 3 ngày; duyệt thì trừ, hủy thì hoàn", async () => {
  const employee = await apiAs("employee");
  const deputy = await userId("deputy");

  const tooLong = await leave(employee, { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-03-01", "2027-04-30"] });
  expect(tooLong.error?.message).toContain("Không đủ ngày phép năm");

  const marriage = await leave(employee, {
    leaveKind: "Nghỉ việc riêng có lương - bản thân kết hôn",
    leaveDates: ["2027-03-15", "2027-03-18"],
  });
  expect(marriage.error?.message).toContain("tối đa 3 ngày");

  const usedBefore = await usedDays("employee", 2027);
  const annual = await leave(employee, { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-03-01", "2027-03-05"], handover: deputy });
  expect(annual.error).toBeNull();
  expect(await record(annual.requestId)).toMatchObject({ status: "PENDING", days: 5, annual: true });

  const clash = await leave(employee, { leaveKind: "Nghỉ ốm", leaveDates: ["2027-03-05", "2027-03-08"] });
  expect(clash.error?.message).toContain("Trùng thời gian");

  await approveAll(annual.requestId, "itLead");
  const [request] = await sql`select status from requests where id = ${annual.requestId}`;
  expect(request.status).toBe("APPROVED");
  expect(await record(annual.requestId)).toMatchObject({ status: "APPROVED", days: 5, delegation_id: null });
  expect(await usedDays("employee", 2027)).toBe(usedBefore + 5);

  const [doc] = await sql`select content from outgoing_documents where request_id = ${annual.requestId}`;
  expect(doc.content.leave).toMatchObject({ days: 5, handover: USERS.deputy.name });

  const [, cancelError] = await callAction(employee, "cancelApprovedLeave", { requestId: annual.requestId, reason: "Đổi lịch" });
  expect(cancelError).toBeNull();
  const [cancelled] = await sql`select status from requests where id = ${annual.requestId}`;
  expect(cancelled.status).toBe("CANCELLED");
  const [permit] = await sql`select status from outgoing_documents where request_id = ${annual.requestId}`;
  expect(permit.status).toBe("CANCELLED");
  expect(await record(annual.requestId)).toBeUndefined();
  expect(await usedDays("employee", 2027)).toBe(usedBefore);
});

test("nghỉ nửa ngày: đếm 0,5 ngày, trùng lịch theo buổi, giấy nghỉ phép ghi buổi", async () => {
  const employee = await apiAs("employee");
  const usedBefore = await usedDays("employee", 2027);
  const annual = await leave(employee, { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-04-05", "2027-04-06"], leaveEndHalf: "Buổi sáng" });
  expect(annual.error).toBeNull();
  expect(await record(annual.requestId)).toMatchObject({ status: "PENDING", days: 1.5 });

  const afternoon = await leave(employee, { leaveKind: "Nghỉ ốm", leaveDates: ["2027-04-06", "2027-04-06"], leaveStartHalf: "Buổi chiều" });
  expect(afternoon.error).toBeNull();
  expect(await record(afternoon.requestId)).toMatchObject({ days: 0.5 });
  const wholeDay = await leave(employee, { leaveKind: "Nghỉ ốm", leaveDates: ["2027-04-06", "2027-04-06"] });
  expect(wholeDay.error?.message).toContain("Trùng thời gian");
  const impossible = await leave(employee, {
    leaveKind: "Nghỉ ốm",
    leaveDates: ["2027-04-07", "2027-04-07"],
    leaveStartHalf: "Buổi chiều",
    leaveEndHalf: "Buổi sáng",
  });
  expect(impossible.error?.message).toContain("vừa bắt đầu từ buổi chiều");

  await approveAll(annual.requestId, "itLead");
  expect(await usedDays("employee", 2027)).toBe(usedBefore + 1.5);
  const [doc] = await sql`select content from outgoing_documents where request_id = ${annual.requestId}`;
  expect(doc.content.leave).toMatchObject({ days: 1.5, period: "từ ngày 05/04/2027 đến hết buổi sáng ngày 06/04/2027" });
  expect((await callAction(employee, "cancelApprovedLeave", { requestId: annual.requestId, reason: "Dọn kiểm thử" }))[1]).toBeNull();
  expect(await usedDays("employee", 2027)).toBe(usedBefore);
});

test("hủy kỳ nghỉ đã cấp giấy: người đề xuất xin hủy, người duyệt cuối xác nhận thì thu hồi giấy và hoàn phép", async ({ browser }) => {
  const employee = await apiAs("employee");
  const lead = await apiAs("itLead");
  const usedBefore = await usedDays("employee", 2027);
  const annual = await leave(employee, { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-04-12", "2027-04-13"], leaveStartHalf: "Buổi chiều" });
  expect(annual.error).toBeNull();
  const { requestId } = annual;
  await approveAll(requestId, "itLead");
  const [doc] = await sql`
    select d.id, v.sha256 from outgoing_documents d join document_versions v on v.document_id = d.id
    where d.request_id = ${requestId} order by v.version desc limit 1`;
  expect((await callAction(lead, "signOutgoing", { id: doc.id, pin: "123456", sha256: doc.sha256, accept: true }))[1]).toBeNull();
  const [signed] = await sql`select v.sha256 from document_versions v where v.document_id = ${doc.id} order by v.version desc limit 1`;
  const [register] = await sql`select id from document_registers where direction = 'OUT' order by year desc limit 1`;
  const clerk = await apiAs("clerk");
  expect((await callAction(clerk, "issueOutgoing", { id: doc.id, registerId: register.id, sha256: signed.sha256, accept: true }))[1]).toBeNull();
  const [completed] = await sql`select status from requests where id = ${requestId}`;
  expect(completed.status).toBe("COMPLETED");
  expect(await usedDays("employee", 2027)).toBe(usedBefore + 1.5);

  const owner = await pageAs(browser, "employee");
  await owner.goto(`/workspace/requests/${requestId}`);
  await expect(owner.getByRole("button", { name: "Xin hủy kỳ nghỉ" })).toBeVisible();
  await expect(owner.getByText("1,5 ngày làm việc, từ chiều ngày 12/04/2027 đến hết ngày 13/04/2027")).toBeVisible();
  await owner.context().close();

  const [, selfCancel] = await callAction(employee, "cancelApprovedLeave", { requestId, reason: "Đổi lịch" });
  expect(selfCancel?.message).toContain("đã được duyệt");
  expect((await callAction(employee, "requestLeaveCancellation", { requestId, reason: "Đổi lịch công tác" }))[1]).toBeNull();
  expect(await record(requestId)).toMatchObject({ cancel_reason: "Đổi lịch công tác" });
  const [ask] = await sql`select title from notifications where user_id = ${await userId("itLead")} and title like ${"%xin hủy kỳ nghỉ%"} order by created_at desc limit 1`;
  expect(ask.title).toContain("chiều ngày 12/04/2027");
  const [, twice] = await callAction(employee, "requestLeaveCancellation", { requestId, reason: "Lần nữa" });
  expect(twice?.message).toContain("đang chờ xác nhận");

  const deputy = await apiAs("deputy");
  const [, forbidden] = await callAction(deputy, "decideLeaveCancellation", { requestId, accept: true });
  expect(forbidden?.code).toBe("FORBIDDEN");
  expect((await callAction(lead, "decideLeaveCancellation", { requestId, accept: false, comment: "Dự án cần bạn" }))[1]).toBeNull();
  expect(await record(requestId)).toMatchObject({ cancel_requested_at: null, cancel_reason: null });

  expect((await callAction(employee, "requestLeaveCancellation", { requestId, reason: "Ốm, đổi sang nghỉ ốm" }))[1]).toBeNull();
  const confirmer = await pageAs(browser, "itLead");
  await confirmer.goto(`/workspace/approvals/${requestId}`);
  await expect(confirmer.getByText(/đã xin hủy kỳ nghỉ lúc/)).toBeVisible();
  await confirmer.getByRole("button", { name: "Đồng ý hủy kỳ nghỉ" }).click();
  await confirmer.getByRole("button", { name: "Đồng ý hủy", exact: true }).click();
  await expect(confirmer.getByText("Đã hủy kỳ nghỉ, giấy nghỉ phép đã được thu hồi")).toBeVisible();
  await confirmer.context().close();
  const [cancelled] = await sql`select status, cancel_reason from requests where id = ${requestId}`;
  expect(cancelled).toEqual({ status: "CANCELLED", cancel_reason: "Ốm, đổi sang nghỉ ốm" });
  const [recalled] = await sql`select status, recall_reason, recalled_by_id from outgoing_documents where id = ${doc.id}`;
  expect(recalled.status).toBe("RECALLED");
  expect(recalled.recall_reason).toContain("Ốm, đổi sang nghỉ ốm");
  expect(recalled.recalled_by_id).toBe(await userId("itLead"));
  expect(await record(requestId)).toBeUndefined();
  expect(await usedDays("employee", 2027)).toBe(usedBefore);
  const [audit] = await sql`select count(*)::int as n from audit_logs where target_id = ${requestId} and action like 'LEAVE_CANCEL_%'`;
  expect(audit.n).toBe(4);
});

test("trưởng phòng nghỉ phép: duyệt xong tự ủy quyền cho người nhận bàn giao, hủy nghỉ thì hủy ủy quyền, trùng thì báo", async () => {
  const lead = await apiAs("itLead");
  const leadId = await userId("itLead");
  const deputy = await userId("deputy");

  const first = await leave(lead, { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-03-22", "2027-03-23"], handover: deputy });
  expect(first.error).toBeNull();
  await approveAll(first.requestId, "ceo");
  const { delegation_id } = (await record(first.requestId))!;
  expect(delegation_id).not.toBeNull();
  const [delegation] = await sql`select delegator_id, delegate_id, status, starts_at, ends_at from delegations where id = ${delegation_id}`;
  expect(delegation).toMatchObject({ delegator_id: leadId, delegate_id: deputy, status: "ACTIVE" });
  expect(new Date(delegation.starts_at).toISOString()).toBe("2027-03-21T17:00:00.000Z");
  expect(new Date(delegation.ends_at).toISOString()).toBe("2027-03-23T17:00:00.000Z");
  const [notice] = await sql`select title from notifications where user_id = ${deputy} and title like ${"Bạn được ủy quyền duyệt thay%"} order by created_at desc limit 1`;
  expect(notice.title).toContain("22/03/2027");

  expect((await callAction(lead, "cancelApprovedLeave", { requestId: first.requestId, reason: "Hoãn" }))[1]).toBeNull();
  const [after] = await sql`select status from delegations where id = ${delegation_id}`;
  expect(after.status).toBe("CANCELLED");

  const [manual] = await sql`
    insert into delegations (id, delegator_id, delegate_id, starts_at, ends_at, reason)
    values (gen_random_uuid()::text, ${leadId}, ${await userId("cfo")}, '2027-03-29T00:00:00+07', '2027-04-03T00:00:00+07', 'E2E trùng lịch')
    returning id`;
  manualDelegations.push(manual.id);
  const second = await leave(lead, { leaveKind: "Nghỉ phép năm", leaveDates: ["2027-03-30", "2027-03-30"], handover: deputy });
  expect(second.error).toBeNull();
  await approveAll(second.requestId, "ceo");
  expect(await record(second.requestId)).toMatchObject({ status: "APPROVED", delegation_id: null });
  const [conflict] = await sql`select title from notifications where user_id = ${leadId} and title like ${"%trùng thời gian nghỉ%"} order by created_at desc limit 1`;
  expect(conflict).toBeTruthy();
});

test("làm thêm giờ: trần 4 giờ ngày thường, 12 giờ ngày nghỉ, 40 giờ/tháng; lộ trình quản lý rồi trưởng phòng", async () => {
  const employee = await apiAs("employee");
  const weekday = await overtime(employee, "2027-03-02", "17:30", "21:30");
  expect(weekday.error).toBeNull();
  const steps = await sql`select name, status from step_instances where request_id = ${weekday.requestId} order by step_order`;
  expect(steps.map((s) => s.name)).toEqual(["Quản lý trực tiếp duyệt", "Trưởng phòng duyệt"]);

  expect((await overtime(employee, "2027-03-02", "21:30", "22:00")).error?.message).toContain("4 giờ/ngày");
  expect((await overtime(employee, "2027-03-20", "08:00", "20:30")).error?.message).toContain("12 giờ/ngày");
  expect((await overtime(employee, "2027-03-03", "20:00", "19:00")).error?.message).toContain("sau giờ bắt đầu");

  for (const date of ["2027-03-06", "2027-03-07", "2027-03-13"]) {
    expect((await overtime(employee, date, "08:00", "20:00")).error).toBeNull();
  }
  expect((await overtime(employee, "2027-03-10", "18:00", "19:00")).error?.message).toContain("40 giờ làm thêm/tháng");
});

test("hạn xử lý tính theo giờ làm việc, bỏ cuối tuần và ngày lễ", async () => {
  const employee = await apiAs("employee");
  const { requestId, error } = await overtime(employee, "2027-04-07", "17:30", "19:30");
  expect(error).toBeNull();
  const [approval] = await sql`select created_at, due_at from approvals where request_id = ${requestId} and result = 'WAITING'`;
  const holidays = new Set((await sql`select date::text as date from holidays`).map((h) => h.date as string));
  const expected = addWorkingHours(new Date(approval.created_at), 16, holidays);
  expect(Math.abs(new Date(approval.due_at).getTime() - expected.getTime())).toBeLessThan(5_000);
  expect(new Date(approval.due_at).getTime() - new Date(approval.created_at).getTime()).toBeGreaterThanOrEqual(16 * 3_600_000);
});

test("giao diện: số dư phép trên biểu mẫu, tổng quan và trang quản trị", async ({ browser }) => {
  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/dashboard");
  await expect(page.getByText(/Ngày phép năm \d{4}/)).toBeVisible();
  await page.goto("/workspace/requests/new");
  await page.getByLabel("Loại đơn").click();
  await page.getByTitle("Nghỉ phép", { exact: true }).click();
  await expect(page.getByText(/Còn -?\d+(,5)? ngày phép năm \d{4}/)).toBeVisible();
  await expect(page.getByLabel("Người nhận bàn giao")).toBeVisible();
  await expect(page.getByLabel("Ngày cuối nghỉ đến hết")).toBeVisible();
  await page.context().close();

  const admin = await pageAs(browser, "admin");
  await admin.goto("/administrator/leave?year=2026");
  await expect(admin.getByRole("heading", { name: "Nghỉ phép & ngày lễ" })).toBeVisible();
  await expect(admin.getByText(USERS.employee.name)).toBeVisible();
  await admin.getByRole("tab", { name: "Ngày nghỉ lễ" }).click();
  await expect(admin.getByText("Ngày Quốc tế Lao động")).toBeVisible();
  await admin.context().close();
});

test("rút ngắn kỳ nghỉ đã duyệt: hoàn lại ngày phép bỏ, ủy quyền kết thúc sớm, chặn ngày không hợp lệ", async () => {
  const employee = await apiAs("employee");
  const deputy = await userId("deputy");
  const usedBefore = await usedDays("employee", 2027);
  const annual = await leave(employee, {
    leaveKind: "Nghỉ phép năm",
    leaveDates: ["2027-05-10", "2027-05-14"],
    leaveEndHalf: "Buổi sáng",
    handover: deputy,
  });
  expect(annual.error).toBeNull();
  await approveAll(annual.requestId, "itLead");
  const [approved] = await sql`select status from requests where id = ${annual.requestId}`;
  expect(approved.status).toBe("APPROVED");
  expect(await record(annual.requestId)).toMatchObject({ status: "APPROVED", days: 4.5 });
  expect(await usedDays("employee", 2027)).toBe(usedBefore + 4.5);

  const tooLate = await callAction(employee, "shortenApprovedLeave", { requestId: annual.requestId, endDate: "2027-05-14", reason: "Về sớm" });
  expect(tooLate[1]?.message).toContain("trước ngày kết thúc hiện tại");
  const beforeStart = await callAction(employee, "shortenApprovedLeave", { requestId: annual.requestId, endDate: "2027-05-07", reason: "Về sớm" });
  expect(beforeStart[1]?.message).toContain("ngày bắt đầu");
  const stranger = await callAction(await apiAs("deputy"), "shortenApprovedLeave", { requestId: annual.requestId, endDate: "2027-05-11", reason: "x" });
  expect(stranger[1]?.code).toBe("NOT_FOUND");

  const [result, error] = await callAction<{ days: number; restored: number }>(employee, "shortenApprovedLeave", {
    requestId: annual.requestId,
    endDate: "2027-05-11",
    reason: "Xong việc gia đình sớm",
  });
  expect(error).toBeNull();
  expect(result).toEqual({ days: 2, restored: 2.5 });
  expect(await record(annual.requestId)).toMatchObject({ status: "APPROVED", days: 2 });
  expect(await usedDays("employee", 2027)).toBe(usedBefore + 2);
  const [row] = await sql`select end_date::text as end_date, ends_morning from leave_records where request_id = ${annual.requestId}`;
  expect(row).toMatchObject({ end_date: "2027-05-11", ends_morning: false });
  const [audit] = await sql`select count(*)::int as n from audit_logs where target_id = ${annual.requestId} and action = 'LEAVE_SHORTENED'`;
  expect(audit.n).toBe(1);
});

test("thâm niên tính từ mốc riêng: quản trị nhập, cộng thêm ngày phép theo 5 năm", async ({ browser }) => {
  const employeeId = await userId("employee");
  const [person] = await sql`select hired_on::text as hired_on, seniority_from from "user" where id = ${employeeId}`;
  const [balance] = await sql`select * from leave_balances where user_id = ${employeeId} and year = 2026`;
  const admin = await apiAs("admin");
  try {
    const [, error] = await callAction(admin, "saveLeaveBalance", {
      userId: employeeId,
      year: 2026,
      hiredOn: "2026-01-05",
      seniorityFrom: "2010-01-01",
      carriedDays: 0,
      adjustment: 0,
    });
    expect(error).toBeNull();
    const [saved] = await sql`select seniority_from::text as seniority_from from "user" where id = ${employeeId}`;
    expect(saved.seniority_from).toBe("2010-01-01");
    const page = await pageAs(browser, "admin");
    await page.goto("/administrator/leave?year=2026");
    const line = page.getByRole("row").filter({ hasText: USERS.employee.name });
    await expect(line).toContainText("01/01/2010");
    await expect(line.getByRole("cell").nth(3)).toHaveText("15");
    await page.context().close();
  } finally {
    await sql`update "user" set hired_on = ${person.hired_on}, seniority_from = ${person.seniority_from} where id = ${employeeId}`;
    if (balance) {
      await sql`update leave_balances set ${sql(balance, "entitled_days", "carried_days", "adjustment", "note")} where user_id = ${employeeId} and year = 2026`;
    } else {
      await sql`delete from leave_balances where user_id = ${employeeId} and year = 2026`;
    }
  }
});
