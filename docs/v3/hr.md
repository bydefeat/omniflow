# OmniFlow v3: nghiệp vụ nhân sự

Phần này đưa vào hệ thống các quy định về ngày phép, giờ làm thêm, thời hạn xử lý đơn và ủy quyền khi nghỉ. Nhờ vậy đơn nghỉ và đơn làm thêm giờ được kiểm tra theo luật ngay khi gửi, không cần phòng nhân sự tra sổ phép hay đếm giờ bằng tay.

## 1. Ngày phép năm

**Căn cứ:** Bộ luật Lao động 2019 (BLLĐ), Điều 113, 114, 115; Nghị định 145/2020/NĐ-CP, Điều 65, 66.

| Quy tắc | Cách hệ thống làm |
|---|---|
| 12 ngày làm việc/năm trong điều kiện bình thường (Điều 113.1.a) | Mặc định 12 ngày. Ngành nặng nhọc (14, 16 ngày) thì quản trị viên nhập tay số ngày được hưởng |
| Cứ đủ 05 năm làm việc được thêm 01 ngày (Điều 114) | Thâm niên tính từ `user.seniority_from` nếu có, không thì từ ngày vào làm (`user.hired_on`), số tháng đủ tính đến 31/12 của năm xét phép, trừ thời gian nghỉ không được tính là thời gian làm việc (mục "Thời gian nghỉ không tính là thời gian làm việc" bên dưới) |
| Làm việc chưa đủ 12 tháng thì tính theo tỷ lệ số tháng (Điều 113.2, NĐ 145 Điều 66) | Người vào làm trong năm: số ngày = (12 + thâm niên) × số tháng / 12, làm tròn. Tháng vào làm được tính là một tháng nếu vào từ ngày 15 trở về trước (tương ứng mức ≥ 50% ngày làm việc của tháng) |
| Thời gian học nghề, tập nghề, thử việc, làm việc trước đó được tính là thời gian làm việc (NĐ 145 Điều 65 khoản 1, 2) | Quản trị viên nhập "Tính thâm niên từ ngày" (`user.seniority_from`) trong trang Nghỉ phép & ngày lễ. Mốc này chỉ dùng để cộng ngày theo 5 năm; tỷ lệ năm đầu vẫn theo ngày vào làm |
| Ngày phép không dùng hết có thể chuyển sang năm sau theo thỏa thuận (Điều 113.3) | Cột "Chuyển từ năm trước" do quản trị viên nhập |
| Ngày nghỉ lễ, nghỉ hằng tuần không tính vào ngày phép | Chỉ đếm ngày làm việc: thứ Hai đến thứ Sáu, trừ các ngày trong bảng `holidays` |

### Thời gian nghỉ không tính là thời gian làm việc (NĐ 145/2020 Điều 65)

Điều 65 NĐ 145/2020 liệt kê các khoảng thời gian **được coi là thời gian làm việc** để tính ngày nghỉ hằng năm. Trong đó có:

- Khoản 4: thời gian nghỉ việc không hưởng lương nếu được người sử dụng lao động đồng ý, **cộng dồn không quá 01 tháng trong 01 năm**.
- Khoản 6: thời gian nghỉ do ốm đau, **cộng dồn không quá 02 tháng trong 01 năm**.

Cách hiểu mà hệ thống áp dụng: phần vượt các mức trên không phải là thời gian làm việc. Vì vậy phần vượt (1) không được tính vào số tháng làm việc của năm khi tính phép theo tỷ lệ (Điều 113.2, NĐ 145 Điều 66), và (2) không được tính vào thâm niên để cộng ngày phép theo Điều 114.

Cách tính, nằm trong hàm thuần `excludedMonths` và `annualEntitlement` (`leave.service.ts`, có kiểm thử đơn vị):

- Chỉ lấy đơn đã duyệt bước cuối (`leave_records.status = APPROVED`) loại "Nghỉ việc riêng" (không lương) và "Nghỉ ốm". Số ngày cộng theo năm của ngày bắt đầu nghỉ.
- 01 tháng = 22 ngày làm việc (hằng số `MONTH_WORKING_DAYS`, lịch thứ Hai đến thứ Sáu). Mức được tính là thời gian làm việc: nghỉ không lương 22 ngày/năm, nghỉ ốm 44 ngày/năm.
- Số tháng bị loại của một năm = (số ngày vượt mức) / 22, có thể là số lẻ.
- Thâm niên (số năm đủ) = (số tháng đủ từ ngày vào làm đến 31/12 năm xét − tổng số tháng bị loại của năm xét và các năm trước) / 12, làm tròn xuống.
- Ngày phép được hưởng của năm = (12 + thâm niên/5) × (số tháng làm việc trong năm − số tháng bị loại của năm đó) / 12, làm tròn.
- Ví dụ: vào làm 31/12/2021, năm 2025 nghỉ không lương 44 ngày (vượt 22 ngày, tức 1 tháng). Năm 2025 được 12 × 11/12 = 11 ngày (làm tròn thành 11). Năm 2026 thâm niên còn 59 tháng (chưa đủ 5 năm) nên được 12 ngày, không phải 13.
- Ngày phép được hưởng do quản trị viên nhập tay (ghi đè) thì không tự giảm.

**Số dư** = được hưởng + chuyển từ năm trước + điều chỉnh − đã nghỉ (đơn đã duyệt).
**Khả dụng khi gửi đơn** = số dư − số ngày của các đơn khác đang chờ duyệt. Hai đơn cùng chờ duyệt nên không thể cùng được duyệt vượt số dư.

### Nghỉ nửa ngày

- Biểu mẫu LEAVE có thêm hai trường không bắt buộc: "Ngày đầu nghỉ từ" (Buổi sáng / Buổi chiều) và "Ngày cuối nghỉ đến hết" (Buổi chiều / Buổi sáng). Bỏ trống nghĩa là nghỉ cả ngày, nên đơn cũ và đơn nghỉ cả ngày không đổi.
- Số ngày = số ngày làm việc trong khoảng, trừ 0,5 nếu ngày đầu bắt đầu từ buổi chiều và trừ 0,5 nếu ngày cuối chỉ nghỉ buổi sáng (chỉ trừ khi ngày đó là ngày làm việc). Nghỉ một ngày thì chọn "Buổi chiều" ở trường đầu để nghỉ chiều, hoặc "Buổi sáng" ở trường cuối để nghỉ sáng. Chọn cả hai trong cùng một ngày thì bị chặn.
- Trùng lịch xét theo buổi: nghỉ sáng ngày X và nghỉ chiều ngày X là hai đơn hợp lệ.
- Số dư, giới hạn Điều 115 (ví dụ kết hôn 3 ngày thì 3,5 ngày bị chặn), thông báo "Còn X ngày phép", chi tiết đơn, trang quản trị và giấy nghỉ phép đều hiển thị số lẻ 0,5 theo dấu phẩy, ví dụ "(2,5 ngày làm việc)". Giấy nghỉ phép ghi rõ buổi, ví dụ "từ chiều ngày 12/04/2027 đến hết ngày 13/04/2027".
- Ủy quyền duyệt thay tự tạo vẫn tính theo cả ngày (từ 00:00 ngày đầu đến 24:00 ngày cuối).
- Số ngày được hưởng, chuyển năm, điều chỉnh do quản trị viên nhập vẫn là số nguyên.

### Vòng đời đơn nghỉ (sổ `leave_records`)

| Sự kiện | Kết quả |
|---|---|
| Gửi hoặc trình lại | Kiểm tra số dư, trùng lịch, giới hạn loại nghỉ, người nhận bàn giao. Ghi dòng `PENDING` với số ngày làm việc tính tại thời điểm gửi |
| Duyệt bước cuối | Dòng chuyển sang `APPROVED`, tức là đã trừ phép |
| Từ chối, trả lại, rút về, hủy | Xóa dòng, ngày phép được hoàn lại |
| Hủy đơn đã duyệt, giấy nghỉ phép chưa ban hành (nút "Hủy kỳ nghỉ") | Chỉ người đề xuất được hủy và chỉ trước ngày bắt đầu nghỉ. Đơn chuyển sang `CANCELLED`, giấy nghỉ phép chưa ban hành bị hủy, ngày phép được hoàn lại, ủy quyền tự tạo bị hủy, người đã duyệt nhận thông báo. Nếu kỳ nghỉ đã bắt đầu thì phải liên hệ nhân sự để điều chỉnh |
| Xin hủy đơn đã hoàn thành, giấy nghỉ phép đã ban hành (nút "Xin hủy kỳ nghỉ") | Người đề xuất gửi lý do, chỉ trước ngày bắt đầu nghỉ. Dòng sổ ghi `cancel_requested_at`, `cancel_reason`. Người duyệt bước cuối và trưởng phòng của người đề xuất nhận thông báo. Một trong hai người vào trang duyệt đơn và chọn: **Đồng ý hủy kỳ nghỉ** thì giấy nghỉ phép đã ban hành bị thu hồi (trạng thái `RECALLED`, lý do thu hồi ghi tên người xác nhận và lý do hủy; văn bản đến nội bộ sinh từ giấy cũng bị thu hồi), đơn chuyển sang `CANCELLED`, ngày phép được hoàn lại, ủy quyền tự tạo bị hủy, người đề xuất và người theo dõi nhận thông báo. **Không đồng ý hủy** (bắt buộc ghi lý do) thì xóa yêu cầu hủy và báo người đề xuất. Mọi bước ghi nhật ký quản trị (`LEAVE_CANCEL_REQUESTED`, `LEAVE_CANCEL_CONFIRMED`, `LEAVE_CANCEL_REJECTED`). Nếu kỳ nghỉ đã bắt đầu thì không đồng ý hủy được nữa |
| Rút ngắn kỳ nghỉ đã duyệt, giấy nghỉ phép chưa ban hành (nút "Rút ngắn kỳ nghỉ", `shortenApprovedLeave`) | Người đề xuất chọn ngày kết thúc mới: không trước ngày bắt đầu, không trước hôm nay, phải trước ngày kết thúc hiện tại; dùng được cả khi kỳ nghỉ đang diễn ra. Ngày cuối mới nghỉ trọn ngày (bỏ "chỉ buổi sáng" của ngày cuối cũ). Dòng sổ cập nhật `end_date`, `days` (tính lại theo nửa ngày và ngày lễ, `shortenedLeave`), tức là hoàn lại số ngày làm việc bị bỏ; biểu mẫu đơn cập nhật theo. Ủy quyền tự tạo còn hiệu lực kết thúc lúc 0 giờ ngày sau ngày kết thúc mới, người được ủy quyền nhận thông báo. Người đã duyệt và người theo dõi nhận thông báo kèm lý do; nhật ký `LEAVE_SHORTENED`. Đơn đã hoàn thành (đã cấp giấy nghỉ phép) bị chặn kèm hướng dẫn xin hủy rồi lập đơn mới, để giấy đã ban hành không lệch với sổ |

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
- Giấy nghỉ phép (GIAY_NGHI_PHEP) ghi khoảng nghỉ theo buổi, "(N ngày làm việc)" và họ tên người nhận bàn giao.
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

## 6. Thay đổi cơ sở dữ liệu (bảng `leave_records`)

| Thay đổi | Ý nghĩa |
|---|---|
| `days` đổi từ `integer` sang `numeric(4,1)`, thêm ràng buộc `leave_records_days_half_step` (`days * 2 = trunc(days * 2)`) | Số ngày theo bước 0,5 |
| Thêm `starts_afternoon boolean not null default false`, `ends_morning boolean not null default false` | Ngày đầu nghỉ từ buổi chiều, ngày cuối chỉ nghỉ buổi sáng |
| Thêm `cancel_requested_at timestamptz`, `cancel_reason varchar(500)`, ràng buộc `leave_records_cancel_reason` (hai cột cùng có hoặc cùng trống) | Yêu cầu hủy kỳ nghỉ đã cấp giấy đang chờ xác nhận |

Bổ sung v4 (chưa có migration, điều phối viên sinh): `user.seniority_from date` (để trống thì lấy `hired_on`).

```sql
ALTER TABLE "user" ADD COLUMN "seniority_from" date;
```

Không cần chuyển dữ liệu: số nguyên cũ đổi sang `numeric` giữ nguyên giá trị, các cột mới có giá trị mặc định là nghỉ cả ngày và không có yêu cầu hủy. Seed tự thêm hai trường chọn buổi vào biểu mẫu LEAVE ở cơ sở dữ liệu cũ (chèn sau trường "Thời gian nghỉ", chạy lại nhiều lần không thêm trùng).

## 7. Điểm còn hạn chế

- Thời gian làm việc trước đó, học nghề, thử việc được tính bằng một mốc "Tính thâm niên từ" do quản trị viên nhập; khoảng gián đoạn giữa các thời kỳ phải tự trừ khi chọn mốc. Chưa có loại nghỉ tai nạn lao động, bệnh nghề nghiệp (khoản 5, giới hạn 6 tháng).
- Đơn nghỉ không lương hoặc nghỉ ốm trải qua hai năm được cộng hết vào năm của ngày bắt đầu khi xét Điều 65.
- Rút ngắn chỉ áp dụng cho đơn đã duyệt chưa cấp giấy nghỉ phép; đơn đã cấp giấy phải xin hủy rồi lập đơn mới. Chưa kéo dài kỳ nghỉ (phải lập đơn bổ sung).
- Đơn nghỉ đã gửi trước khi nâng cấp chưa có dòng sổ. Khi đơn đó được duyệt, hệ thống ghi sổ mà không chặn.
