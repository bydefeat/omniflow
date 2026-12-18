# OmniFlow v3: đủ quy trình văn phòng

v2 đã có động cơ duyệt nhiều bước, văn thư, ký số và chi tiền. v3 nối các quy trình đó thành một vòng khép kín: không còn bước nào phải cầm giấy đi lại giữa các phòng.

| Tài liệu | Nội dung |
|---|---|
| [hr.md](hr.md) | Ngày phép năm (BLLĐ Điều 113–115), nghỉ nửa ngày, thâm niên trừ nghỉ không lương vượt mức (NĐ 145 Điều 65), xin hủy kỳ nghỉ đã cấp giấy, ngày lễ, SLA tính theo giờ làm việc, bàn giao công việc → tự ủy quyền duyệt, làm thêm giờ có trần |
| [lien-thong.md](lien-thong.md) | Mua sắm → nghiệm thu → thanh toán, công tác → tạm ứng, không chi trùng; văn bản đầu ra cấu hình theo loại đơn; danh mục nhà cung cấp |
| [theo-doi.md](theo-doi.md) | Đơn đang ở đâu, ai giữ, chờ bao lâu; hộp "Việc cần làm"; email và nhắc hạn; tổng quan đơn vị; tìm kiếm toàn hệ thống |
| [hanh-chinh.md](hanh-chinh.md) | Đặt phòng họp và xe; tài sản (TSCĐ/CCDC), biên bản bàn giao ký số, khấu hao và phân bổ, kiểm kê, thanh lý qua hội đồng; hồ sơ lưu trữ (NĐ 30/2020 Chương IV), biên bản giao nhận nộp lưu, tiêu hủy hồ sơ hết hạn |

## Việc thủ công nào đã được thay

| Trước đây | Trong OmniFlow |
|---|---|
| Cầm đơn đi xin chữ ký từng phòng | Lộ trình duyệt tự tính theo số tiền, phòng ban, hạn mức; ai đang giữ đơn hiện ngay trên đơn |
| Hỏi phòng nhân sự còn bao nhiêu ngày phép | Số ngày phép còn lại hiện khi làm đơn, chặn vượt phép và trùng lịch |
| Đổi ý sau khi đã cấp giấy nghỉ phép: văn thư thu hồi giấy, nhân sự sửa sổ phép | Người nghỉ xin hủy, người duyệt cuối hoặc trưởng phòng xác nhận; giấy tự thu hồi, phép tự hoàn |
| Nghỉ phép thì đơn chờ duyệt bị treo | Người được bàn giao tự nhận ủy quyền duyệt trong những ngày nghỉ |
| Gọi điện hỏi phòng họp còn trống | Lịch phòng và lưới giờ xem được trên điện thoại; họp định kỳ đặt một lần, báo trước buổi trùng; CSDL chặn đặt trùng giờ |
| Viết giấy xin xe, chờ hành chính ký | Đặt xe sinh đơn, hành chính duyệt thì giữ lịch |
| Sổ lệnh điều xe, nhật trình ghi tay, cuối tháng cộng km và xăng | Lệnh điều xe PDF, nhật trình nhập sau chuyến, báo cáo sử dụng xe theo tháng |
| Photo quyết định mua sắm kèm đề nghị thanh toán | Lập đề nghị thanh toán từ đơn mua sắm; hệ thống trừ số đã đề nghị, chặn chi quá số được duyệt và quá hóa đơn |
| Biên bản nghiệm thu, biên bản bàn giao tài sản ký tay | Sinh PDF, ký số hai bên, tài sản đổi người giữ khi ký xong |
| Kế toán nhắn "đã chi chưa?" | Người đề nghị nhận thông báo và email khi phiếu chi được ký và chi |
| Văn thư lục tủ tìm công văn | Tìm theo số ký hiệu, trích yếu, mã đơn, mã phiếu chi; hồ sơ lưu trữ có mục lục in được |
| Trưởng phòng hỏi từng người "đơn tới đâu" | Trang Tổng quan đơn vị: đơn quá hạn, thời gian duyệt trung bình, chi tiêu so với ngân sách |

## Kịch bản demo (mật khẩu chung `Omniflow@123`)

1. **Nghỉ phép có bàn giao.** `truongphong.it` làm đơn nghỉ phép năm, chọn bàn giao `phophong.it`, thấy số ngày phép còn lại. `ceo` duyệt. Trong những ngày nghỉ, đơn chờ trưởng phòng duyệt tự chuyển cho phó phòng.
2. **Mua sắm → thanh toán.** `nhanvien.it` lập đơn mua tài sản. Lộ trình: trưởng phòng → kế toán → `cfo` → `ceo` (trên 50 triệu). Duyệt xong sinh quyết định, `vanthu` cấp số. Người đề nghị lập đề nghị thanh toán liên thông, tải biên bản nghiệm thu, `ketoan` lập phiếu chi, `ketoantruong` và `ceo` ký, `thuquy` chi. Người đề nghị nhận thông báo đã chi.
3. **Công tác → tạm ứng.** Đơn cử đi công tác được duyệt sinh quyết định; tạm ứng lập từ quyết định đó, điền sẵn số tiền.
4. **Làm thêm giờ.** Đơn quá 4 giờ ngày thường, hoặc quá 40 giờ trong tháng, bị chặn ngay khi gửi.
5. **Phòng họp và xe.** Đặt phòng trùng giờ bị từ chối. Đặt xe → `hanhchinh` duyệt → xe được giữ lịch.
6. **Tài sản.** `hanhchinh` ghi tăng tài sản từ đơn mua sắm (từ 30 triệu và dùng từ 12 tháng là TSCĐ), lập biên bản bàn giao, hai bên ký số.
7. **Hồ sơ lưu trữ.** `vanthu` lập hồ sơ, đưa công văn và đơn vào, kết thúc, nộp lưu, in mục lục văn bản.
8. **Theo dõi.** Đăng nhập `truongphong.it` hoặc `ceo`, xem "Việc cần làm", cột "Đang ở đâu", trang Tổng quan đơn vị, ô tìm kiếm.

Tài khoản mới: `hanhchinh@omniflow.local` (Quản lý hành chính).

## Triển khai

- Migration `drizzle/0015_nghiep_vu_v3.sql` chỉ thêm bảng và cột. Nó bật `btree_gist` và `unaccent`, thêm ràng buộc chống đặt trùng phòng và xe, và điền `output_document_kind` cho các loại đơn có sẵn.
- Nhắc hạn (`scripts/sla-reminders.ts`) chạy theo lịch, mỗi việc nhắc tối đa một lần mỗi ngày.

## Bổ sung sau v3 (tài chính)

- **Định khoản Nợ/Có trên phiếu chi** theo chế độ kế toán đã chốt (TT 99/2025 hoặc TT 133/2016), mặc định theo loại nghiệp vụ và người nhận, kế toán sửa được đến trước chữ ký đầu tiên, in ở ô Nợ/Có Mẫu 02-TT. Chi tiết và căn cứ: [../PHAP-LY-TAI-CHINH.md](../PHAP-LY-TAI-CHINH.md) mục 6.
- **Ký phiếu chi bằng PIN chứng thư số** như ký văn bản; người chưa có chứng thư xác nhận bằng mật khẩu, phiếu ghi rõ cách xác nhận.
- **Kế toán hoặc người duyệt xác nhận biên bản nghiệm thu** do người đề nghị tự tải lên trước khi lập phiếu chi ([lien-thong.md](lien-thong.md) mục 2).
- Bảng hạng mục: ô thuế suất mở bằng một lần bấm, gõ tên hạng mục không mất con trỏ (trước đây mỗi lần gõ, cả dòng bị dựng lại).

## Chưa làm

- Rút ngắn kỳ nghỉ đã cấp giấy nghỉ phép (hiện phải xin hủy rồi lập đơn mới); loại nghỉ tai nạn lao động, bệnh nghề nghiệp.
- Lái xe tự ghi nhật trình; lịch lặp theo tháng; xuất báo cáo xe ra Excel.
- Khấu hao theo ngày trong tháng, bút toán khấu hao; thanh lý nhiều tài sản trong một hồ sơ; tự xử lý chênh lệch kiểm kê.
- Quyết định thanh lý và quyết định hủy tài liệu chưa sinh qua văn bản đi (số quyết định nhập tay); Mục lục hồ sơ toàn phông.
- Phiếu chi mới xác nhận ô ký bằng PIN chứng thư số (người chưa có chứng thư dùng mật khẩu, có ghi rõ), chưa ký số lên nội dung phiếu; chưa có sổ cái từ định khoản phiếu chi; chưa định khoản phiếu thu.
