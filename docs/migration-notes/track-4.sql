-- Track 4 (tài chính): chuyển dữ liệu tiền sang VNĐ số nguyên và hạng mục có thuế GTGT.
--
-- Thứ tự chạy trên CSDL đang có dữ liệu (đã sao lưu trước):
--   1. psql -v ON_ERROR_STOP=1 -f docs/migration-notes/track-4.sql      (phần A, trong một giao dịch)
--   2. npx drizzle-kit push                                             (tạo bảng tài chính, ràng buộc check, chỉ mục)
--      Lưu ý: drizzle-kit hỏi tương tác (không chạy được khi không có TTY) vì ràng buộc unique cũ của approval_steps
--      bị nhận là mới trên bảng có dữ liệu. Đã thử: chuyển tạm dữ liệu approval_steps sang schema khác, push, chép lại.
--   3. npm run db:seed  (hoặc chạy phần B bên dưới)                      (trigger chỉ ghi thêm / bất biến)
--
-- Quy ước chuyển đổi:
--   * numeric(18,2) -> numeric(18,0): làm tròn nửa lên đến đồng (round() của PostgreSQL với số không âm).
--     Mọi dòng bị làm tròn được liệt kê bằng NOTICE trước khi đổi.
--   * Hạng mục cũ không có thuế suất -> vat_rate = 'KCT', tiền thuế 0, tiền sau thuế = tiền trước thuế.
--   * Đơn đã gửi (không còn DRAFT): chốt số được duyệt = số đề nghị (như hook onSubmitted).
--   * Đơn đã duyệt trước khi lên hệ thống: approved = total, payable = 0, payment_status = NOT_REQUIRED.
--     Lý do: các đơn này đã được chi ngoài hệ thống; đưa vào hàng chờ chi sẽ có nguy cơ chi hai lần.
--     Kế toán rà soát danh sách in ra ở cuối phần A; đơn nào thật sự chưa chi thì lập đơn mới.
--   * Đơn đang chờ duyệt không có dòng giữ chỗ ngân sách; khi duyệt xong, onFinalApproved sẽ giữ chỗ phần phải chi.

-- ===================== PHẦN A: chuyển dữ liệu (chạy TRƯỚC drizzle-kit push) =====================
begin;

do $$
declare r record;
begin
  for r in select id, request_id, unit_price, quantity * unit_price as amount from request_items
           where unit_price <> round(unit_price) or quantity * unit_price <> round(quantity * unit_price) loop
    raise notice 'Hạng mục % (đơn %): đơn giá %, thành tiền % sẽ được làm tròn đến đồng', r.id, r.request_id, r.unit_price, r.amount;
  end loop;
  for r in select id, code, total_amount from requests where total_amount <> round(total_amount) loop
    raise notice 'Đơn % (%): tổng % sẽ được tính lại từ hạng mục', coalesce(r.code, 'nháp'), r.id, r.total_amount;
  end loop;
end $$;

alter table request_items drop column amount;
alter table request_items alter column unit_price type numeric(18, 0) using round(unit_price);
alter table request_items
  add column vat_rate varchar(3) not null default 'KCT',
  add column amount numeric(18, 0),
  add column tax_amount numeric(18, 0),
  add column total_amount numeric(18, 0),
  add column approved_quantity numeric(10, 2),
  add column approved_unit_price numeric(18, 0),
  add column approved_amount numeric(18, 0),
  add column approved_tax_amount numeric(18, 0),
  add column approved_total_amount numeric(18, 0),
  add column reduction_reason varchar(500);

update request_items set amount = round(quantity * unit_price), tax_amount = 0, total_amount = round(quantity * unit_price);

alter table request_items
  alter column amount set not null,
  alter column tax_amount set not null,
  alter column total_amount set not null;

update request_items i
set approved_quantity = i.quantity,
    approved_unit_price = i.unit_price,
    approved_amount = i.amount,
    approved_tax_amount = i.tax_amount,
    approved_total_amount = i.total_amount
from requests r
where r.id = i.request_id and r.status <> 'DRAFT';

do $$ begin
  create type payment_status as enum ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'NOT_REQUIRED');
exception when duplicate_object then null;
end $$;

alter table requests alter column total_amount type numeric(18, 0) using round(total_amount);
alter table requests
  add column subtotal_amount numeric(18, 0),
  add column tax_amount numeric(18, 0),
  add column approved_amount numeric(18, 0),
  add column payable_amount numeric(18, 0),
  add column paid_amount numeric(18, 0) not null default 0,
  add column payment_status payment_status;

update requests r
set subtotal_amount = s.amount, tax_amount = s.tax, total_amount = s.total
from (
  select request_id, sum(amount) as amount, sum(tax_amount) as tax, sum(total_amount) as total
  from request_items group by request_id
) s
where s.request_id = r.id;

update requests set subtotal_amount = total_amount, tax_amount = 0
where id not in (select request_id from request_items) and total_amount is not null;

update requests
set approved_amount = total_amount, payable_amount = 0, payment_status = 'NOT_REQUIRED'
where status = 'APPROVED' and total_amount is not null;

alter table request_revisions alter column total_amount type numeric(18, 0) using round(total_amount);

do $$
declare r record;
begin
  for r in select code, title, approved_amount from requests where payment_status = 'NOT_REQUIRED' order by code loop
    raise notice 'Đơn đã duyệt trước khi lên hệ thống (không đưa vào hàng chờ chi): % – % – %', r.code, r.title, r.approved_amount;
  end loop;
end $$;

commit;

-- ===================== PHẦN B: trigger bảo vệ (chạy SAU drizzle-kit push) =====================
-- Giống hệt FINANCE_GUARDS_SQL trong src/modules/finance/finance.guards.ts (seed tự chạy ensureFinanceGuards).
-- Chạy tay: psql -v ON_ERROR_STOP=1 -f docs/migration-notes/track-4-guards.sql
