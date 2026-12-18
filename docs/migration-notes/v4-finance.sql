-- Tài chính sau v3: định khoản phiếu chi, cách xác nhận chữ ký phiếu chi, xác nhận biên bản nghiệm thu.
-- Phần DDL do drizzle-kit sinh từ *.schema.ts; bản dưới đây để đối chiếu.
-- Sau khi migrate, chạy lại seed (ensureFinanceGuards) hoặc track-4-guards.sql để cập nhật trigger finance_guard_voucher:
-- định khoản khóa từ chữ ký đầu tiên, cách xác nhận chữ ký không đổi được.

alter table finance_type_settings add column debit_account varchar(10);
alter table finance_type_settings add constraint finance_type_settings_debit_account
  check (debit_account is null or debit_account ~ '^[1-9][0-9]{2,5}$');

alter table payment_vouchers add column chief_sign_method varchar(8);
alter table payment_vouchers add column director_sign_method varchar(8);
alter table payment_vouchers add column postings jsonb;
alter table payment_vouchers add constraint payment_vouchers_sign_methods
  check ((chief_sign_method is null or (chief_sign_method in ('PIN', 'PASSWORD') and chief_signed_by_id is not null))
     and (director_sign_method is null or (director_sign_method in ('PIN', 'PASSWORD') and director_signed_by_id is not null)));
alter table payment_vouchers add constraint payment_vouchers_postings_array
  check (postings is null or jsonb_typeof(postings) = 'array');

alter table request_finance add column acceptance_confirmed_attachment_id text references attachments(id);
alter table request_finance add column acceptance_confirmed_by_id text references "user"(id);
alter table request_finance add column acceptance_confirmed_at timestamptz;
alter table request_finance add constraint request_finance_acceptance_confirmed
  check (num_nonnulls(acceptance_confirmed_attachment_id, acceptance_confirmed_by_id, acceptance_confirmed_at) in (0, 3));

-- Không điền dữ liệu cũ:
-- * Phiếu chi đã lập trước đây giữ postings = null (bản in để trống ô Nợ/Có như cũ). Không ghi định khoản hồi tố lên chứng từ đã ký.
-- * chief_sign_method/director_sign_method = null nghĩa là ký trước thay đổi này (khi đó chỉ có cách nhập lại mật khẩu); bản in ghi "Đã ký trên hệ thống".
-- * Đề nghị thanh toán đã nộp bằng biên bản tự đánh dấu mà chưa lập phiếu chi: kế toán phải xác nhận biên bản trước khi lập phiếu.
