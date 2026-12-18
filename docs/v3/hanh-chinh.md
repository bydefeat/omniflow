# OmniFlow v3: Hành chính văn phòng

Phân hệ này thay ba việc mà văn phòng công ty thường làm bằng sổ giấy hoặc phải đi lại giữa các phòng: đặt phòng họp và xe công, quản lý tài sản kèm biên bản bàn giao, lập hồ sơ và nộp lưu. Cả ba dùng chung tài khoản, phòng ban, phê duyệt, ký số và văn thư đã có trong OmniFlow.

## 1. Đặt phòng họp và xe công (`src/modules/bookings`)

**Dữ liệu**
- `booking_resources`: phòng họp (`ROOM`: sức chứa, vị trí) và xe (`VEHICLE`: biển số, số chỗ, lái xe), có cờ đang sử dụng.
- `bookings`: người đặt, nội dung, thời gian, số người, nơi đến (bắt buộc với xe), trạng thái `PENDING | CONFIRMED | CANCELLED`, đơn đề nghị gắn kèm (`request_id`), người hủy và lý do hủy.

**Không cho đặt trùng giờ**
- Ràng buộc `EXCLUDE USING gist (resource_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE status <> 'CANCELLED'` nằm trong `docs/v3/sql/bookings_no_overlap.sql`. Seed chạy lại file này mỗi lần qua `ensureBookingGuards` nên lệnh không lỗi khi chạy lặp. Hai người bấm đặt cùng lúc thì CSDL chỉ nhận một lượt, người còn lại nhận thông báo "Khung giờ này đã có người đặt".
- Lịch xe đang chờ duyệt (`PENDING`) cũng giữ chỗ, nên trong lúc chờ duyệt không ai đặt chồng được.
- Ứng dụng kiểm tra thêm: không đặt lùi về quá khứ, đặt trước tối đa 180 ngày, mỗi lượt phòng tối đa 12 giờ, mỗi lượt xe tối đa 7 ngày, số người không vượt sức chứa.

**Quy trình**
- Phòng họp được xác nhận ngay.
- Xe công đi qua engine phê duyệt. Khi đặt xe, hệ thống tạo một đơn loại `VEHICLE` "Đề nghị sử dụng xe" (thông tin xe, thời gian, nơi đến, số người) rồi gửi duyệt luôn. Bước duyệt "Hành chính duyệt điều xe" giao cho vai trò `office_manager` (Quản lý hành chính). Nhờ vậy việc duyệt xe có sẵn thông báo, hạn xử lý, ủy quyền, lịch sử và nhật ký như mọi loại đơn khác.
- Hook trong `approvals.hooks.ts`:
  - đơn được duyệt xong thì lịch xe chuyển `CONFIRMED`;
  - đơn bị từ chối hoặc bị hủy thì lịch xe chuyển `CANCELLED` và giải phóng khung giờ;
  - đơn bị trả lại hoặc rút về thì lịch vẫn được giữ.
- Người đặt hủy lịch xe đang chờ duyệt thì hệ thống hủy luôn đơn đề nghị. Quản lý hành chính được hủy lịch của bất kỳ ai, nhưng phải ghi lý do.
- Màn hình có lịch tuần dạng ma trận phòng/xe × ngày (nút "+" để đặt nhanh vào ô), tab "Lịch của tôi", và tab "Danh mục phòng & xe" dành cho Quản lý hành chính.

## 2. Tài sản và bàn giao (`src/modules/assets`)

**Dữ liệu**
- `assets`: mã, tên, nhóm, số serial, ngày đưa vào sử dụng, nguyên giá (VND), thời gian sử dụng (tháng), phân loại, người giữ, bộ phận, trạng thái `IN_USE | IN_STOCK | BROKEN | DISPOSED`, đơn mua sắm và hạng mục nguồn, biên bản bàn giao đang chờ.
- `asset_events`: lịch sử ghi tăng, bàn giao và đổi trạng thái của từng tài sản. Từ đây xem được tài sản đã qua tay những ai.
- `asset_handovers` và `asset_handover_items`: biên bản bàn giao gồm nhiều tài sản, có tình trạng từng tài sản, gắn với một hồ sơ trình ký số.

**Phân loại tự động** (`classifyAsset`, có kiểm thử đơn vị)
- Theo Điều 3 Thông tư 45/2013/TT-BTC (sửa đổi bởi Thông tư 147/2016/TT-BTC), một tài sản là TSCĐ hữu hình khi thỏa đồng thời ba điều kiện: chắc chắn thu được lợi ích kinh tế, thời gian sử dụng trên 1 năm, nguyên giá từ 30.000.000 đ trở lên.
- Tài sản không đủ ngưỡng thì theo dõi là công cụ, dụng cụ và phân bổ chi phí. Thông tư 23/2023/TT-BTC dùng cùng ngưỡng 30 triệu đ cho khối đơn vị sự nghiệp.
- Hệ thống tự gắn TSCĐ hoặc CCDC và hiện lý do cụ thể. Mã tài sản theo phân loại: `TS-năm-số` hoặc `CC-năm-số`.
- Nguyên giá nhập theo giá mua chưa gồm VAT được khấu trừ.

**Ghi tăng từ đơn mua sắm**
- Tab "Chờ ghi tăng" liệt kê các hạng mục của đơn `ASSET_BUY` đã duyệt (APPROVED hoặc COMPLETED) mà số tài sản đã ghi tăng còn ít hơn số lượng được duyệt.
- Form ghi tăng điền sẵn tên và đơn giá được duyệt. Người ghi tăng nhập ngày nhận hàng, serial và người được cấp phát cho từng chiếc; bỏ trống người được cấp phát thì tài sản vào kho.
- Hệ thống khóa hạng mục khi ghi tăng nên không ghi vượt số lượng được duyệt, kể cả khi hai người ghi cùng lúc.
- Vẫn ghi tăng trực tiếp được với tài sản có sẵn hoặc được tặng.

**Bàn giao có ký số hai bên**
1. Quản lý tài sản chọn các tài sản đang do cùng một người giữ, chọn người nhận, ghi lý do và tình trạng từng tài sản.
2. Hệ thống dựng PDF "Biên bản bàn giao tài sản" (quốc hiệu, số biên bản, Bên A, Bên B, bảng tài sản, điều khoản trách nhiệm, chỗ ký hai bên) bằng `PdfWriter` có sẵn.
3. Hệ thống tạo hồ sơ trình ký qua `createEnvelope` của module `signing`: bước 1 Bên giao, bước 2 Bên nhận.
4. Trong lúc chờ ký, tài sản bị khóa bằng `pending_handover_id`, không đưa vào biên bản khác được.
5. Khi người cuối cùng ký xong, `signing.service` gọi `onEnvelopeCompleted`: tài sản chuyển người giữ và bộ phận, ghi sự kiện `HANDED_OVER` có đường dẫn tới biên bản đã ký, và báo cho người lập biên bản. Hủy trình ký (hoặc bấm "Hủy" trong danh sách biên bản) thì gỡ khóa.
- Căn cứ: Luật Giao dịch điện tử 2023 (thông điệp dữ liệu và chữ ký điện tử có giá trị như bản giấy) và Nghị định 23/2025/NĐ-CP về chữ ký số. Chữ ký dùng chứng thư số nội bộ của OmniFlow.

**Xem theo vai trò**
- Mỗi nhân viên thấy tài sản mình đang giữ và các biên bản liên quan đến mình.
- Trưởng đơn vị thấy tài sản của đơn vị.
- Quản lý hành chính, kế toán, kế toán trưởng và admin thấy toàn bộ tài sản, được ghi tăng, lập biên bản và đổi trạng thái (thu hồi về kho, báo hỏng, thanh lý). Mỗi lần đổi trạng thái phải ghi lý do hoặc căn cứ.

## 3. Lập hồ sơ và nộp lưu (`src/modules/records`), theo Chương IV Nghị định 30/2020/NĐ-CP

**Dữ liệu**
- `case_files`: số và ký hiệu hồ sơ (duy nhất trong năm), tiêu đề, năm, thời hạn bảo quản, đơn vị lập, người lập hồ sơ, trạng thái `OPEN | CLOSED | ARCHIVED`, ai kết thúc và lúc nào, ai tiếp nhận nộp lưu và lúc nào.
- `case_file_items`: văn bản đi, văn bản đến hoặc đơn đề nghị trong hồ sơ, kèm số tờ. Mỗi văn bản chỉ nằm trong một hồ sơ, được bảo đảm bằng chỉ mục duy nhất.

**Quy trình**
- **Danh mục hồ sơ** theo năm: văn thư lập cho mọi đơn vị, trưởng đơn vị lập cho đơn vị mình, rồi giao người lập hồ sơ. Theo Nghị định 30, cá nhân được giao giải quyết công việc có trách nhiệm lập hồ sơ về công việc đó. Danh mục in được ra PDF theo các cột: số và ký hiệu hồ sơ, tên đề mục và tiêu đề hồ sơ, thời hạn bảo quản, đơn vị/người lập hồ sơ, ghi chú.
- **Thời hạn bảo quản** chọn theo các mức của Thông tư 10/2022/TT-BNV: Vĩnh viễn, 70, 50, 20, 10, 5 năm.
- **Lập hồ sơ**: người lập hồ sơ, trưởng đơn vị hoặc văn thư đưa văn bản vào hồ sơ. Người không phải văn thư chỉ chọn được văn bản thuộc đơn vị mình (văn bản đi do đơn vị soạn, văn bản đến giao cho đơn vị, đơn đề nghị của đơn vị). Văn bản được sắp theo trình tự thời gian và đánh số tờ liên tục.
- **Kết thúc hồ sơ** khi công việc xong. Sau khi kết thúc, hồ sơ không thêm hay rút văn bản được nữa. Văn thư hoặc trưởng đơn vị mở lại được khi chưa nộp lưu.
- **Nộp lưu**: chỉ văn thư (lưu trữ cơ quan) tiếp nhận được, và chỉ khi hồ sơ đã kết thúc và có văn bản. Hệ thống ghi người nhận và thời điểm. Màn hình hiện hạn nộp lưu (01 năm kể từ khi công việc kết thúc) và cảnh báo văn thư về những hồ sơ đã quá hạn.
- **Mục lục văn bản** in ra PDF (khổ A4 ngang) với các cột: Số TT, Số và ký hiệu văn bản, Ngày tháng năm văn bản, Tác giả, Trích yếu nội dung, Tờ số, Ghi chú. Đường dẫn: `/api/records/{id}/pdf`.
- Nghị định 30/2020 bắt buộc với cơ quan, tổ chức nhà nước và doanh nghiệp nhà nước. Doanh nghiệp khác dùng làm chuẩn tham chiếu cho công tác văn thư và lưu trữ nội bộ.

## Phân quyền và điều hướng
- Vai trò mới `office_manager` (Quản lý hành chính) được thêm vào `FUNCTIONAL_ROLES`. Vai trò này duyệt đơn xe, quản lý danh mục phòng/xe và quản lý tài sản.
- Menu workspace có thêm "Phòng họp & xe", "Tài sản" và "Hồ sơ lưu trữ". Cả ba mục hiện với mọi người; nội dung bên trong lọc theo quyền.

## Dữ liệu demo (`--demo`)
- Phòng Hành chính - Quản trị (`PB_HC`) và người dùng `hanhchinh@omniflow.local` (Phan Thị Mai, Quản lý hành chính, trưởng phòng PB_HC).
- Loại đơn `VEHICLE`.
- 3 phòng họp, 2 xe và 3 lịch họp mẫu.
- 1 đơn mua sắm `ASSET_BUY` ở trạng thái đã duyệt, được tạo trực tiếp trong CSDL (không đi qua engine nên không có lượt duyệt): 2 laptop và 2 màn hình. Từ đơn này đã ghi tăng 1 laptop (TSCĐ) và 1 màn hình (CCDC); 1 laptop và 1 màn hình còn ở tab "Chờ ghi tăng".
- 3 tài sản khác: máy photocopy (TSCĐ), máy chiếu và bàn họp (CCDC).
- 1 biên bản bàn giao màn hình từ Võ Hoàng Nam cho Hồ Minh Tú đang chờ hai bên ký (PIN demo `123456`).
- Hồ sơ `05.IT` gồm 1 văn bản đến (báo giá) và đơn mua sắm trên; hồ sơ `01.HC` đang trống.

## Kiểm thử
- Kiểm thử đơn vị: `bookings.service.test.ts`, `assets.service.test.ts`, `records.service.test.ts`.
- E2E `scripts/e2e/v3-office.spec.ts` gồm 4 kịch bản:
  - đặt phòng, đặt trùng, vượt sức chứa, hủy;
  - đặt xe → đơn `VEHICLE` → duyệt / từ chối;
  - ghi tăng TSCĐ/CCDC, ghi vượt số lượng, bàn giao, hai bên ký số, đổi người giữ;
  - lập hồ sơ, đưa văn bản, kết thúc, nộp lưu, in mục lục, kiểm tra quyền.

## Chưa làm
- Chưa có lịch dạng lưới giờ, chưa có lịch đặt lặp lại (họp giao ban hằng tuần), chưa có lệnh điều xe hay nhật trình xe.
- Chưa tính khấu hao TSCĐ, chưa có kiểm kê định kỳ, chưa có quy trình thanh lý qua hội đồng (hiện chỉ ghi trạng thái kèm căn cứ).
- Chưa có Biên bản giao nhận hồ sơ khi nộp lưu, chưa có Mục lục hồ sơ của phông lưu trữ, chưa có quy trình tiêu hủy tài liệu hết hạn.
- Đơn xe bị trả lại để sửa vẫn giữ khung giờ ban đầu. Đổi giờ thì người đặt hủy lịch rồi đặt lại.
