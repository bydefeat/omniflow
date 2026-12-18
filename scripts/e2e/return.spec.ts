import { expect, test } from "@playwright/test";

import {
  apiAs,
  callAction,
  clickUntilVisible,
  createSubmittedExpense,
  expenseDraft,
  openDialog,
  pageAs,
  putStoredObject,
  requestTypeId,
  sql,
  storedObjectExists,
  USERS,
  waitingApprovalId,
  addInvoice,
} from "./helpers";

const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test("người duyệt trả lại, người làm đơn bổ sung rồi trình lại, đơn tiếp tục tại bước đã trả lại", async ({ browser }) => {
  const employee = await apiAs("employee");
  const requestId = await createSubmittedExpense(employee, `Cần bổ sung ${Date.now()}`);
  expect((await callAction(await apiAs("itLead"), "approveRequest", { approvalId: await waitingApprovalId(requestId) }))[1]).toBeNull();

  try {
    await test.step("kế toán trả lại đơn", async () => {
      const page = await pageAs(browser, "accountant");
      await page.goto(`/workspace/approvals/${requestId}`);
      await openDialog(page.getByRole("button", { name: "Trả lại" }), page.getByRole("dialog"));
      await page.getByRole("dialog").getByRole("button", { name: "Trả lại" }).click();
      await expect(page.getByText("Vui lòng nêu lý do trả lại")).toBeVisible();
      await page.getByLabel("Lý do trả lại / nội dung cần bổ sung").fill("Thiếu hóa đơn VAT cho vé máy bay");
      await page.getByRole("dialog").getByRole("button", { name: "Trả lại" }).click();
      await expect(page).toHaveURL(/\/workspace\/approvals$/);
      await page.context().close();

      const [request] = await sql`select status from requests where id = ${requestId}`;
      expect(request.status).toBe("RETURNED");
      const [employeeRow] = await sql`select id from "user" where email = ${USERS.employee.email}`;
      const notices = await sql`
        select title from notifications where user_id = ${employeeRow.id} and type = 'REQUEST_RETURNED' and href like ${"%" + requestId}`;
      expect(notices[0].title).toContain("Thiếu hóa đơn VAT");
    });

    await test.step("người làm đơn bổ sung tệp, sửa lý do và gửi lại", async () => {
      const page = await pageAs(browser, "employee");
      await page.goto(`/workspace/requests/${requestId}`);
      await expect(page.getByText("Thiếu hóa đơn VAT cho vé máy bay").first()).toBeVisible();
      await expect(async () => {
        await page.getByRole("link", { name: "Sửa & trình lại" }).click();
        await expect(page).toHaveURL(new RegExp(`/workspace/requests/${requestId}/edit$`), { timeout: 3_000 });
      }).toPass({ timeout: 20_000 });
      await expect(page.getByText("Đơn bị trả lại ở bước").filter({ visible: true })).toBeVisible();

      await page.getByLabel("Lý do / giải trình").fill("Gặp khách hàng tại Đà Nẵng, đã bổ sung hóa đơn VAT");
      await page.locator('input[name="file"]').setInputFiles({ name: "hoa_don_vat.pdf", mimeType: "application/pdf", buffer: pdf });
      await expect(page.getByText("hoa_don_vat.pdf")).toBeVisible();
      await clickUntilVisible(page.getByRole("button", { name: "Gửi lại" }), page.getByRole("dialog"));
      await page.getByRole("dialog").getByRole("button", { name: "Trình lại" }).click();
      await expect(page).toHaveURL(/\/workspace\/requests$/);
      await page.context().close();

      const [request] = await sql`select status, reason from requests where id = ${requestId}`;
      expect(request).toEqual({ status: "IN_REVIEW", reason: "Gặp khách hàng tại Đà Nẵng, đã bổ sung hóa đơn VAT" });
      const rounds = await sql`select round, step_order, result from approvals where request_id = ${requestId} and result <> 'CANCELLED' order by created_at, id`;
      expect(rounds.map((r) => `${r.round}:${r.step_order}:${r.result}`)).toEqual(["1:1:APPROVED", "1:2:RETURNED", "2:2:WAITING", "2:2:WAITING"]);
      expect(await sql`select id from attachments where request_id = ${requestId}`).toHaveLength(1);
    });

    await test.step("kế toán duyệt nội dung đã bổ sung, đơn sang bước giám đốc tài chính", async () => {
      const [accountant] = await sql`select id from "user" where email = ${USERS.accountant.email}`;
      const [own] = await sql`select id from approvals where request_id = ${requestId} and result = 'WAITING' and approver_id = ${accountant.id}`;
      expect((await callAction(await apiAs("accountant"), "approveRequest", { approvalId: own.id }))[1]).toBeNull();
      const [next] = await sql`select step_name from approvals where request_id = ${requestId} and result = 'WAITING'`;
      expect(next.step_name).toBe("Giám đốc tài chính duyệt");
    });
  } finally {
    await callAction(employee, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" });
  }
});

test("đơn đang chờ bổ sung thì hủy được, gửi lại hai lần bị chặn", async () => {
  const employee = await apiAs("employee");
  const itLead = await apiAs("itLead");
  const requestId = await createSubmittedExpense(employee, `Hủy khi chờ bổ sung ${Date.now()}`);
  const [, returnError] = await callAction(itLead, "returnRequest", {
    approvalId: await waitingApprovalId(requestId),
    comment: "Ghi rõ mục đích chuyến đi",
  });
  expect(returnError).toBeNull();

  const [, resubmitError] = await callAction(employee, "resubmitRequest", { requestId });
  expect(resubmitError).toBeNull();
  const [, secondError] = await callAction(employee, "resubmitRequest", { requestId });
  expect(secondError?.code).toBe("CONFLICT");

  expect((await callAction(itLead, "returnRequest", { approvalId: await waitingApprovalId(requestId), comment: "Lần 2" }))[1]).toBeNull();
  expect((await callAction(employee, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" }))[1]).toBeNull();
  const [lead] = await sql`select id from "user" where email = ${USERS.itLead.email}`;
  const cancelled = await sql`
    select id from notifications where user_id = ${lead.id} and type = 'REQUEST_CANCELLED' and href like ${"%" + requestId}`;
  expect(cancelled).toHaveLength(1);
  const [request] = await sql`select status from requests where id = ${requestId}`;
  expect(request.status).toBe("CANCELLED");
  expect(await sql`select id from approvals where request_id = ${requestId} and result = 'WAITING'`).toHaveLength(0);
});

test("tệp đã gửi chỉ bị gỡ mềm khi bổ sung, phiên bản trước vẫn xem được", async ({ browser }) => {
  const employee = await apiAs("employee");
  const [created] = await callAction<{ id: string }>(employee, "createDraft", {
    ...expenseDraft(`Giữ bằng chứng ${Date.now()}`),
    requestTypeId: await requestTypeId("EXPENSE"),
  });
  const requestId = created!.id;
  await addInvoice(employee, requestId);
  const [owner] = await sql`select requester_id from requests where id = ${requestId}`;
  async function attach(fileName: string) {
    const key = crypto.randomUUID();
    await putStoredObject(key, pdf.toString());
    const [row] = await sql`
      insert into attachments (id, request_id, file_name, storage_key, mime_type, size_bytes, uploaded_by_id)
      values (${crypto.randomUUID()}, ${requestId}, ${fileName}, ${key}, 'application/pdf', ${pdf.length}, ${owner.requester_id})
      returning id, storage_key`;
    return row as { id: string; storage_key: string };
  }

  try {
    const submitted = await attach("bao_gia_cu.pdf");
    expect((await callAction(employee, "submitRequest", { requestId }))[1]).toBeNull();
    expect(
      (await callAction(await apiAs("itLead"), "returnRequest", {
        approvalId: await waitingApprovalId(requestId),
        comment: "Báo giá đã hết hạn",
      }))[1],
    ).toBeNull();
    const [revision] = await sql`select revision, reason, attachments from request_revisions where request_id = ${requestId}`;
    expect(revision.revision).toBe(1);
    expect(revision.attachments.map((a: { fileName: string }) => a.fileName)).toEqual(["bao_gia_cu.pdf"]);

    const fresh = await attach("bao_gia_moi_nham.pdf");
    expect((await callAction(employee, "deleteAttachment", { attachmentId: submitted.id }))[1]).toBeNull();
    expect((await callAction(employee, "deleteAttachment", { attachmentId: fresh.id }))[1]).toBeNull();
    const [kept] = await sql`select removed_at from attachments where id = ${submitted.id}`;
    expect(kept.removed_at).not.toBeNull();
    expect(await storedObjectExists(submitted.storage_key)).toBe(true);
    expect(await sql`select id from attachments where id = ${fresh.id}`).toHaveLength(0);
    expect(await storedObjectExists(fresh.storage_key)).toBe(false);
    expect((await callAction(employee, "deleteAttachment", { attachmentId: submitted.id }))[1]?.code).toBe("NOT_FOUND");

    const page = await pageAs(browser, "employee");
    await page.goto(`/workspace/requests/${requestId}/edit`);
    await expect(page.getByText("Đơn bị trả lại ở bước").filter({ visible: true })).toBeVisible();
    await expect(page.getByText("bao_gia_cu.pdf")).toHaveCount(0);
    expect((await callAction(employee, "resubmitRequest", { requestId }))[1]).toBeNull();
    await page.goto(`/workspace/requests/${requestId}`);
    await expect(page.getByText("Đã gỡ khi bổ sung")).toBeVisible();
    await clickUntilVisible(page.getByRole("button", { name: /Vòng 2 · gửi lại lúc/ }), page.getByRole("cell", { name: "Đã gỡ" }));
    const download = await page.request.get(`/api/files/${submitted.id}`);
    expect(download.status()).toBe(200);
    await page.context().close();
  } finally {
    await callAction(employee, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" });
  }
});
