import { expect, test } from "@playwright/test";

import { addInvoice, apiAs, callAction, clickUntilVisible, openDialog, pageAs, sql, waitingApprovalId } from "./helpers";

const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test("tạo đơn có hạng mục, lưu nháp, đính kèm, gửi và duyệt đủ 3 cấp", async ({ browser }) => {
  const title = `Công tác Đà Nẵng ${Date.now()}`;
  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/requests/new");

  await page.getByLabel("Loại đơn").click();
  await page.getByTitle("Thanh toán công tác").click();
  await page.getByLabel("Tiêu đề").fill(title);
  await page.getByLabel("Lý do / giải trình").fill("Gặp khách hàng tại Đà Nẵng");

  await test.step("lưu nháp khi dòng hạng mục còn trống", async () => {
    await clickUntilVisible(page.getByRole("button", { name: "Lưu nháp" }), page.getByText("Đã lưu nháp"));
    await expect(page).toHaveURL(/\/workspace\/requests\/[^/]+\/edit$/);
    await expect(page.getByText("Đã lưu nháp")).toHaveCount(0);
  });
  const requestId = page.url().split("/").at(-2)!;

  await test.step("nhập hạng mục có số thập phân và tổng tiền khớp server", async () => {
    await page.getByLabel("Nơi công tác").filter({ visible: true }).fill("Đà Nẵng");
    const start = page.getByPlaceholder("Ngày bắt đầu").filter({ visible: true });
    const end = page.getByPlaceholder("Ngày kết thúc").filter({ visible: true });
    await start.click();
    await start.fill("20/10/2026");
    await start.press("Enter");
    await end.fill("22/10/2026");
    await end.press("Enter");

    await page.getByRole("button", { name: "Thêm hạng mục" }).filter({ visible: true }).click();
    const row = page.locator("tbody tr").filter({ visible: true }).first();
    await row.locator("input").nth(0).fill("Vé máy bay");
    await row.locator("input").nth(1).fill("Vé");
    await row.locator("input").nth(2).fill("2,5");
    await page.getByRole("button", { name: "Lưu nháp" }).filter({ visible: true }).click();
    await expect(page.getByText("Hạng mục dòng 1: thiếu đơn giá")).toBeVisible();

    await row.locator("input").nth(3).fill("1500000.5");
    await row.locator("input").nth(3).blur();
    await expect(row.locator("input").nth(3)).not.toHaveValue("15.000.005");
    await row.locator("input").nth(3).fill("1.500.000");
    await row.locator("input").nth(3).blur();
    await expect(page.locator("tfoot").filter({ visible: true })).toContainText("3.750.000");

    await page.getByRole("button", { name: "Lưu nháp" }).filter({ visible: true }).click();
    await expect(page.getByText("Đã lưu nháp")).toBeVisible();
    const [saved] = await sql`select total_amount from requests where id = ${requestId}`;
    expect(saved.total_amount).toBe("3750000");
  });

  await test.step("đính kèm hóa đơn PDF", async () => {
    await page.locator('input[type="file"]').setInputFiles({ name: "hoa_don_vat.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(page.getByText("hoa_don_vat.pdf")).toBeVisible();
  });

  await test.step("khai báo hóa đơn GTGT ở trang tài chính", async () => {
    await expect(page.getByRole("link", { name: /Hóa đơn & tài chính/ })).toBeVisible();
    await addInvoice(await apiAs("employee"), requestId);
  });

  await test.step("gửi duyệt", async () => {
    await openDialog(page.getByRole("button", { name: "Gửi duyệt" }), page.getByRole("dialog"));
    await page.getByRole("dialog").getByRole("button", { name: "Gửi duyệt" }).click();
    await expect(page).toHaveURL(/\/workspace\/requests$/);
    await expect(page.getByText(title)).toBeVisible();
    const [row] = await sql`select status, snapshot from requests where id = ${requestId}`;
    expect(row.status).toBe("IN_REVIEW");
    expect(row.snapshot.steps).toHaveLength(3);
  });

  for (const approver of ["itLead", "accountant", "cfo"] as const) {
    await test.step(`${approver} phê duyệt`, async () => {
      const approverPage = await pageAs(browser, approver);
      await approverPage.goto(`/workspace/approvals/${requestId}`);
      await expect(approverPage.getByText("hoa_don_vat.pdf")).toBeVisible();
      await openDialog(approverPage.getByRole("button", { name: "Phê duyệt" }), approverPage.getByRole("dialog"));
      await approverPage.getByRole("button", { name: "Xác nhận duyệt" }).click();
      await expect(approverPage.getByRole("button", { name: "Phê duyệt" })).toHaveCount(0);
      await approverPage.context().close();
    });
  }

  await page.goto(`/workspace/requests/${requestId}`);
  await expect(page.getByText("Đã duyệt").first()).toBeVisible();
  const [done] = await sql`select status from requests where id = ${requestId}`;
  expect(done.status).toBe("APPROVED");
});

test("sửa cấu hình loại đơn không làm thay đổi đơn đang chờ duyệt", async ({ browser }) => {
  const employee = await apiAs("employee");
  const admin = await apiAs("admin");
  const [type] = await sql`select id, form_schema, has_line_items, description from request_types where code = 'EXPENSE'`;
  const [draft] = await callAction<{ id: string }>(employee, "createDraft", {
    title: `Snapshot ${Date.now()}`,
    reason: "Kiểm tra bản chụp cấu hình",
    formData: { destination: "Huế", tripDates: ["2026-11-01", "2026-11-02"] },
    items: [{ name: "Khách sạn", unit: "Đêm", quantity: "1", unitPrice: "800000", vatRate: "KCT" }],
    requestTypeId: type.id,
  });
  await addInvoice(employee, draft!.id);
  expect((await callAction(employee, "submitRequest", { requestId: draft!.id }))[1]).toBeNull();
  const originalSteps = await currentSteps(type.id);

  try {
    const [, formError] = await callAction(admin, "saveFormSchema", {
      requestTypeId: type.id,
      fields: [{ key: "city", label: "Thành phố", type: "text", required: true }],
    });
    expect(formError).toBeNull();
    const [, typeError] = await callAction(admin, "updateRequestType", {
      id: type.id,
      code: "EXPENSE",
      name: "Thanh toán công tác",
      description: null,
      slaHours: 48,
      hasLineItems: false,
    });
    expect(typeError).toBeNull();

    const [, stepsError] = await callAction(admin, "saveApprovalSteps", {
      requestTypeId: type.id,
      steps: [{ name: "Chỉ CEO duyệt", mode: "ANY", assignees: [{ kind: "ROLE", role: "ceo" }] }],
    });
    expect(stepsError).toBeNull();

    const approverPage = await pageAs(browser, "itLead");
    await approverPage.goto(`/workspace/approvals/${draft!.id}`);
    await expect(approverPage.getByText("Nơi công tác")).toBeVisible();
    await expect(approverPage.getByText("Huế", { exact: true })).toBeVisible();
    await expect(approverPage.getByText("Khách sạn")).toBeVisible();
    await expect(approverPage.getByText("Thành phố")).toHaveCount(0);
    await approverPage.context().close();

    const approvalId = await waitingApprovalId(draft!.id);
    expect((await callAction(await apiAs("itLead"), "approveRequest", { approvalId }))[1]).toBeNull();
    const [next] = await sql`select step_name from approvals where request_id = ${draft!.id} and result = 'WAITING'`;
    expect(next.step_name).toBe("Kế toán kiểm tra chứng từ");
  } finally {
    await sql`update request_types set form_schema = ${sql.json(type.form_schema)}, has_line_items = ${type.has_line_items}, description = ${type.description} where id = ${type.id}`;
    expect((await callAction(admin, "saveApprovalSteps", { requestTypeId: type.id, steps: originalSteps }))[1]).toBeNull();
    await callAction(employee, "cancelRequest", { requestId: draft!.id, reason: "Dọn dữ liệu kiểm thử" });
  }
});

async function currentSteps(typeId: string) {
  const steps = await sql`
    select s.id, s.name, s.mode, s.quorum, s.condition, s.return_target, s.resume_from, s.requires_signature,
      s.signer_title, s.sla_hours, s.escalate_after_hours
    from approval_steps s where s.request_type_id = ${typeId} order by s.step_order`;
  const assignees = await sql`
    select step_id, kind, role, user_id, required from approval_step_assignees
    where step_id in ${sql(steps.map((s) => s.id))} order by sort_order`;
  return steps.map((s) => ({
    name: s.name,
    mode: s.mode,
    quorum: s.quorum,
    condition: s.condition,
    returnTarget: s.return_target,
    resumeFrom: s.resume_from,
    requiresSignature: s.requires_signature,
    signerTitle: s.signer_title,
    slaHours: s.sla_hours,
    escalateAfterHours: s.escalate_after_hours,
    assignees: assignees
      .filter((a) => a.step_id === s.id)
      .map((a) => ({ kind: a.kind, role: a.role, userId: a.user_id, required: a.required })),
  }));
}
