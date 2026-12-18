import { type APIRequestContext, expect, request, test } from "@playwright/test";

import { apiAs, BASE_URL, callAction, createSubmittedExpense, pageAs, signIn, sql, USERS } from "./helpers";

const OFFICE = { email: "hanhchinh@omniflow.local", password: USERS.employee.password };
const PIN = "123456";

let office: APIRequestContext;

const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const monthIndex = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1;

async function userId(email: string) {
  const [row] = await sql`select id from "user" where email = ${email}`;
  return row.id as string;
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

async function signAndIssue(signer: APIRequestContext, documentId: string) {
  const [doc] = await sql`select v.sha256 from document_versions v where v.document_id = ${documentId} order by v.version desc limit 1`;
  expect((await callAction(signer, "signOutgoing", { id: documentId, pin: PIN, sha256: doc.sha256, accept: true }))[1]).toBeNull();
  const [signed] = await sql`select v.sha256 from document_versions v where v.document_id = ${documentId} order by v.version desc limit 1`;
  const [register] = await sql`select id from document_registers where direction = 'OUT' and year = ${Number(today().slice(0, 4))} limit 1`;
  expect((await callAction(await apiAs("clerk"), "issueOutgoing", { id: documentId, registerId: register.id, sha256: signed.sha256, accept: true }))[1]).toBeNull();
  const [issued] = await sql`select symbol, kind, status from outgoing_documents where id = ${documentId}`;
  expect(issued).toMatchObject({ kind: "QUYET_DINH", status: "ISSUED" });
  return issued.symbol as string;
}

test.beforeAll(async () => {
  office = await request.newContext({ baseURL: BASE_URL });
  expect((await signIn(office, OFFICE.email, OFFICE.password)).ok()).toBeTruthy();
});

test.afterAll(async () => {
  await office.dispose();
});

test("TS1: thanh lý TSCĐ qua Ban thanh lý ký số, Tổng giám đốc quyết định, giá trị còn lại đúng, thôi khấu hao", async ({ browser }) => {
  const serial = `E2E-TL-${Date.now()}`;
  const [, recordError] = await callAction(office, "recordAssets", {
    sourceItemId: null,
    name: "Máy chủ Dell PowerEdge T150",
    category: "Máy tính, thiết bị CNTT",
    purchaseDate: "2025-01-10",
    cost: "48000000",
    usefulLifeMonths: 60,
    units: [{ serial, holderUserId: null }],
  });
  expect(recordError).toBeNull();
  const [asset] = await sql`select id from assets where serial = ${serial}`;

  const [, direct] = await callAction(office, "changeAssetStatus", { assetId: asset.id, status: "DISPOSED", note: "Thanh lý trực tiếp không qua hội đồng" });
  expect(direct?.code).toBe("PRECONDITION_FAILED");

  const council = [await userId(USERS.accountant.email), await userId(USERS.accountant2.email)];
  const proposal = { assetId: asset.id, reason: "Hư hỏng mainboard, chi phí sửa chữa vượt giá trị còn lại", method: "Bán thanh lý", councilIds: council };
  const [, employeeError] = await callAction(await apiAs("employee"), "proposeDisposal", proposal);
  expect(employeeError?.code).toBe("FORBIDDEN");
  const [disposal, error] = await callAction<{ id: string; code: string; envelopeId: string }>(office, "proposeDisposal", proposal);
  expect(error).toBeNull();
  expect(disposal!.code).toMatch(/^TL-\d{4}-\d{4}$/);
  const [, again] = await callAction(office, "proposeDisposal", proposal);
  expect(again?.code).toBe("CONFLICT");
  const [, handover] = await callAction(office, "createHandover", {
    toUserId: await userId(USERS.employee.email),
    reason: "Bàn giao tài sản đang thanh lý",
    items: [{ assetId: asset.id, condition: "Hỏng" }],
  });
  expect(handover?.code).toBe("CONFLICT");

  const ceo = await apiAs("ceo");
  const decision = { disposalId: disposal!.id, proceeds: "3500000", disposalCost: "200000" };
  const [, early] = await callAction(ceo, "decideDisposal", decision);
  expect(early?.code).toBe("CONFLICT");

  await signStep(await apiAs("accountant"), disposal!.envelopeId);
  await signStep(await apiAs("accountant2"), disposal!.envelopeId);
  const [signed] = await sql`select status from asset_disposals where id = ${disposal!.id}`;
  expect(signed.status).toBe("SIGNED");

  const [, officeDecides] = await callAction(office, "decideDisposal", decision);
  expect(officeDecides?.code).toBe("FORBIDDEN");
  const [decided, decideError] = await callAction<{ documentId: string }>(ceo, "decideDisposal", decision);
  expect(decideError).toBeNull();
  const [, twice] = await callAction(ceo, "decideDisposal", decision);
  expect(twice?.code).toBe("CONFLICT");
  const [pending] = await sql`select status from asset_disposals where id = ${disposal!.id}`;
  expect(pending.status).toBe("SIGNED");
  const symbol = await signAndIssue(ceo, decided!.documentId);
  const charged = monthIndex(today()) - monthIndex("2025-01-10");
  const residual = String(48_000_000 - 800_000 * charged);
  const [after] = await sql`select status, disposed_at::text, holder_user_id from assets where id = ${asset.id}`;
  expect(after).toMatchObject({ status: "DISPOSED", disposed_at: today(), holder_user_id: null });
  const [row] = await sql`select status, residual_value::text, proceeds::text, decision_number, decision_date::text from asset_disposals where id = ${disposal!.id}`;
  expect(row).toMatchObject({ status: "COMPLETED", residual_value: residual, proceeds: "3500000", decision_number: symbol, decision_date: today() });

  const page = await browser.newPage({ storageState: await office.storageState() });
  await page.goto(`/workspace/assets/${asset.id}`);
  await expect(page.getByText("Đã thanh lý").first()).toBeVisible();
  await expect(page.getByText(/Lịch khấu hao \(60 tháng/)).toBeVisible();
  await page.goto("/workspace/assets?tab=disposals");
  await expect(page.getByText(disposal!.code)).toBeVisible();
  await page.close();
});

test("TS2: khấu hao tháng tính lại được khi chưa khóa, khóa sổ bởi kế toán, xuất CSV, tài sản đã thanh lý không trích", async ({ browser }) => {
  const period = today().slice(0, 7);
  await sql`delete from asset_depreciation_runs where period = ${period}`;
  const [, forbidden] = await callAction(await apiAs("employee"), "runDepreciation", { period });
  expect(forbidden?.code).toBe("FORBIDDEN");
  const [, future] = await callAction(office, "runDepreciation", { period: "2999-01" });
  expect(future?.code).toBe("UNPROCESSABLE_CONTENT");

  const [first, error] = await callAction<{ total: string; count: number }>(office, "runDepreciation", { period });
  expect(error).toBeNull();
  expect(first!.count).toBeGreaterThan(0);
  const [second] = await callAction<{ total: string; count: number }>(office, "runDepreciation", { period });
  expect(second).toEqual(first);
  const [{ n }] = await sql`select count(*)::int as n from asset_depreciation_lines l join asset_depreciation_runs r on r.id = l.run_id where r.period = ${period}`;
  expect(n).toBe(first!.count);
  const [{ total }] = await sql`select sum(l.amount)::text as total from asset_depreciation_lines l join asset_depreciation_runs r on r.id = l.run_id where r.period = ${period}`;
  expect(total).toBe(first!.total);

  const [photocopy] = await sql`
    select l.amount::text, l.accumulated::text from asset_depreciation_lines l
    join asset_depreciation_runs r on r.id = l.run_id join assets a on a.id = l.asset_id
    where r.period = ${period} and a.serial = 'RC2702-5521'`;
  if (photocopy) {
    expect(photocopy.amount).toBe("800000");
    expect(photocopy.accumulated).toBe(String(800_000 * (monthIndex(period) - monthIndex("2024-07") + 1)));
  }
  const [disposed] = await sql`
    select count(*)::int as n from asset_depreciation_lines l join asset_depreciation_runs r on r.id = l.run_id
    join assets a on a.id = l.asset_id where r.period = ${period} and a.status = 'DISPOSED' and a.disposed_at <= ${today()}::date`;
  expect(disposed.n).toBe(0);

  const [, officePost] = await callAction(office, "postDepreciation", { period });
  expect(officePost?.code).toBe("FORBIDDEN");
  expect((await callAction(await apiAs("accountant"), "postDepreciation", { period }))[1]).toBeNull();
  const [, rerun] = await callAction(office, "runDepreciation", { period });
  expect(rerun?.code).toBe("CONFLICT");
  const [, backwards] = await callAction(office, "runDepreciation", { period: "2020-01" });
  expect(backwards?.code).toBe("PRECONDITION_FAILED");

  const csv = await office.get(`/api/assets/depreciation?period=${period}`);
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  expect(text).toContain("Khấu hao/phân bổ kỳ này");
  expect(text).toContain("đã khóa sổ");
  expect((await (await apiAs("employee")).get(`/api/assets/depreciation?period=${period}`)).status()).toBe(403);

  const page = await browser.newPage({ storageState: await office.storageState() });
  await page.goto(`/workspace/assets?tab=depreciation&period=${period}`);
  await expect(page.getByText("Bảng tính khấu hao TSCĐ và phân bổ CCDC")).toBeVisible();
  await expect(page.getByText("Đã khóa sổ").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Tải CSV" })).toBeVisible();
  await page.close();
});

test("TS3: kiểm kê tài sản, ghi thiếu, chênh lệch, Ban kiểm kê ký biên bản", async ({ browser }) => {
  const [dept] = await sql`select id from departments where code = 'PB_HC'`;
  const council = [await userId(OFFICE.email), await userId(USERS.accountant.email)];
  const [inventory, error] = await callAction<{ id: string; code: string }>(office, "createInventory", {
    title: "Kiểm kê tài sản phòng Hành chính E2E",
    countDate: today(),
    departmentId: dept.id,
    councilIds: council,
  });
  expect(error).toBeNull();
  const lines = await sql`select asset_id from asset_inventory_lines where inventory_id = ${inventory!.id} order by asset_id`;
  expect(lines.length).toBeGreaterThan(0);

  const [, early] = await callAction(office, "submitInventory", { inventoryId: inventory!.id });
  expect(early?.code).toBe("PRECONDITION_FAILED");
  const [, outsider] = await callAction(await apiAs("employee"), "recordCountLine", { inventoryId: inventory!.id, assetId: lines[0].asset_id, result: "FOUND" });
  expect(outsider?.code).toBe("FORBIDDEN");
  for (const [i, line] of lines.entries()) {
    const [, lineError] = await callAction(office, "recordCountLine", {
      inventoryId: inventory!.id,
      assetId: line.asset_id,
      result: i === 0 ? "MISSING" : "FOUND",
      condition: i === 0 ? null : "Dùng tốt",
    });
    expect(lineError).toBeNull();
  }
  const [submitted, submitError] = await callAction<{ envelopeId: string }>(office, "submitInventory", { inventoryId: inventory!.id });
  expect(submitError).toBeNull();
  const [, locked] = await callAction(office, "recordCountLine", { inventoryId: inventory!.id, assetId: lines[0].asset_id, result: "FOUND" });
  expect(locked?.code).toBe("CONFLICT");

  await signStep(office, submitted!.envelopeId);
  await signStep(await apiAs("accountant"), submitted!.envelopeId);
  const [done] = await sql`select status, completed_at from asset_inventories where id = ${inventory!.id}`;
  expect(done.status).toBe("COMPLETED");
  const [{ n }] = await sql`select count(*)::int as n from asset_events where action = 'COUNTED' and note like ${`${inventory!.code}%`}`;
  expect(n).toBe(lines.length);

  const page = await browser.newPage({ storageState: await office.storageState() });
  await page.goto(`/workspace/assets/inventories/${inventory!.id}`);
  await expect(page.getByText("Thiếu so với sổ sách").first()).toBeVisible();
  await expect(page.getByText("Đã hoàn tất")).toBeVisible();
  await page.getByRole("button", { name: "Lập đề nghị xử lý" }).click();
  await page.getByRole("button", { name: "Lập đề nghị", exact: true }).click();
  await expect(page.getByText("Đã lập đề nghị xử lý tài sản thiếu")).toBeVisible();
  await page.close();
  const [proposal] = await sql`select status, reason, council_ids from asset_disposals where asset_id = ${lines[0].asset_id} order by created_at desc limit 1`;
  expect(proposal.status).toBe("SIGNING");
  expect(proposal.reason).toContain(`Thiếu khi kiểm kê theo biên bản ${inventory!.code}`);
  expect(proposal.council_ids).toEqual(council);
  const [, repeat] = await callAction(office, "proposeMissingDisposals", { inventoryId: inventory!.id });
  expect(repeat?.code).toBe("PRECONDITION_FAILED");
  const [open] = await sql`select envelope_id from asset_disposals where asset_id = ${lines[0].asset_id} and status = 'SIGNING'`;
  expect((await callAction(office, "cancelDisposal", { disposalId: (await sql`select id from asset_disposals where envelope_id = ${open.envelope_id}`)[0].id }))[1]).toBeNull();
});

test("LT1: nộp lưu lập Biên bản giao nhận kèm Mục lục hồ sơ, hai bên ký thì hồ sơ vào Lưu trữ", async ({ browser }) => {
  const clerk = await apiAs("clerk");
  const itLead = await apiAs("itLead");
  const [it] = await sql`select id from departments where code = 'PB_IT'`;
  const req = { id: await createSubmittedExpense(await apiAs("employee"), `Đề nghị kiểm thử giao nhận ${Date.now()}`) };
  const year = Number(today().slice(0, 4));
  const [file] = await callAction<{ id: string }>(clerk, "createCaseFile", {
    code: `GN.${Date.now() % 100000}`,
    title: "Hồ sơ kiểm thử giao nhận nộp lưu",
    year,
    retention: "10 năm",
    ownerDepartmentId: it.id,
    keeperId: await userId(USERS.itLead.email),
  });
  expect((await callAction(itLead, "addCaseItem", { caseFileId: file!.id, kind: "REQUEST", targetId: req.id, pages: 4 }))[1]).toBeNull();
  expect((await callAction(itLead, "closeCaseFile", { caseFileId: file!.id }))[1]).toBeNull();

  const [, leadTransfer] = await callAction(itLead, "createArchiveTransfer", { caseFileIds: [file!.id] });
  expect(leadTransfer?.code).toBe("FORBIDDEN");
  const [transfer, error] = await callAction<{ id: string; code: string; envelopeId: string }>(clerk, "archiveCaseFile", { caseFileId: file!.id });
  expect(error).toBeNull();
  expect(transfer!.code).toMatch(/^GN-\d{4}-\d{4}$/);
  const [pending] = await sql`select status, archive_transfer_id from case_files where id = ${file!.id}`;
  expect(pending).toMatchObject({ status: "CLOSED", archive_transfer_id: transfer!.id });
  const [, reopen] = await callAction(itLead, "reopenCaseFile", { caseFileId: file!.id });
  expect(reopen?.code).toBe("CONFLICT");
  const [, twice] = await callAction(clerk, "createArchiveTransfer", { caseFileIds: [file!.id] });
  expect(twice?.code).toBe("CONFLICT");
  const signers = await sql`
    select u.email, s.title from signing_envelope_signers s join "user" u on u.id = s.user_id
    where s.envelope_id = ${transfer!.envelopeId} order by s.step_order`;
  expect(signers.map((s) => s.email)).toEqual([USERS.itLead.email, USERS.clerk.email]);

  await signStep(itLead, transfer!.envelopeId);
  const [half] = await sql`select status from case_files where id = ${file!.id}`;
  expect(half.status).toBe("CLOSED");
  await signStep(clerk, transfer!.envelopeId);
  const [archived] = await sql`select status, archived_by_id from case_files where id = ${file!.id}`;
  expect(archived).toMatchObject({ status: "ARCHIVED", archived_by_id: await userId(USERS.clerk.email) });
  const [done] = await sql`select status from archive_transfers where id = ${transfer!.id}`;
  expect(done.status).toBe("COMPLETED");

  const page = await pageAs(browser, "clerk");
  await page.goto(`/workspace/records/${file!.id}`);
  await expect(page.getByText(transfer!.code)).toBeVisible();
  await expect(page.getByText("Đã giao nhận")).toBeVisible();
  await page.goto(`/workspace/records?year=${year}`);
  await expect(page.getByRole("button", { name: /Lập biên bản giao nhận/ })).toBeVisible();
  await page.context().close();
});

test("LT2: hồ sơ hết hạn bảo quản qua Hội đồng, quyết định hủy, ghi nhận hủy; hồ sơ vĩnh viễn không hủy được", async ({ browser }) => {
  const clerk = await apiAs("clerk");
  const [owner] = await sql`select id, department_id from "user" where email = ${OFFICE.email}`;
  const clerkId = await userId(USERS.clerk.email);
  const stamp = Date.now() % 100000;
  const make = (code: string, retention: string, year: number) => sql`
    insert into case_files (id, code, title, year, retention, owner_department_id, keeper_id, created_by_id, status, closed_at, closed_by_id, archived_at, archived_by_id)
    values (${crypto.randomUUID()}, ${code}, ${`Hồ sơ kiểm thử xét hủy ${code}`}, ${year}, ${retention}, ${owner.department_id}, ${owner.id}, ${clerkId},
      'ARCHIVED', ${`${year}-12-20T03:00:00Z`}, ${owner.id}, ${`${year + 1}-06-01T03:00:00Z`}, ${clerkId})
    returning id`;
  const [expiredA] = await make(`X${stamp}.1`, "10 năm", 2010);
  const [expiredB] = await make(`X${stamp}.2`, "5 năm", 2012);
  const [permanent] = await make(`X${stamp}.3`, "Vĩnh viễn", 2010);
  const [fresh] = await make(`X${stamp}.4`, "20 năm", 2020);

  const council = [await userId(USERS.itLead.email), await userId(USERS.accountant.email), await userId(USERS.accountant2.email)];
  const base = { reason: "Hết thời hạn bảo quản, không còn giá trị tra cứu", councilIds: council };
  const [, perm] = await callAction(clerk, "createDestruction", { ...base, caseFileIds: [expiredA.id, permanent.id] });
  expect(perm?.code).toBe("FORBIDDEN");
  const [, notYet] = await callAction(clerk, "createDestruction", { ...base, caseFileIds: [fresh.id] });
  expect(notYet?.code).toBe("PRECONDITION_FAILED");
  const [, byLead] = await callAction(await apiAs("itLead"), "createDestruction", { ...base, caseFileIds: [expiredA.id] });
  expect(byLead?.code).toBe("FORBIDDEN");
  const [destruction, error] = await callAction<{ id: string; code: string; envelopeId: string }>(clerk, "createDestruction", {
    ...base,
    caseFileIds: [expiredA.id, expiredB.id],
  });
  expect(error).toBeNull();

  const decision = { destructionId: destruction!.id };
  const ceo = await apiAs("ceo");
  const [, early] = await callAction(ceo, "decideDestruction", decision);
  expect(early?.code).toBe("CONFLICT");
  await signStep(await apiAs("itLead"), destruction!.envelopeId);
  await signStep(await apiAs("accountant"), destruction!.envelopeId);
  await signStep(await apiAs("accountant2"), destruction!.envelopeId);
  const [appraised] = await sql`select status from record_destructions where id = ${destruction!.id}`;
  expect(appraised.status).toBe("APPRAISED");

  const destroy = { destructionId: destruction!.id, destroyedOn: today(), method: "Hủy bằng máy hủy tài liệu" };
  const [, beforeDecision] = await callAction(clerk, "destroyRecords", destroy);
  expect(beforeDecision?.code).toBe("CONFLICT");
  const [, clerkDecides] = await callAction(clerk, "decideDestruction", decision);
  expect(clerkDecides?.code).toBe("FORBIDDEN");
  const [decided, decideError] = await callAction<{ documentId: string }>(ceo, "decideDestruction", decision);
  expect(decideError).toBeNull();
  expect((await callAction(clerk, "destroyRecords", destroy))[1]?.code).toBe("CONFLICT");
  const symbol = await signAndIssue(ceo, decided!.documentId);
  const [decidedRow] = await sql`select status, decision_number, decision_date::text from record_destructions where id = ${destruction!.id}`;
  expect(decidedRow).toMatchObject({ status: "DECIDED", decision_number: symbol, decision_date: today() });
  expect((await callAction(clerk, "destroyRecords", destroy))[1]).toBeNull();

  const files = await sql`select status, destruction_id from case_files where id in (${expiredA.id}, ${expiredB.id})`;
  expect(files.every((f) => f.status === "DESTROYED" && f.destruction_id === destruction!.id)).toBe(true);
  await expect(sql`update case_files set status = 'DESTROYED' where id = ${permanent.id}`).rejects.toThrow(/case_files_permanent_kept/);

  const pdf = await clerk.get(`/api/records/destructions/${destruction!.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await (await apiAs("employee")).get(`/api/records/destructions/${destruction!.id}/pdf`)).status()).toBe(403);

  const page = await pageAs(browser, "clerk");
  await page.goto("/workspace/records/destructions");
  await expect(page.getByRole("heading", { name: "Tiêu hủy tài liệu hết giá trị" })).toBeVisible();
  await expect(page.getByText(destruction!.code)).toBeVisible();
  await page.goto(`/workspace/records/${expiredA.id}`);
  await expect(page.getByText(/đã bị tiêu hủy/)).toBeVisible();
  await page.context().close();
});
