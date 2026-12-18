import { type APIRequestContext, expect, request as playwrightRequest, test } from "@playwright/test";

import {
  addAttachment,
  addInvoice,
  apiAs,
  BASE_URL,
  callAction,
  clickUntilVisible,
  createSubmittedExpense,
  pageAs,
  requestTypeId,
  signIn,
  sql,
  USERS,
} from "./helpers";

const PASSWORD = USERS.employee.password;
const PIN = "123456";
const contexts = new Map<string, APIRequestContext>();

async function as(email: string) {
  if (!contexts.has(email)) {
    const context = await playwrightRequest.newContext({ baseURL: BASE_URL });
    await signIn(context, email, PASSWORD);
    contexts.set(email, context);
  }
  return contexts.get(email)!;
}

test.afterAll(async () => {
  for (const context of contexts.values()) await context.dispose();
});

async function approveAll(requestId: string) {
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
  return approved as { status: string; code: string; payable: string };
}

async function preparerFor(requestId: string) {
  const actors = (await sql`select distinct u.email from approvals a join "user" u on u.id = a.acted_by_id where a.request_id = ${requestId}`).map((r) => r.email);
  const preparer = await as(["ketoan@omniflow.local", "ketoan2@omniflow.local"].find((e) => !actors.includes(e))!);
  for (const invoice of await sql`select id from request_invoices where request_id = ${requestId} and voided_at is null and verified_at is null`) {
    expect((await callAction(preparer, "verifyInvoiceAction", { invoiceId: invoice.id, result: "VALID", note: "" }))[1]).toBeNull();
  }
  return preparer;
}

const voucherBase = { payeeAddress: null, bankName: null, bankAccountNo: null, beneficiaryName: null, attachedDocuments: 1 };

test("phiếu chi có định khoản mặc định, sửa trước khi ký, khóa khi ký; Giám đốc ký bằng PIN chứng thư, KTT chưa có chứng thư ký bằng mật khẩu", async ({ browser }) => {
  const requestId = await createSubmittedExpense(await apiAs("employee"), `Định khoản ${Date.now()}`);
  const approved = await approveAll(requestId);
  const preparer = await preparerFor(requestId);

  const [voucher, prepareError] = await callAction<{ id: string; code: string }>(preparer, "prepareVoucherAction", {
    ...voucherBase,
    requestId,
    method: "CASH",
    payeeType: "EMPLOYEE",
    payeeName: USERS.employee.name,
    amount: approved.payable,
    description: `Chi ${approved.code}`,
  });
  expect(prepareError).toBeNull();
  const [stored] = await sql`select postings, accounting_regime from payment_vouchers where id = ${voucher!.id}`;
  expect(stored.postings).toEqual([
    { side: "DEBIT", account: stored.accounting_regime === "TT133" ? "6422" : "642", amount: approved.payable },
    { side: "CREDIT", account: "1111", amount: approved.payable },
  ]);

  const [, wrongAccount] = await callAction(preparer, "updateVoucherPostingsAction", {
    voucherId: voucher!.id,
    postings: [
      { side: "DEBIT", account: "642", amount: approved.payable },
      { side: "CREDIT", account: "1121", amount: approved.payable },
    ],
  });
  expect(wrongAccount!.message).toContain("111x");
  const [, unbalanced] = await callAction(preparer, "updateVoucherPostingsAction", {
    voucherId: voucher!.id,
    postings: [
      { side: "DEBIT", account: "642", amount: "1" },
      { side: "CREDIT", account: "1111", amount: approved.payable },
    ],
  });
  expect(unbalanced!.message).toContain("Tổng Nợ");
  const edited = [
    { side: "DEBIT", account: "141", amount: approved.payable },
    { side: "CREDIT", account: "1111", amount: approved.payable },
  ];
  expect((await callAction(preparer, "updateVoucherPostingsAction", { voucherId: voucher!.id, postings: edited }))[1]).toBeNull();

  const chief = await as("ketoantruong@omniflow.local");
  const [, chiefPinOnly] = await callAction(chief, "signVoucherAction", { voucherId: voucher!.id, slot: "CHIEF", pin: PIN });
  expect(chiefPinOnly!.message).toContain("chưa có chứng thư số");
  expect((await callAction(chief, "signVoucherAction", { voucherId: voucher!.id, slot: "CHIEF", password: PASSWORD }))[1]).toBeNull();
  const [, frozen] = await callAction(preparer, "updateVoucherPostingsAction", { voucherId: voucher!.id, postings: edited });
  expect(frozen!.message).toContain("đã khóa");

  const ceo = await as(USERS.ceo.email);
  const [, ceoPassword] = await callAction(ceo, "signVoucherAction", { voucherId: voucher!.id, slot: "DIRECTOR", password: PASSWORD });
  expect(ceoPassword!.message).toContain("PIN chứng thư số");
  const [, ceoWrongPin] = await callAction(ceo, "signVoucherAction", { voucherId: voucher!.id, slot: "DIRECTOR", pin: "999999" });
  expect(ceoWrongPin!.message).toContain("PIN không đúng");

  const page = await pageAs(browser, "ceo");
  await page.goto(`/workspace/finance/vouchers/${voucher!.id}`);
  await expect(page.getByText(`Nợ 141 – Tạm ứng`)).toBeVisible();
  await expect(page.getByText("xác nhận bằng Mật khẩu tài khoản")).toBeVisible();
  await clickUntilVisible(page.getByRole("button", { name: "Ký (Giám đốc)" }), page.getByLabel("Mã PIN chứng thư số"));
  await expect(page.getByLabel("Mật khẩu tài khoản")).toHaveCount(0);
  await page.getByLabel("Mã PIN chứng thư số").fill(PIN);
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByText("xác nhận bằng PIN chứng thư số")).toBeVisible();
  await page.context().close();

  const [signed] = await sql`select status, chief_sign_method, director_sign_method, postings from payment_vouchers where id = ${voucher!.id}`;
  expect(signed).toMatchObject({ status: "APPROVED", chief_sign_method: "PASSWORD", director_sign_method: "PIN", postings: edited });
  const [audit] = await sql`select count(*)::int as n from audit_logs where target_id = ${voucher!.id} and action = 'VOUCHER_POSTINGS_CHANGED'`;
  expect(audit.n).toBe(1);
  const pdf = await ceo.get(`/workspace/finance/vouchers/${voucher!.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("pdf");
});

test("biên bản nghiệm thu do người đề nghị tự đánh dấu phải được kế toán xác nhận trước khi lập phiếu chi", async ({ browser }) => {
  const employee = await apiAs("employee");
  const [supplier] = await sql`select id, name from suppliers where tax_code = '0100112437'`;
  const [created, createError] = await callAction<{ id: string }>(employee, "createDraft", {
    requestTypeId: await requestTypeId("ASSET_BUY"),
    title: `Mua chuột nghiệm thu ${Date.now()}`,
    reason: "Thay chuột hỏng",
    formData: { neededBy: "2026-12-30", supplier: supplier.name },
    items: [{ name: "Chuột không dây", unit: "Cái", quantity: "2", unitPrice: "3000000", vatRate: "KCT" }],
  });
  expect(createError).toBeNull();
  const purchaseId = created!.id;
  await addAttachment(purchaseId);
  expect((await callAction(employee, "saveFinanceDetailsAction", { requestId: purchaseId, supplierId: supplier.id }))[1]).toBeNull();
  expect((await callAction(employee, "submitRequest", { requestId: purchaseId }))[1]).toBeNull();
  await approveAll(purchaseId);

  const [payment, linkError] = await callAction<{ id: string }>(employee, "createLinkedDraftAction", { sourceRequestId: purchaseId, target: "PAYMENT" });
  expect(linkError).toBeNull();
  const paymentId = payment!.id;
  await addInvoice(employee, paymentId);
  await addAttachment(paymentId, "bien_ban_nghiem_thu.pdf");
  const [file] = await sql`select id from attachments where request_id = ${paymentId} and file_name = 'bien_ban_nghiem_thu.pdf'`;
  expect((await callAction(employee, "markAcceptanceFileAction", { requestId: paymentId, attachmentId: file.id }))[1]).toBeNull();
  expect((await callAction(employee, "submitRequest", { requestId: paymentId, pledge: true, password: PASSWORD }))[1]).toBeNull();
  const [, selfConfirm] = await callAction(employee, "confirmAcceptanceAction", { id: paymentId });
  expect(selfConfirm!.message).toContain("Người làm đơn");
  const approved = await approveAll(paymentId);
  const preparer = await preparerFor(paymentId);

  const voucherInput = {
    ...voucherBase,
    requestId: paymentId,
    method: "TRANSFER",
    payeeType: "SUPPLIER",
    payeeName: supplier.name,
    bankName: "Ngân hàng kiểm thử",
    bankAccountNo: "0011001234567",
    beneficiaryName: supplier.name,
    amount: approved.payable,
    description: `Thanh toán ${approved.code}`,
  };
  const [, blocked] = await callAction(preparer, "prepareVoucherAction", voucherInput);
  expect(blocked!.message).toContain("cần kế toán hoặc người duyệt đơn xác nhận");

  const page = await pageAs(browser, "accountant");
  await page.goto(`/workspace/finance/requests/${paymentId}`);
  await expect(page.getByText("Người đề nghị tự đánh dấu, chờ kế toán hoặc người duyệt xác nhận")).toBeVisible();
  await clickUntilVisible(page.getByRole("button", { name: "Xác nhận đúng biên bản nghiệm thu đã ký" }), page.getByText(/Đã xác nhận: Ngô Thị Lan/));
  await page.context().close();
  const [rf] = await sql`select acceptance_confirmed_attachment_id as a, acceptance_confirmed_at is not null as at from request_finance where request_id = ${paymentId}`;
  expect(rf).toEqual({ a: file.id, at: true });

  const [voucher, prepareError] = await callAction<{ id: string }>(preparer, "prepareVoucherAction", voucherInput);
  expect(prepareError).toBeNull();
  const [stored] = await sql`select postings from payment_vouchers where id = ${voucher!.id}`;
  expect(stored.postings).toEqual([
    { side: "DEBIT", account: "331", amount: approved.payable },
    { side: "CREDIT", account: "1121", amount: approved.payable },
  ]);
});

test("ô thuế suất trong bảng hạng mục: một lần bấm mở, một lần bấm chọn; gõ tên không mất con trỏ", async ({ browser }) => {
  const page = await pageAs(browser, "employee");
  await page.goto("/workspace/requests/new");
  await page.getByLabel("Loại đơn").click();
  await page.getByTitle("Mua sắm thiết bị IT").click();
  await page.getByRole("button", { name: "Thêm hạng mục" }).filter({ visible: true }).click();
  const row = page.locator("tbody tr").filter({ visible: true }).first();
  const name = row.locator("input").nth(0);
  await name.click();
  await page.keyboard.type("Chuột", { delay: 20 });
  await expect(name).toHaveValue("Chuột");
  const vat = row.locator(".ant-select").last();
  await vat.click();
  const dropdown = page.locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden)");
  await expect(dropdown).toBeVisible({ timeout: 2_000 });
  await dropdown.getByTitle("10%").click();
  await expect(vat).toContainText("10%");
  await expect(dropdown).toBeHidden();
  await page.context().close();
});
