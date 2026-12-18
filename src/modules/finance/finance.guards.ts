import { sql } from "drizzle-orm";

import type { db } from "@/shared/libs/db.lib";

export const FINANCE_GUARDS_SQL = `
set client_min_messages = warning;
create or replace function finance_forbid_change() returns trigger language plpgsql as $$
begin
  raise exception 'Bảng % chỉ được ghi thêm, không được sửa hoặc xóa', tg_table_name
    using errcode = 'check_violation';
end $$;

drop trigger if exists budget_ledger_append_only on budget_ledger;
create trigger budget_ledger_append_only before update or delete on budget_ledger
  for each row execute function finance_forbid_change();
drop trigger if exists budget_ledger_no_truncate on budget_ledger;
create trigger budget_ledger_no_truncate before truncate on budget_ledger
  for each statement execute function finance_forbid_change();

drop trigger if exists item_reductions_append_only on item_reductions;
create trigger item_reductions_append_only before update or delete on item_reductions
  for each row execute function finance_forbid_change();
drop trigger if exists item_reductions_no_truncate on item_reductions;
create trigger item_reductions_no_truncate before truncate on item_reductions
  for each statement execute function finance_forbid_change();

drop trigger if exists voucher_receipts_append_only on voucher_receipts;
create trigger voucher_receipts_append_only before update or delete on voucher_receipts
  for each row execute function finance_forbid_change();

drop trigger if exists advances_no_delete on advances;
create trigger advances_no_delete before delete on advances
  for each row execute function finance_forbid_change();

drop trigger if exists spending_authorizations_no_delete on spending_authorizations;
create trigger spending_authorizations_no_delete before delete on spending_authorizations
  for each row execute function finance_forbid_change();

drop trigger if exists payee_bank_accounts_no_delete on payee_bank_accounts;
create trigger payee_bank_accounts_no_delete before delete on payee_bank_accounts
  for each row execute function finance_forbid_change();

drop trigger if exists budgets_no_delete on budgets;
create trigger budgets_no_delete before delete on budgets
  for each row execute function finance_forbid_change();

create or replace function finance_guard_voucher() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Phiếu chi % là chứng từ kế toán, không được xóa', old.code using errcode = 'check_violation';
  end if;
  if old.status in ('CONFIRMED', 'VOIDED') then
    raise exception 'Phiếu chi % đã %, không được sửa', old.code,
      case old.status when 'CONFIRMED' then 'xác nhận chi' else 'hủy' end
      using errcode = 'check_violation';
  end if;
  if (new.request_id, new.requester_id, new.series, new.year, new.number, new.code, new.kind, new.reverses_id,
      new.method, new.payee_type, new.payee_user_id, new.payee_name, new.payee_address, new.bank_account_id,
      new.bank_name, new.bank_account_no_encrypted, new.bank_account_last4, new.beneficiary_name, new.amount,
      new.pit_withholding_amount, new.description, new.attached_documents, new.accounting_regime,
      new.accounting_policy_ref, new.prepared_by_id, new.prepared_at)
     is distinct from
     (old.request_id, old.requester_id, old.series, old.year, old.number, old.code, old.kind, old.reverses_id,
      old.method, old.payee_type, old.payee_user_id, old.payee_name, old.payee_address, old.bank_account_id,
      old.bank_name, old.bank_account_no_encrypted, old.bank_account_last4, old.beneficiary_name, old.amount,
      old.pit_withholding_amount, old.description, old.attached_documents, old.accounting_regime,
      old.accounting_policy_ref, old.prepared_by_id, old.prepared_at) then
    raise exception 'Nội dung phiếu chi % không được sửa; hãy hủy và lập phiếu mới', old.code using errcode = 'check_violation';
  end if;
  if (old.chief_signed_by_id is not null and new.chief_signed_by_id is distinct from old.chief_signed_by_id)
     or (old.director_signed_by_id is not null and new.director_signed_by_id is distinct from old.director_signed_by_id) then
    raise exception 'Chữ ký đã có trên phiếu chi % không được thay đổi', old.code using errcode = 'check_violation';
  end if;
  if (old.chief_sign_method is not null and new.chief_sign_method is distinct from old.chief_sign_method)
     or (old.director_sign_method is not null and new.director_sign_method is distinct from old.director_sign_method) then
    raise exception 'Cách xác nhận chữ ký trên phiếu chi % không được thay đổi', old.code using errcode = 'check_violation';
  end if;
  if (old.chief_content_hash is not null and new.chief_content_hash is distinct from old.chief_content_hash)
     or (old.director_content_hash is not null and new.director_content_hash is distinct from old.director_content_hash) then
    raise exception 'Dấu nội dung đã ký trên phiếu chi % không được thay đổi', old.code using errcode = 'check_violation';
  end if;
  if (old.chief_signed_by_id is not null or old.director_signed_by_id is not null)
     and new.postings is distinct from old.postings then
    raise exception 'Phiếu chi % đã có chữ ký, định khoản không được sửa', old.code using errcode = 'check_violation';
  end if;
  if not ((old.status = 'DRAFT' and new.status in ('DRAFT', 'APPROVED', 'VOIDED'))
       or (old.status = 'APPROVED' and new.status in ('CONFIRMED', 'VOIDED'))) then
    raise exception 'Không chuyển được phiếu chi % từ % sang %', old.code, old.status, new.status
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists payment_vouchers_guard on payment_vouchers;
create trigger payment_vouchers_guard before update or delete on payment_vouchers
  for each row execute function finance_guard_voucher();

create or replace function finance_guard_invoice() returns trigger language plpgsql as $$
declare
  submitted boolean;
begin
  if tg_op = 'DELETE' then
    select code is not null into submitted from requests where id = old.request_id;
    if coalesce(submitted, false) then
      raise exception 'Hóa đơn % của đơn đã gửi không được xóa, chỉ được hủy có lý do', old.number
        using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if old.voided_at is not null then
    raise exception 'Hóa đơn % đã hủy, không được sửa', old.number using errcode = 'check_violation';
  end if;
  if (new.request_id, new.template_code, new.symbol, new.number, new.issue_date, new.seller_tax_code, new.seller_name,
      new.buyer_tax_code, new.subtotal_amount, new.tax_amount, new.total_amount, new.payment_method, new.relation,
      new.original_template_code, new.original_symbol, new.original_number, new.vat_non_deductible,
      new.cit_non_deductible, new.warnings, new.attachment_id, new.created_by_id, new.created_at)
     is distinct from
     (old.request_id, old.template_code, old.symbol, old.number, old.issue_date, old.seller_tax_code, old.seller_name,
      old.buyer_tax_code, old.subtotal_amount, old.tax_amount, old.total_amount, old.payment_method, old.relation,
      old.original_template_code, old.original_symbol, old.original_number, old.vat_non_deductible,
      old.cit_non_deductible, old.warnings, old.attachment_id, old.created_by_id, old.created_at) then
    raise exception 'Nội dung hóa đơn % không được sửa; hãy hủy và nhập lại', old.number using errcode = 'check_violation';
  end if;
  if old.verified_at is not null
     and (new.verified_at, new.verified_by_id, new.verification_result, new.verification_note)
       is distinct from (old.verified_at, old.verified_by_id, old.verification_result, old.verification_note) then
    raise exception 'Hóa đơn % đã được xác nhận tra cứu, không bỏ xác nhận được', old.number using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists request_invoices_guard on request_invoices;
create trigger request_invoices_guard before update or delete on request_invoices
  for each row execute function finance_guard_invoice();

create or replace function finance_guard_item() returns trigger language plpgsql as $$
declare
  current_status text;
  row_request text;
begin
  row_request := case when tg_op = 'DELETE' then old.request_id else new.request_id end;
  select status::text into current_status from requests where id = row_request;
  if current_status is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op in ('INSERT', 'DELETE') then
    if current_status not in ('DRAFT', 'NEEDS_INFO', 'RETURNED') then
      raise exception 'Không thêm hoặc xóa hạng mục khi đơn đang ở trạng thái %', current_status
        using errcode = 'check_violation';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if (new.request_id, new.quantity, new.unit_price, new.vat_rate, new.amount, new.tax_amount, new.total_amount)
     is distinct from (old.request_id, old.quantity, old.unit_price, old.vat_rate, old.amount, old.tax_amount, old.total_amount)
     and current_status not in ('DRAFT', 'NEEDS_INFO', 'RETURNED') then
    raise exception 'Không sửa số tiền đề nghị khi đơn đang ở trạng thái %', current_status using errcode = 'check_violation';
  end if;
  if (new.approved_quantity, new.approved_unit_price, new.approved_total_amount)
     is distinct from (old.approved_quantity, old.approved_unit_price, old.approved_total_amount)
     and current_status in ('APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED') then
    raise exception 'Số được duyệt đã khóa khi đơn ở trạng thái %', current_status using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists request_items_guard on request_items;
create trigger request_items_guard before insert or update or delete on request_items
  for each row execute function finance_guard_item();

create or replace function finance_guard_request() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.code is not null then
      raise exception 'Đơn % đã gửi là hồ sơ lưu trữ, không được xóa', old.code using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if old.approved_amount is not null
     and (new.subtotal_amount, new.tax_amount, new.total_amount, new.approved_amount, new.payable_amount)
       is distinct from (old.subtotal_amount, old.tax_amount, old.total_amount, old.approved_amount, old.payable_amount) then
    raise exception 'Đơn % đã duyệt bị khóa số tiền; muốn đổi phải làm đơn điều chỉnh', old.code
      using errcode = 'check_violation';
  end if;
  if new.paid_amount <> old.paid_amount and new.approved_amount is null then
    raise exception 'Đơn % chưa duyệt, không ghi nhận chi tiền được', old.code using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists requests_finance_guard on requests;
create trigger requests_finance_guard before update or delete on requests
  for each row execute function finance_guard_request();
`;

type Executor = Pick<typeof db, "execute">;

export async function ensureFinanceGuards(executor: Executor) {
  await executor.execute(sql.raw(FINANCE_GUARDS_SQL));
}
