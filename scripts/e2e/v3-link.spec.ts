import { type APIRequestContext, expect, test } from "@playwright/test";

import { addAttachment, addInvoice, apiAs, callAction, pageAs, requestTypeId, sql, USERS, type UserKey } from "./helpers";

const PASSWORD = USERS.employee.password;
const cleanup: { context: APIRequestContext; requestId: string }[] = [];

async function userId(key: UserKey) {
  const [row] = await sql`select id from "user" where email = ${USERS[key].email}`;
  return row.id as string;
}

async function approve(key: UserKey, requestId: string, extra: Record<string, unknown> = {}) {
  const id = await userId(key);
  const [row] = await sql`select id from approvals where request_id = ${requestId} and result = 'WAITING' and approver_id = ${id}`;
  expect(row, `${key} có lượt chờ duyệt`).toBeTruthy();
  const [, error] = await callAction(await apiAs(key), "approveRequest", { approvalId: row.id, ...extra });
  expect(error).toBeNull();
}

async function status(requestId: string) {
  const [row] = await sql`select status from requests where id = ${requestId}`;
  return row.status as string;
}

async function reserved(requestId: string) {
  const [row] = await sql`select coalesce(sum(reserved_delta), 0)::text as r from budget_ledger where request_id = ${requestId}`;
  return row.r as string;
}

test.afterAll(async () => {
  for (const { context, requestId } of cleanup) {
    await callAction(context, "deleteDraft", { requestId }).catch(() => null);
    await callAction(context, "cancelRequest", { requestId, reason: "Dọn dữ liệu kiểm thử" }).catch(() => null);
  }
});

test("mua sắm được duyệt giảm → quyết định phê duyệt → lập đề nghị thanh toán liên thông, nghiệm thu, không chi trùng", async ({ browser }) => {
  const employee = await apiAs("employee");
  const [supplier] = await sql`select id, name from suppliers where tax_code = '0100112437'`;
  expect(supplier, "seed có nhà cung cấp mẫu").toBeTruthy();

  const [created, createError] = await callAction<{ id: string }>(employee, "createDraft", {
    requestTypeId: await requestTypeId("ASSET_BUY"),
    title: `Mua màn hình liên thông ${Date.now()}`,
    reason: "Thay màn hình hỏng cho nhóm phát triển",
    formData: { neededBy: "2026-12-30", supplier: "Thiết bị Tin học Hà Nội" },
    items: [{ name: "Màn hình 27 inch", unit: "Cái", quantity: "2", unitPrice: "7500000", vatRate: "KCT" }],
  });
  expect(createError).toBeNull();
  const purchaseId = created!.id;
  cleanup.push({ context: employee, requestId: purchaseId });
  await addAttachment(purchaseId);
  expect((await callAction(employee, "saveFinanceDetailsAction", { requestId: purchaseId, supplierId: supplier.id }))[1]).toBeNull();
  expect((await callAction(employee, "submitRequest", { requestId: purchaseId }))[1]).toBeNull();

  const [early, earlyError] = await callAction(employee, "createLinkedDraftAction", { sourceRequestId: purchaseId, target: "PAYMENT" });
  expect(early).toBeNull();
  expect(earlyError!.message).toContain("chưa được duyệt");

  await approve("itLead", purchaseId);
  const [item] = await sql`select id from request_items where request_id = ${purchaseId}`;
  const [, reduceError] = await callAction(await apiAs("accountant"), "reduceApprovedItemsAction", {
    requestId: purchaseId,
    lines: [{ itemId: item.id, approvedQuantity: "2", approvedUnitPrice: "7200000", reason: "Theo báo giá thấp nhất" }],
  });
  expect(reduceError).toBeNull();
  await approve("accountant", purchaseId);
  await approve("cfo", purchaseId);
  expect(await status(purchaseId)).toBe("APPROVED");
  expect(await reserved(purchaseId)).toBe("14400000");

  const [decision] = await sql`select kind, subject, content from outgoing_documents where request_id = ${purchaseId}`;
  expect(decision.kind).toBe("QUYET_DINH");
  expect(decision.subject).toContain("Về việc phê duyệt mua màn hình");
  expect(decision.content.bases[0]).toContain("Điều lệ");
  expect(decision.content.articles[0]).toContain("14.400.000 đồng (bằng chữ: Mười bốn triệu bốn trăm nghìn đồng)");
  expect(decision.content.articles[0]).toContain("Màn hình 27 inch: 2 Cái × 7.200.000 đồng");

  const [, strangerError] = await callAction(await apiAs("deputy"), "createLinkedDraftAction", {
    sourceRequestId: purchaseId,
    target: "PAYMENT",
  });
  expect(strangerError!.message).toContain("người lập đơn gốc");

  const [payment, linkError] = await callAction<{ id: string }>(employee, "createLinkedDraftAction", { sourceRequestId: purchaseId, target: "PAYMENT" });
  expect(linkError).toBeNull();
  const paymentId = payment!.id;
  cleanup.push({ context: employee, requestId: paymentId });
  const [draft] = await sql`select r.source_request_id, r.form_data, r.total_amount::text as total, rf.supplier_id
    from requests r left join request_finance rf on rf.request_id = r.id where r.id = ${paymentId}`;
  expect(draft).toEqual({ source_request_id: purchaseId, form_data: { payee: supplier.name }, total: "14400000", supplier_id: supplier.id });
  const [line] = await sql`select quantity::text as q, unit_price::text as p from request_items where request_id = ${paymentId}`;
  expect(line).toEqual({ q: "2.00", p: "7200000" });

  await addInvoice(employee, paymentId);
  const [, noAcceptance] = await callAction(employee, "submitRequest", { requestId: paymentId, pledge: true, password: PASSWORD });
  expect(noAcceptance!.message).toContain("biên bản nghiệm thu");

  const [envelope, envelopeError] = await callAction<{ id: string }>(employee, "startAcceptanceSigningAction", { id: paymentId });
  expect(envelopeError).toBeNull();
  const signers = await sql`select user_id, step_order, status from signing_envelope_signers where envelope_id = ${envelope!.id} order by step_order`;
  expect(signers.map((s) => s.user_id)).toEqual([await userId("employee"), await userId("itLead")]);
  expect(signers[0].status).toBe("PENDING");
  const [, stillPending] = await callAction(employee, "submitRequest", { requestId: paymentId, pledge: true, password: PASSWORD });
  expect(stillPending!.message).toContain("biên bản nghiệm thu");
  await sql`update signing_envelopes set status = 'COMPLETED', completed_at = now() where id = ${envelope!.id}`;
  expect((await callAction(employee, "submitRequest", { requestId: paymentId, pledge: true, password: PASSWORD }))[1]).toBeNull();

  expect(await reserved(paymentId)).toBe("14400000");
  expect(await reserved(purchaseId)).toBe("0");

  const [, second] = await callAction(employee, "createLinkedDraftAction", { sourceRequestId: purchaseId, target: "PAYMENT" });
  expect(second!.message).toContain("đã được đề nghị hoặc chi đủ");

  const [, doubleVoucher] = await callAction(await apiAs("accountant2"), "prepareVoucherAction", {
    requestId: purchaseId,
    method: "CASH",
    payeeType: "SUPPLIER",
    payeeName: supplier.name,
    payeeAddress: null,
    bankName: null,
    bankAccountNo: null,
    beneficiaryName: null,
    amount: "1000000",
    description: "Thử chi trùng",
    attachedDocuments: 1,
  });
  expect(doubleVoucher!.message).toContain("đã chuyển 14.400.000");

  await approve("itLead", paymentId);
  await approve("accountant", paymentId, { password: PASSWORD });
  expect(await status(paymentId)).toBe("APPROVED");
  const [paymentDoc] = await sql`select kind from outgoing_documents where request_id = ${paymentId}`;
  expect(paymentDoc.kind).toBe("GIAY_DE_NGHI_THANH_TOAN");
  expect(await reserved(purchaseId)).toBe("0");

  const page = await pageAs(browser, "employee");
  await page.goto(`/workspace/requests/${purchaseId}`);
  await expect(page.getByText("Liên thông hồ sơ")).toBeVisible();
  await expect(page.getByText("Đơn liên quan")).toBeVisible();
  const [{ code }] = await sql`select code from requests where id = ${paymentId}`;
  await expect(page.getByRole("link", { name: code })).toBeVisible();
  await page.goto(`/workspace/requests/${paymentId}`);
  await expect(page.getByText("Đơn gốc")).toBeVisible();
  await expect(page.getByText("Đã có biên bản nghiệm thu")).toBeVisible();
  await page.context().close();

  const finance = await pageAs(browser, "accountant");
  await finance.goto(`/workspace/finance/requests/${paymentId}`);
  await expect(finance.getByText(`${supplier.name}`).first()).toBeVisible();
  await expect(finance.getByText("Tổng hóa đơn").first()).toBeVisible();
  await finance.context().close();
});

test("đề nghị cử đi công tác → quyết định cử đi công tác → lập đơn tạm ứng điền sẵn", async () => {
  const employee = await apiAs("employee");
  const [created, createError] = await callAction<{ id: string }>(employee, "createDraft", {
    requestTypeId: await requestTypeId("CONG_TAC"),
    title: `Công tác Đà Nẵng ${Date.now()}`,
    reason: "Triển khai hệ thống cho chi nhánh",
    formData: {
      destination: "Đà Nẵng",
      purpose: "Triển khai OmniFlow cho chi nhánh miền Trung",
      tripDates: ["2027-01-11", "2027-01-13"],
      companions: "Hồ Minh Tú (CNTT)",
      estimatedCost: "6000000",
    },
    items: [],
  });
  expect(createError).toBeNull();
  const tripId = created!.id;
  cleanup.push({ context: employee, requestId: tripId });
  expect((await callAction(employee, "submitRequest", { requestId: tripId }))[1]).toBeNull();
  await approve("itLead", tripId);
  await approve("ceo", tripId);
  expect(await status(tripId)).toBe("APPROVED");

  const [decision] = await sql`select kind, subject, signer_id, content from outgoing_documents where request_id = ${tripId}`;
  expect(decision.kind).toBe("QUYET_DINH");
  expect(decision.subject).toBe("Về việc cử ông (bà) Võ Hoàng Nam đi công tác");
  expect(decision.signer_id).toBe(await userId("ceo"));
  expect(decision.content.articles[0]).toContain("cùng Hồ Minh Tú (CNTT) đi công tác tại Đà Nẵng từ ngày 11/01/2027 đến hết ngày 13/01/2027");
  expect(decision.content.articles[0]).toContain("6.000.000 đồng (bằng chữ: Sáu triệu đồng)");

  const [advance, linkError] = await callAction<{ id: string }>(employee, "createLinkedDraftAction", { sourceRequestId: tripId, target: "ADVANCE" });
  expect(linkError).toBeNull();
  cleanup.push({ context: employee, requestId: advance!.id });
  const [draft] = await sql`select r.source_request_id, r.form_data, r.total_amount::text as total, rf.settlement_due_date::text as due
    from requests r join request_finance rf on rf.request_id = r.id where r.id = ${advance!.id}`;
  expect(draft.source_request_id).toBe(tripId);
  expect(draft.total).toBe("6000000");
  expect(draft.form_data.purpose).toContain("Đà Nẵng");
  expect(draft.due).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  const [, wrongTarget] = await callAction(employee, "createLinkedDraftAction", { sourceRequestId: tripId, target: "PAYMENT" });
  expect(wrongTarget!.message).toContain("không lập được");
});

test("loại đơn cấu hình văn bản đầu ra; danh mục nhà cung cấp kiểm tra mã số thuế", async ({ browser }) => {
  const [types] = await sql`select count(*)::int as n from request_types where code = 'PAYMENT'`;
  expect(types.n).toBe(1);
  const kinds = Object.fromEntries(
    (await sql`select code, output_document_kind from request_types`).map((r) => [r.code, r.output_document_kind]),
  );
  expect(kinds).toMatchObject({
    LEAVE: "GIAY_NGHI_PHEP",
    ASSET_BUY: "QUYET_DINH",
    RECRUIT: "QUYET_DINH",
    CONG_TAC: "QUYET_DINH",
    PAYMENT: "GIAY_DE_NGHI_THANH_TOAN",
    ADVANCE: "GIAY_DE_NGHI_THANH_TOAN",
  });
  const [payment] = await sql`select form_schema from request_types where code = 'PAYMENT'`;
  expect(payment.form_schema.map((f: { key: string }) => f.key)).toEqual(["payee"]);

  const accountant = await apiAs("accountant");
  const [, badTax] = await callAction(accountant, "saveSupplierAction", { taxCode: "0100112438", name: "Sai MST" });
  expect(badTax!.message).toContain("Mã số thuế không hợp lệ");
  const [, employeeDenied] = await callAction(await apiAs("employee"), "saveSupplierAction", { taxCode: "0101248141", name: "Không có quyền" });
  expect(employeeDenied!.code).toBe("FORBIDDEN");

  const page = await pageAs(browser, "accountant");
  await page.goto("/workspace/finance/suppliers");
  await expect(page.getByText("Công ty TNHH Thiết bị Tin học Hà Nội")).toBeVisible();
  await expect(page.getByText("****4567", { exact: false })).toBeVisible();
  await page.goto("/workspace/finance/payables");
  await expect(page.getByRole("heading", { name: "Hàng chờ chi" })).toBeVisible();
  await page.context().close();
});
