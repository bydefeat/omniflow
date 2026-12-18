import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { after, describe, test } from "node:test";

import postgres from "postgres";

if (existsSync(".env")) process.loadEnvFile(".env");

const url = process.env.DEFEAT_POSTGRES_PRIMARY_DATABASE_CONNECTION_URL;
const sql = url ? postgres(url, { max: 1, onnotice: () => {}, connect_timeout: 5 }) : null;

class Rollback extends Error {}

type Sql = postgres.TransactionSql;

async function reachable() {
  if (!sql) return false;
  try {
    const [row] = await sql`select to_regclass('public.budget_ledger') as t, to_regproc('finance_guard_voucher') as g`;
    return Boolean(row.t && row.g);
  } catch {
    return false;
  }
}

async function fixtures(tx: Sql) {
  const id = () => randomUUID();
  const dept = id();
  const [requester, preparer, chief, director, cashier] = [id(), id(), id(), id(), id()];
  const type = id();
  const request = id();
  const category = id();
  const budget = id();
  await tx`insert into departments (id, code, name) values (${dept}, ${"T_" + dept.slice(0, 8)}, 'Phòng thử')`;
  for (const [n, u] of [requester, preparer, chief, director, cashier].entries()) {
    await tx`insert into "user" (id, name, email, employee_code, department_id) values (${u}, ${"U" + n}, ${u + "@t.local"}, ${"T" + u.slice(0, 8)}, ${dept})`;
  }
  await tx`insert into request_types (id, code, name, sla_hours) values (${type}, ${"T" + type.slice(0, 8)}, 'Loại thử', 24)`;
  await tx`insert into expense_categories (id, code, name) values (${category}, ${"C" + category.slice(0, 8)}, 'Khoản mục thử')`;
  await tx`insert into budgets (id, department_id, year, category_id) values (${budget}, ${dept}, 2026, ${category})`;
  await tx`insert into requests (id, requester_id, request_type_id, department_id, title, reason) values (${request}, ${requester}, ${type}, ${dept}, 'Đơn thử', 'Thử')`;
  return { dept, requester, preparer, chief, director, cashier, type, request, category, budget };
}

async function inRollback(fn: (tx: Sql, f: Awaited<ReturnType<typeof fixtures>>) => Promise<void>) {
  await assert.rejects(
    sql!.begin(async (tx) => {
      await fn(tx, await fixtures(tx));
      throw new Rollback();
    }),
    Rollback,
  );
}

async function rejectsIn(tx: Sql, statement: (sp: Sql) => Promise<unknown>, pattern: RegExp) {
  await assert.rejects(tx.savepoint((sp) => statement(sp)), pattern);
}

async function approve(tx: Sql, request: string, payable: string) {
  await tx`insert into request_items (id, request_id, sort_order, name, unit, quantity, unit_price, vat_rate, amount, tax_amount, total_amount)
    values (${randomUUID()}, ${request}, 1, 'Máy in', 'cái', 1, ${payable}, 'KCT', ${payable}, 0, ${payable})`;
  await tx`update requests set status = 'APPROVED', code = ${"T-" + request.slice(0, 8)}, submitted_at = now(), snapshot = '{}',
    subtotal_amount = ${payable}, tax_amount = 0, total_amount = ${payable}, approved_amount = ${payable},
    payable_amount = ${payable}, payment_status = 'UNPAID' where id = ${request}`;
}

describe("ràng buộc tài chính ở mức cơ sở dữ liệu", async () => {
  const ok = await reachable();
  const opts = { skip: ok ? false : "không kết nối được cơ sở dữ liệu thử đã có schema + guard tài chính" };

  after(async () => {
    await sql?.end();
  });

  test("từ chối đơn giá âm và công thức thành tiền sai", opts, async () => {
    await inRollback(async (tx, f) => {
      await rejectsIn(
        tx,
        (sp) => sp`insert into request_items (id, request_id, sort_order, name, unit, quantity, unit_price, vat_rate, amount, tax_amount, total_amount)
          values (${randomUUID()}, ${f.request}, 1, 'A', 'cái', 1, -1000, 'KCT', -1000, 0, -1000)`,
        /request_items_unit_price_non_negative|request_items/,
      );
      await rejectsIn(
        tx,
        (sp) => sp`insert into request_items (id, request_id, sort_order, name, unit, quantity, unit_price, vat_rate, amount, tax_amount, total_amount)
          values (${randomUUID()}, ${f.request}, 1, 'A', 'cái', 3, 333333, '10', 1000000, 100000, 1100000)`,
        /request_items_amount_formula/,
      );
      await rejectsIn(
        tx,
        (sp) => sp`insert into request_items (id, request_id, sort_order, name, unit, quantity, unit_price, vat_rate, amount, tax_amount, total_amount)
          values (${randomUUID()}, ${f.request}, 1, 'A', 'cái', 1, 1000000, '8', 1000000, 100000, 1100000)`,
        /request_items_tax_formula/,
      );
    });
  });

  test("từ chối số đã chi vượt số được duyệt", opts, async () => {
    await inRollback(async (tx, f) => {
      await approve(tx, f.request, "1000000");
      await rejectsIn(
        tx,
        (sp) => sp`update requests set paid_amount = 1000001, payment_status = 'PAID' where id = ${f.request}`,
        /requests_paid_within_payable|requests_payment_status_matches/,
      );
      await tx`update requests set paid_amount = 400000, payment_status = 'PARTIALLY_PAID' where id = ${f.request}`;
      await rejectsIn(
        tx,
        (sp) => sp`update requests set approved_amount = 2000000 where id = ${f.request}`,
        /khóa số tiền|requests_approved_within_total/,
      );
    });
  });

  test("từ chối hóa đơn trùng (cùng MST người bán, mẫu số, ký hiệu, số)", opts, async () => {
    await inRollback(async (tx, f) => {
      const insert = (sp: Sql) => sp`insert into request_invoices (id, request_id, template_code, symbol, number, issue_date, seller_tax_code, seller_name,
          subtotal_amount, tax_amount, total_amount, payment_method, created_by_id)
        values (${randomUUID()}, ${f.request}, '1', 'C26TAA', '123', '2026-12-01', '0312345673', 'Công ty bán',
          1000000, 100000, 1100000, 'NON_CASH', ${f.requester})`;
      await insert(tx);
      await rejectsIn(tx, insert, /request_invoices_unique_active/);
    });
  });

  test("sổ ngân sách chỉ được ghi thêm", opts, async () => {
    await inRollback(async (tx, f) => {
      const [entry] = await tx`insert into budget_ledger (id, budget_id, entry_type, plan_delta, note)
        values (${randomUUID()}, ${f.budget}, 'PLAN', 1000000, 'Dự toán thử') returning id`;
      await rejectsIn(tx, (sp) => sp`update budget_ledger set plan_delta = 5 where id = ${entry.id}`, /chỉ được ghi thêm/);
      await rejectsIn(tx, (sp) => sp`delete from budget_ledger where id = ${entry.id}`, /chỉ được ghi thêm/);
      await rejectsIn(
        tx,
        (sp) => sp`insert into budget_ledger (id, budget_id, entry_type, plan_delta, reserved_delta, note)
          values (${randomUUID()}, ${f.budget}, 'RESERVE', 0, -5, 'sai dấu')`,
        /budget_ledger_shape/,
      );
      await rejectsIn(tx, (sp) => sp`update budgets set reserved_amount = -1 where id = ${f.budget}`, /budgets_non_negative/);
    });
  });

  test("phiếu chi: tách bạch nhiệm vụ, đủ chữ ký mới chi, không sửa/xóa sau khi chi", opts, async () => {
    await inRollback(async (tx, f) => {
      await approve(tx, f.request, "1000000");
      const voucher = randomUUID();
      const base = { request: f.request, requester: f.requester };
      await rejectsIn(
        tx,
        (sp) => sp`insert into payment_vouchers (id, request_id, requester_id, series, year, number, code, method, payee_type, payee_name, amount, description, accounting_regime, prepared_by_id)
          values (${randomUUID()}, ${base.request}, ${base.requester}, 'PC', 2026, 9001, 'PC-T-9001', 'CASH', 'EMPLOYEE', 'Người nhận', 1000000, 'Chi thử', 'TT99', ${f.requester})`,
        /payment_vouchers_segregation|segregation/,
      );
      await tx`insert into payment_vouchers (id, request_id, requester_id, series, year, number, code, method, payee_type, payee_name, amount, description, accounting_regime, prepared_by_id)
        values (${voucher}, ${base.request}, ${base.requester}, 'PC', 2026, 9002, 'PC-T-9002', 'CASH', 'EMPLOYEE', 'Người nhận', 1000000, 'Chi thử', 'TT99', ${f.preparer})`;
      await rejectsIn(
        tx,
        (sp) => sp`update payment_vouchers set status = 'CONFIRMED', confirmed_by_id = ${f.cashier}, confirmed_at = now() where id = ${voucher}`,
        /Không chuyển được|payment_vouchers_status/,
      );
      await rejectsIn(tx, (sp) => sp`update payment_vouchers set amount = 999999 where id = ${voucher}`, /không được sửa/);
      await tx`update payment_vouchers set chief_signed_by_id = ${f.chief}, chief_signed_at = now(),
        director_signed_by_id = ${f.director}, director_signed_at = now(), status = 'APPROVED' where id = ${voucher}`;
      await rejectsIn(
        tx,
        (sp) => sp`update payment_vouchers set status = 'CONFIRMED', confirmed_by_id = ${f.preparer}, confirmed_at = now() where id = ${voucher}`,
        /payment_vouchers_segregation|segregation/,
      );
      await tx`update payment_vouchers set status = 'CONFIRMED', confirmed_by_id = ${f.cashier}, confirmed_at = now() where id = ${voucher}`;
      await rejectsIn(tx, (sp) => sp`update payment_vouchers set description = 'sửa' where id = ${voucher}`, /đã xác nhận chi/);
      await rejectsIn(tx, (sp) => sp`delete from payment_vouchers where id = ${voucher}`, /không được xóa/);
      await rejectsIn(tx, (sp) => sp`delete from requests where id = ${f.request}`, /không được xóa/);
    });
  });

  test("phiếu chi: định khoản sửa được khi chưa ký, khóa từ chữ ký đầu tiên; cách xác nhận chữ ký không đổi", opts, async () => {
    await inRollback(async (tx, f) => {
      await approve(tx, f.request, "1000000");
      const voucher = randomUUID();
      const lines = (debit: string) => [
        { side: "DEBIT", account: debit, amount: "1000000" },
        { side: "CREDIT", account: "1111", amount: "1000000" },
      ];
      await tx`insert into payment_vouchers (id, request_id, requester_id, series, year, number, code, method, payee_type, payee_name, amount, description, accounting_regime, prepared_by_id, postings)
        values (${voucher}, ${f.request}, ${f.requester}, 'PC', 2026, 9003, 'PC-T-9003', 'CASH', 'EMPLOYEE', 'Người nhận', 1000000, 'Chi thử', 'TT99', ${f.preparer}, ${tx.json(lines("642"))})`;
      await tx`update payment_vouchers set postings = ${tx.json(lines("6428"))} where id = ${voucher}`;
      await rejectsIn(
        tx,
        (sp) => sp`update payment_vouchers set chief_sign_method = 'PIN' where id = ${voucher}`,
        /payment_vouchers_sign_methods/,
      );
      await tx`update payment_vouchers set chief_signed_by_id = ${f.chief}, chief_signed_at = now(), chief_sign_method = 'PIN' where id = ${voucher}`;
      await rejectsIn(tx, (sp) => sp`update payment_vouchers set postings = ${sp.json(lines("642"))} where id = ${voucher}`, /định khoản không được sửa/);
      await rejectsIn(tx, (sp) => sp`update payment_vouchers set chief_sign_method = 'PASSWORD' where id = ${voucher}`, /không được thay đổi/);
      await rejectsIn(
        tx,
        (sp) => sp`update payment_vouchers set director_signed_by_id = ${f.director}, director_signed_at = now(), director_sign_method = 'OTP' where id = ${voucher}`,
        /payment_vouchers_sign_methods/,
      );
    });
  });
});
