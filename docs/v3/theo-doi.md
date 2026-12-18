# OmniFlow v3 — Theo dõi, nhắc việc, tìm kiếm

Mảng này trả lời bốn câu hỏi mà ở văn phòng giấy tờ người ta phải đi hỏi trực tiếp: **hồ sơ đang ở đâu, ai đang giữ, đã nằm đó bao lâu, và tôi phải làm gì hôm nay**. Hệ thống tự nhắc qua thông báo trong ứng dụng và email, quản lý xem được tình hình đơn vị, và mọi người tìm được hồ sơ bằng một ô tìm kiếm.

## 1. "Đang ở đâu"

- **Danh sách "Đơn của tôi"** và **danh sách đơn của quản trị** có thêm cột *Đang ở đâu*: tên bước, người đang giữ (kèm người được ủy quyền đang duyệt thay, ví dụ `Bùi Văn Khánh (ủy quyền: Đặng Thu Trang)`) và thời gian đã chờ; quá hạn thì chữ đỏ.
- **Trang chi tiết đơn** (người đề nghị, người duyệt, quản trị) có dòng tóm tắt:
  `Đang chờ: Kế toán kiểm tra — Ngô Thị Lan, Bùi Văn Khánh — 1 ngày 3 giờ — hạn 20/12/2026 10:00`.
- Hệ thống không dừng ở bước duyệt cuối cùng:
  - Đơn **bị trả lại**: `Chờ người đề xuất bổ sung — <người đề nghị>`.
  - Đơn **đã duyệt, văn bản đầu ra chưa ban hành**: hiện trạng thái văn bản (chờ ký nháy, chờ ký ban hành, chờ văn thư cấp số…) và người đang giữ (người ký, lãnh đạo đơn vị hoặc Văn thư).
  - Đơn **đã duyệt, chưa chi xong**: `Chờ chi tiền` hoặc `Đang chi tiền (đã chi một phần)` — Phòng Kế toán.
- Mã nguồn: `approvals.whereabouts.ts` (quy tắc suy ra vị trí, có unit test), `approvals.tracking.ts` (truy vấn hàng loạt theo danh sách mã đơn, tính thời gian chờ bằng `now()` của Postgres), `components/whereabouts.tsx`.

## 2. Văn bản đầu ra và thanh toán ngay trên trang đơn

- Nếu đơn đã sinh văn bản đi (`outgoing_documents.request_id`), trang chi tiết đơn có thẻ **Văn bản đầu ra**: loại, trích yếu, trạng thái, số/ký hiệu, người ký, thời điểm ký/ban hành, nút **Xem PDF**, **Tải về** (dùng route `/api/documents/[id]/pdf` sẵn có) và **Mở văn bản**. Người không thuộc danh sách được xem văn bản chỉ thấy trạng thái, không thấy liên kết.
- Khi duyệt xong và hệ thống sinh văn bản, **người ký nhận thông báo + email "Văn bản chờ bạn ký"** (gắn ở `approvals.hooks.onFinalApproved`, cùng giao dịch).
- Trang đơn của người đề nghị có thẻ **Thanh toán**: trạng thái chi (Chưa chi / Chi một phần / Đã chi đủ), số đã chi trên số phải chi, danh sách phiếu chi kèm trạng thái và liên kết.

## 3. Thông báo và email cho mọi luồng

Tất cả thông báo trong ứng dụng giờ đi qua `notifications.service.notifyUsers`: ghi thông báo cho người dùng còn hoạt động (bỏ tài khoản bị khóa) và **xếp email vào hàng đợi `email_outbox`** trong cùng giao dịch (giống luồng duyệt đơn). Hệ thống chưa có cài đặt "tắt email" theo người dùng nên chưa có gì để tôn trọng; khi thêm, chỉ cần lọc trong hàm này.

| Sự kiện | Người nhận |
|---|---|
| Văn bản đi / đến (trình ký nháy, kiểm tra thể thức, chờ ký, cấp số, giao xử lý, trả lại…) | như trước, nay có thêm email |
| Hồ sơ trình ký số (đến lượt ký, bị từ chối, hoàn tất) | như trước, nay có thêm email |
| Văn bản đầu ra sinh từ đơn | người ký |
| Lập phiếu chi | Kế toán trưởng, Tổng giám đốc (trừ người đề nghị, người lập) |
| Phiếu chi đủ hai chữ ký | Thủ quỹ (tiền mặt) hoặc Thủ quỹ + Kế toán (chuyển khoản), trừ người đã liên quan |
| Đã chi tiền | Người đề nghị |

### Nhắc việc định kỳ (`scripts/sla-reminders.ts`, chạy theo `deploy/omniflow-sla.timer`)

Ngoài leo thang và nhắc lượt duyệt quá hạn có sẵn, script chạy thêm (`notifications.reminders.ts`):

1. **Văn bản đến sắp/quá hạn xử lý** (trạng thái *Đang xử lý*, còn ≤ 2 ngày hoặc đã quá hạn): nhắc người chủ trì (cá nhân; nếu giao cho phòng thì trưởng phòng; phòng chưa có trưởng phòng thì cả phòng). Khi đã quá hạn, báo thêm lãnh đạo đã chỉ đạo.
2. **Hồ sơ trình ký số tồn đọng** quá 3 ngày ở một người ký: nhắc người đó.
3. **Tạm ứng quá hạn hoàn ứng** (đã chi tạm ứng, quá ngày phải hoàn): nhắc người tạm ứng và Kế toán trưởng.

**Chống nhắc trùng:** bảng mới `reminder_log (kind, item_id, day)` có khóa duy nhất; mỗi lần nhắc chèn một dòng `on conflict do nothing` trong cùng giao dịch với thông báo. Timer chạy mỗi giờ nhưng mỗi hồ sơ chỉ được nhắc một lần mỗi ngày.

## 4. Tổng quan đơn vị (`/workspace/unit`)

- **Ai thấy:** trưởng phòng (`departments.head_id`) thấy phòng mình; Tổng giám đốc và quản trị thấy toàn công ty, lọc được theo phòng. Menu "Tổng quan đơn vị" chỉ hiện với những người này; người khác vào thẳng đường dẫn sẽ nhận trang "Không có quyền truy cập".
- **Nội dung theo năm:** số đơn theo trạng thái; danh sách lượt duyệt đang quá hạn kèm người đang giữ và số giờ/ngày trễ; thời gian trung bình từ lúc gửi đến khi có kết quả theo loại đơn; chi tiêu so với ngân sách (kế hoạch, đã chi, đang giữ chỗ, còn lại, % sử dụng — dùng lại `getBudgetReport`).
- **Xuất CSV** (`/api/exports/unit-overview`): toàn bộ đơn của đơn vị trong năm kèm bước hiện tại, người đang giữ, thời gian chờ, quá hạn.
- Đi kèm, quy tắc xem đơn (`canViewRequest`, nay dựa trên `requestVisibility`) cho phép **trưởng phòng mở các đơn đã gửi của phòng mình** và **Tổng giám đốc mở mọi đơn**, để các dòng trong bảng tổng quan bấm vào được.

## 5. Việc cần làm và huy hiệu đếm

- Trang **Tổng quan** của mọi người có thẻ **Việc cần làm** gom tất cả việc đang chờ chính mình: duyệt đơn, được xin ý kiến, văn bản đi cần ký nháy/ký ban hành/kiểm tra thể thức/cấp số, văn bản đến chờ chỉ đạo hoặc xử lý, hồ sơ trình ký số đến lượt, phiếu chi chờ mình ký (KTT, TGĐ) hoặc chờ chi (thủ quỹ, kế toán thanh toán), tạm ứng của mình đã quá hạn hoàn. Lọc theo nhóm, có đánh dấu quá hạn.
- Thanh bên có **huy hiệu đếm** cho Chờ tôi duyệt, Văn bản đi, Văn bản đến, Trình ký, Sổ phiếu chi.
- **Lỗi huy hiệu "Chờ tôi duyệt" vẫn hiện 1 sau khi duyệt xong:** có hai nguyên nhân — (1) bộ đếm cũ cộng cả lượt *xin ý kiến chưa trả lời* trong khi danh sách chỉ có lượt duyệt; (2) số đếm được cache phía trình duyệt 30 giây và không làm mới khi chuyển trang. Bộ đếm mới (`InboxBadge`, `getMyInboxCounts`) đếm đúng tập của danh sách (xin ý kiến chuyển sang thẻ Việc cần làm), làm mới mỗi lần đổi trang, khi quay lại cửa sổ và mỗi 30 giây.
- Trang **Trình ký** nhắc khi người dùng còn văn bản đi chờ xử lý (văn bản ký từ đơn như giấy nghỉ phép nằm ở Văn bản đi, không phải ở hồ sơ trình ký số) và dẫn sang đó.

## 6. Tìm kiếm chung (`/workspace/search`)

- Ô tìm kiếm trên thanh đầu trang tìm trong: mã/tiêu đề đơn; số ký hiệu/trích yếu/mã tra cứu văn bản đi; số ký hiệu gốc/trích yếu/nơi gửi/số đến văn bản đến; số phiếu chi/lý do chi/mã đơn của phiếu chi.
- **Chỉ trả về những gì người dùng được xem**, dùng lại đúng quy tắc của từng phân hệ: `requestVisibility` (cũng là quy tắc của trang chi tiết đơn), `outgoingVisibility`/`incomingVisibility` của văn thư, quyền tài chính (người có vai trò tài chính thấy mọi phiếu chi, người khác chỉ thấy phiếu chi của đơn mình hoặc trả tiền cho mình).
- **Tìm không dấu:** nếu Postgres đã cài extension `unaccent` thì so khớp `unaccent(cột) ilike unaccent(từ khóa)` (gõ "da nang" ra "Đà Nẵng"); nếu chưa có thì tự lùi về `ilike` thường. Cần thêm vào migration: `CREATE EXTENSION IF NOT EXISTS unaccent;`.

## Thay đổi cơ sở dữ liệu (chưa sinh migration)

- Bảng mới `reminder_log` trong `notifications.schema.ts`.
- Đề nghị bật extension `unaccent`.

## Kiểm thử

- Unit: `src/modules/approvals/approvals.whereabouts.test.ts` (suy ra vị trí, định dạng thời gian chờ, mốc nhắc văn bản đến).
- E2E: `scripts/e2e/v3-track.spec.ts` — cột/tóm tắt "đang ở đâu", tìm không dấu và phân quyền tìm kiếm, tổng quan đơn vị + CSV + chặn nhân viên, thông báo người ký và thẻ văn bản đầu ra, huy hiệu khớp danh sách sau khi duyệt, nhắc văn bản đến/trình ký không trùng trong ngày, luồng phiếu chi (báo ký, báo chi, báo đã chi, thẻ thanh toán) và nhắc tạm ứng quá hạn.
