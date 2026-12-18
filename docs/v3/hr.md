# OmniFlow v3: nghiệp vụ nhân sự

Phần này đưa vào hệ thống các quy định về ngày phép, giờ làm thêm, thời hạn xử lý đơn và ủy quyền khi nghỉ. Nhờ vậy đơn nghỉ và đơn làm thêm giờ được kiểm tra theo luật ngay khi gửi, không cần phòng nhân sự tra sổ phép hay đếm giờ bằng tay.

## 1. Ngày phép năm

**Căn cứ:** Bộ luật Lao động 2019 (BLLĐ), Điều 113, 114, 115; Nghị định 145/2020/NĐ-CP, Điều 65, 66.

| Quy tắc | Cách hệ thống làm |
|---|---|
| 12 ngày làm việc/năm trong điều kiện bình thường (Điều 113.1.a) | Mặc định 12 ngày. Ngành nặng nhọc (14, 16 ngày) thì quản trị viên nhập tay số ngày được hưởng |
| Cứ đủ 05 năm làm việc được thêm 01 ngày (Điều 114) | Thâm niên tính theo ngày vào làm (`user.hired_on`), số năm đủ tính đến 31/12 của năm xét phép |
| Làm việc chưa đủ 12 tháng thì tính theo tỷ lệ số tháng (Điều 113.2, NĐ 145 Điều 66) | Người vào làm trong năm: số ngày = (12 + thâm niên) × số tháng / 12, làm tròn. Tháng vào làm được tính là một tháng nếu vào từ ngày 15 trở về trước (tương ứng mức ≥ 50% ngày làm việc của tháng) |
| Ngày phép không dùng hết có thể chuyển sang năm sau theo thỏa thuận (Điều 113.3) | Cột "Chuyển từ năm trước" do quản trị viên nhập |
| Ngày nghỉ lễ, nghỉ hằng tuần không tính vào ngày phép | Chỉ đếm ngày làm việc: thứ Hai đến thứ Sáu, trừ các ngày trong bảng `holidays` |

**Số dư** = được hưởng + chuyển từ năm trước + điều chỉnh − đã nghỉ (đơn đã duyệt).
**Khả dụng khi gửi đơn** = số dư − số ngày của các đơn khác đang chờ duyệt. Hai đơn cùng chờ duyệt nên không thể cùng được duyệt vượt số dư.

### Vòng đời đơn nghỉ (sổ `leave_records`)

| Sự kiện | Kết quả |
|---|---|
| Gửi hoặc trình lại | Kiểm tra số dư, trùng lịch, giới hạn loại nghỉ, người nhận bàn giao. Ghi dòng `PENDING` với số ngày làm việc tính tại thời điểm gửi |
| Duyệt bước cuối | Dòng chuyển sang `APPROVED`, tức là đã trừ phép |
| Từ chối, trả lại, rút về, hủy | Xóa dòng, ngày phép được hoàn lại |
| Hủy đơn đã duyệt (nút "Hủy kỳ nghỉ") | Chỉ người đề xuất được hủy và chỉ trước ngày bắt đầu nghỉ. Đơn chuyển sang `CANCELLED`, ngày phép được hoàn lại, ủy quyền tự tạo bị hủy, người đã duyệt nhận thông báo. Nếu kỳ nghỉ đã bắt đầu thì phải liên hệ nhân sự để điều chỉnh |

Số ngày được lưu vào sổ lúc gửi đơn. Vì vậy nếu sau đó quản trị viên sửa lịch nghỉ lễ thì các đơn đã gửi không bị tính lại.

### Các loại nghỉ

| Loại nghỉ | Trừ phép năm | Giới hạn | Căn cứ |
|---|---|---|---|
| Nghỉ phép năm | Có | Không vượt số dư khả dụng; không trải qua hai năm (phải tách đơn) | Điều 113 |
| Nghỉ ốm | Không | Không | Luật BHXH: chế độ ốm đau do BHXH chi trả |
| Nghỉ việc riêng (không lương) | Không | Không | Điều 115.3 |
| Nghỉ việc riêng có lương: bản thân kết hôn | Không | 3 ngày | Điều 115.1.a |
| Nghỉ việc riêng có lương: con kết hôn | Không | 1 ngày | Điều 115.1.b |
| Nghỉ việc riêng có lương: cha mẹ (cả bên vợ/chồng), vợ/chồng, con chết | Không | 3 ngày | Điều 115.1.c |

Mọi loại nghỉ của cùng một người đều không được trùng ngày nhau, kể cả đơn đang chờ duyệt.

### Hiển thị

- Biểu mẫu tạo đơn: khi chọn loại đơn có trường `leaveKind` và `leaveDates`, biểu mẫu hiện "Còn X ngày phép năm Y" cùng số ngày làm việc của đơn và báo lỗi ngay nếu vượt số dư.
- Chi tiết đơn (của người đề xuất và của người duyệt): loại nghỉ, số ngày làm việc và số dư hiện tại của người đề xuất.
- Trang Tổng quan và Hồ sơ của nhân viên có thẻ "Ngày phép năm".
- Giấy nghỉ phép (GIAY_NGHI_PHEP) ghi "(N ngày làm việc)" và họ tên người nhận bàn giao.
- Quản trị → Nghỉ phép & ngày lễ: xem số dư theo năm; sửa ngày vào làm, số ngày được hưởng (ghi đè cách tính theo luật), số ngày chuyển, điều chỉnh ±; quản lý ngày nghỉ lễ. Mọi thay đổi đều ghi nhật ký quản trị.

## 2. Ngày nghỉ lễ (bảng `holidays`)

**Căn cứ:** BLLĐ 2019 Điều 112 và thông báo lịch nghỉ hằng năm của Bộ Nội vụ (trước đây là Bộ LĐ-TB&XH). Khi ngày lễ trùng ngày nghỉ hằng tuần thì được nghỉ bù vào ngày làm việc kế tiếp (Điều 111.3).

- **Năm 2026** (theo lịch đã công bố): 1/1; Tết Bính Ngọ từ 16/2 đến 20/2 (5 ngày làm việc, kỳ nghỉ thực tế từ 14/2 đến 22/2); nghỉ bù Giỗ Tổ 27/4 (vì 26/4 là Chủ nhật); 30/4; 1/5; Quốc khánh 1/9 và 2/9; Ngày Văn hóa Việt Nam 24/11.
- **Năm 2027:** các ngày cố định 1/1, 30/4, nghỉ bù 3/5 (vì 1/5 là thứ Bảy), 2/9 cùng ngày liền kề 3/9, và 24/11 được đánh dấu "Chính thức". Tết Đinh Mùi (dự kiến 5/2 và từ 8/2 đến 11/2) cùng Giỗ Tổ (dự kiến 16/4) được đánh dấu "Dự kiến". Khi có thông báo chính thức, quản trị viên sửa ngày hoặc bấm "Xác nhận".
- Lịch nghỉ đổi ngày (hoán đổi ngày làm việc) chỉ áp dụng cho khối hành chính nhà nước, nên không đưa vào. Doanh nghiệp tự thêm hoặc xóa ngày nghỉ của mình trên trang quản trị.

## 3. Hạn xử lý (SLA) theo giờ làm việc

- Giờ làm việc: thứ Hai đến thứ Sáu, 08:00 đến 17:00 giờ Việt Nam (UTC+7, 9 giờ/ngày), không tính ngày lễ. Hàm thuần `addWorkingHours` nằm trong `src/shared/libs/work-calendar.lib.ts`. `computeDueAt(from, slaHours, holidays)` gọi hàm này.
- Áp dụng cho hạn xử lý của từng lượt duyệt (`approvals.due_at`), hạn của lượt duyệt mới sau khi leo thang, và thời điểm leo thang `escalateAfterHours` (trước đây tính bằng `created_at + N giờ` lịch).
- Ví dụ: giao lúc 14:00 thứ Sáu với SLA 24 giờ làm việc. Thứ Sáu còn 3 giờ, thứ Hai 9 giờ, thứ Ba 9 giờ, thứ Tư 3 giờ, nên hạn là **11:00 thứ Tư**. Nếu thứ Hai là ngày lễ thì hạn là 11:00 thứ Năm. Giao ngoài giờ hoặc vào cuối tuần thì bắt đầu tính từ 08:00 ngày làm việc kế tiếp.
- Hạn của các lượt duyệt đã tạo trước khi nâng cấp giữ nguyên.

## 4. Bàn giao và ủy quyền duyệt thay khi nghỉ

- Thêm kiểu trường biểu mẫu `user` ("Chọn người trong công ty"), cho chọn trong danh sách nhân viên đang hoạt động. Trường "Người nhận bàn giao" của loại đơn LEAVE chuyển sang kiểu này. Seed tự nâng cấp biểu mẫu LEAVE ở cơ sở dữ liệu cũ (đổi kiểu trường và bổ sung các loại nghỉ còn thiếu).
- Thêm kiểu trường `time` (HH:mm), dùng cho đơn làm thêm giờ.
- Khi đơn nghỉ được duyệt bước cuối mà người nghỉ là người duyệt (giữ vai trò phê duyệt, là trưởng phòng hoặc có nhân viên cấp dưới), hệ thống tự tạo ủy quyền từ người đó sang người nhận bàn giao. Ủy quyền có hiệu lực từ 00:00 ngày đầu nghỉ đến 24:00 ngày cuối nghỉ (giờ Việt Nam). Người nhận và người nghỉ đều được thông báo.
- Hệ thống không tạo ủy quyền, chỉ gửi thông báo cho người nghỉ, trong các trường hợp: chưa chọn người nhận bàn giao, người nhận đã bị khóa, hoặc người nghỉ đã có ủy quyền khác trùng thời gian (ràng buộc `delegations_no_overlap`, thực hiện trong savepoint nên không làm hỏng giao dịch duyệt).
- Hủy kỳ nghỉ thì ủy quyền tự tạo cũng bị hủy và người được ủy quyền nhận thông báo.

## 5. Đề nghị làm thêm giờ (loại đơn OVERTIME)

**Căn cứ:** BLLĐ 2019 Điều 107; NĐ 145/2020 Điều 60, 61 (tổng giờ bình thường và làm thêm không quá 12 giờ/ngày); NĐ 145/2020 Điều 62 (trần 300 giờ/năm cho một số ngành, nghề; hệ thống áp dụng mức chung 200 giờ).

- Biểu mẫu gồm: Ngày làm thêm, Từ giờ, Đến giờ (trong cùng một ngày). Nội dung công việc ghi ở phần Lý do.
- Lộ trình duyệt: quản lý trực tiếp rồi trưởng phòng. Nếu một người giữ cả hai vai trò thì bước thứ hai tự bỏ qua.
- Khi gửi, hệ thống kiểm tra:
  - Ngày làm việc: tối đa 4 giờ/ngày, tức 50% của 8 giờ làm việc bình thường, cộng cả các đơn khác cùng ngày.
  - Ngày nghỉ hằng tuần và ngày lễ: tối đa 12 giờ/ngày.
  - Tối đa 40 giờ/tháng và 200 giờ/năm.
  - Số giờ đã có gồm đơn đã duyệt, đã hoàn thành và đang chờ duyệt của cùng người. Tính cả đơn đang chờ để hai đơn gửi cùng lúc không thể cùng được duyệt vượt trần.

## 6. Điểm còn hạn chế

- Chưa hỗ trợ nghỉ nửa ngày. Số ngày phép là số nguyên.
- Thâm niên tính từ một ngày vào làm duy nhất. Thời gian nghỉ không lương quá giới hạn của Điều 65 NĐ 145 chưa được trừ khỏi thâm niên.
- Đơn đã ở trạng thái Hoàn thành (giấy nghỉ phép đã ban hành) không tự hủy được. Văn thư thu hồi giấy nghỉ phép rồi nhân sự điều chỉnh số dư.
- Đơn nghỉ đã gửi trước khi nâng cấp chưa có dòng sổ. Khi đơn đó được duyệt, hệ thống ghi sổ mà không chặn.
