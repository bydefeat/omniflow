# OmniFlow v3: Hành chính văn phòng

Phân hệ này thay ba việc mà văn phòng công ty thường làm bằng sổ giấy hoặc phải đi lại giữa các phòng: đặt phòng họp và xe công, quản lý tài sản kèm biên bản bàn giao, lập hồ sơ và nộp lưu. Cả ba dùng chung tài khoản, phòng ban, phê duyệt, ký số và văn thư đã có trong OmniFlow.

## 1. Đặt phòng họp và xe công (`src/modules/bookings`)

**Dữ liệu**
- `booking_resources`: phòng họp (`ROOM`: sức chứa, vị trí) và xe (`VEHICLE`: biển số, số chỗ, lái xe), có cờ đang sử dụng.
- `bookings`: người đặt, nội dung, thời gian, số người, nơi đến (bắt buộc với xe), trạng thái `PENDING | CONFIRMED | CANCELLED`, đơn đề nghị gắn kèm (`request_id`), người hủy và lý do hủy, mã chuỗi lịch lặp (`series_id`, có chỉ mục `(series_id, starts_at)`).
- `vehicle_trips`: lệnh điều xe và nhật trình của một lịch xe (mỗi lịch tối đa một lệnh, `booking_id` duy nhất). Gồm số lệnh `LĐX-năm-số` (duy nhất), lái xe, điện thoại, ghi chú cho lái xe, người lập lệnh và thời điểm; sau chuyến có số công-tơ-mét đi/về, giờ đi/về thực tế, tiền nhiên liệu, phí cầu đường (VND, `numeric(18,0)`), ghi chú, người ghi và thời điểm ghi.
- Ràng buộc CSDL của `vehicle_trips`: `odometer_end >= odometer_start` và `odometer_start >= 0`; `actual_end > actual_start`; hai khoản tiền không âm; nhóm cột nhật trình hoặc trống hết hoặc có đủ (`num_nulls(...) in (0, 7)`).

**Không cho đặt trùng giờ**
- Ràng buộc `bookings_no_overlap`: `EXCLUDE USING gist (resource_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE status <> 'CANCELLED'`, nằm trong migration `0015_nghiep_vu_v3.sql`. Hai người bấm đặt cùng lúc thì CSDL chỉ nhận một lượt, người còn lại nhận thông báo "Khung giờ này đã có người đặt". Mọi thao tác dời giờ hay đổi xe bên dưới đều chỉ cập nhật dòng `bookings` nên vẫn được ràng buộc này bảo vệ.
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
- Quản lý hành chính tự đặt xe: bước duyệt loại người làm đơn ra. Nếu không còn ai khác giữ vai trò `office_manager`, đơn chuyển lên quản lý trực tiếp (với dữ liệu demo là Tổng giám đốc). Nếu người làm đơn chưa có quản lý trực tiếp, đơn chuyển lên Tổng giám đốc (`buildRoute` trong `approvals.service.ts`). Người làm đơn không bao giờ duyệt được đơn của chính mình (`OWN_REQUEST`).
- Màn hình có lịch tuần dạng ma trận phòng/xe × ngày (nút "+" để đặt nhanh vào ô), tab "Lưới giờ", tab "Lịch của tôi", và hai tab dành cho Quản lý hành chính: "Điều xe & nhật trình", "Danh mục phòng & xe".

**Đặt phòng lặp lại** (`createBookingSeries`)
- Chỉ áp dụng cho phòng họp. Xe công vẫn đặt theo từng chuyến vì mỗi chuyến cần một đơn duyệt.
- Chọn "Hằng ngày" hoặc "Hằng tuần" (chọn các thứ), kèm ngày kết thúc. Tối đa 26 buổi và trong vòng 183 ngày kể từ buổi đầu. Từng buổi vẫn phải qua kiểm tra khung giờ (không quá 180 ngày, tối đa 12 giờ).
- Mỗi buổi là một dòng `bookings` có chung `series_id`, nên ràng buộc chống trùng giờ vẫn áp dụng cho từng buổi.
- Trước khi ghi, hệ thống đối chiếu tất cả các buổi với lịch đã có. Có buổi trùng thì không ghi gì cả và liệt kê từng buổi trùng (giờ, nội dung, người đã đặt). Người đặt chọn "Bỏ qua buổi trùng, đặt N buổi còn lại" hoặc không đặt.
- Các buổi còn lại được ghi bằng một câu lệnh `INSERT` nên có hoặc ghi hết, hoặc không ghi buổi nào. Nếu ngay lúc đó có người chen vào một buổi, cả lượt bị từ chối với thông báo trùng giờ và người đặt thử lại.
- Khi hủy một buổi thuộc chuỗi, người đặt chọn "Chỉ hủy buổi này" hoặc "Hủy buổi này và các buổi sau". Các buổi đã qua không bị đụng tới.

**Lưới giờ**
- Tab "Lưới giờ" hiện các khung từ 06:00 đến 22:00. Chế độ "Ngày" có mỗi cột là một phòng hoặc xe. Chế độ "Tuần" có mỗi cột là một ngày của phòng hoặc xe được chọn. Chọn phòng họp hay xe bằng nút chuyển.
- Bấm vào ô trống để mở form đặt lịch, giờ bắt đầu điền sẵn theo giờ vừa bấm. Bấm vào khối lịch để xem chi tiết hoặc hủy.
- Trên điện thoại (390px) mỗi cột rộng cố định, lưới cuộn ngang bên trong khung, cột giờ luôn ghim bên trái và trang không bị tràn ngang.

**Đơn xe bị trả lại: sửa lịch xe** (`rescheduleVehicleBooking`)
- Khi đơn xe bị trả lại, tab "Lịch của tôi" có nút "Sửa lịch xe" để đổi giờ, số người và nơi đến. Hệ thống cập nhật luôn dòng lịch đang giữ chỗ và biểu mẫu của đơn trong cùng một giao dịch. Xe đã có người đặt ở giờ mới thì CSDL từ chối và lịch cũ vẫn được giữ nguyên. Khung giờ cũ được nhả ngay khi đổi thành công.
- Khi gửi hoặc gửi lại đơn, `beforeSubmitValidate` đối chiếu xe, thời gian, nơi đến và số người trong đơn với lịch đang giữ. Nếu người đặt sửa trực tiếp các trường này trên đơn, hệ thống chặn và hướng dẫn dùng "Sửa lịch xe". Nhờ vậy nội dung được duyệt luôn khớp khung giờ thực sự được giữ.
- Muốn đổi xe khi đơn bị trả lại thì hủy lịch rồi đặt lại. Sau khi đơn được duyệt, Quản lý hành chính đổi xe được lúc lập lệnh điều xe.

**Lệnh điều xe và nhật trình** (`dispatchVehicle`, `logTrip`)
- Tab "Điều xe & nhật trình" liệt kê các chuyến xe đã duyệt trong tháng được chọn.
- Với mỗi chuyến, Quản lý hành chính chọn xe và nhập tên, điện thoại lái xe để lập lệnh điều xe. Tên lái xe được điền sẵn theo danh mục xe.
  - Đổi sang xe khác được nếu xe đó đủ chỗ và còn trống đúng khung giờ của lịch. Việc kiểm tra dựa vào ràng buộc chống trùng giờ.
  - Số lệnh `LĐX-năm-số` được cấp tăng dần trong năm. Hệ thống dùng khóa `pg_advisory_xact_lock` để hai người lập lệnh cùng lúc không bị trùng số.
  - Lập lệnh lại thì giữ nguyên số. Người dùng xe nhận thông báo.
- Lệnh điều xe xuất PDF tại `/api/bookings/{id}/dispatch` (người đặt và hành chính xem được). Bản PDF có quốc hiệu, số lệnh, căn cứ số đơn, xe, lái xe, người dùng xe, nội dung, nơi đến, thời gian, bảng nhật trình và chỗ ký của người sử dụng xe, lái xe, người điều xe. Chuyến đã ghi nhật trình thì bảng được điền sẵn số liệu.
- Sau chuyến, người dùng xe hoặc hành chính bấm "Ghi nhật trình" để nhập số km đi/về, giờ đi/về thực tế, tiền nhiên liệu và phí cầu đường (số nguyên đồng, nhập bằng `MoneyInput`). Hệ thống kiểm tra (`tripLogError`, có kiểm thử đơn vị):
  - số km về phải lớn hơn hoặc bằng số km đi;
  - một chuyến không quá 5.000 km;
  - giờ về phải sau giờ đi và không ở tương lai;
  - giờ đi không lệch quá 1 ngày so với lịch.
- Đã ghi nhật trình thì không sửa lệnh điều xe được nữa. Nhật trình vẫn sửa được.
- Báo cáo sử dụng xe theo tháng (theo giờ đi thực tế) cho từng xe: số chuyến, tổng km, thời gian chạy, nhiên liệu, cầu đường và tổng chi phí.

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
- 3 phòng họp, 2 xe, lịch "Họp giao ban tuần" lặp 4 tuần và 2 lịch họp mẫu khác.
- 1 chuyến xe 3 ngày trước đã có lệnh điều xe `LĐX-năm-0001` và nhật trình (88 km), để báo cáo tháng có số liệu.
- 1 đơn mua sắm `ASSET_BUY` ở trạng thái đã duyệt, được tạo trực tiếp trong CSDL (không đi qua engine nên không có lượt duyệt): 2 laptop và 2 màn hình. Từ đơn này đã ghi tăng 1 laptop (TSCĐ) và 1 màn hình (CCDC); 1 laptop và 1 màn hình còn ở tab "Chờ ghi tăng".
- 3 tài sản khác: máy photocopy (TSCĐ), máy chiếu và bàn họp (CCDC).
- 1 biên bản bàn giao màn hình từ Võ Hoàng Nam cho Hồ Minh Tú đang chờ hai bên ký (PIN demo `123456`).
- Hồ sơ `05.IT` gồm 1 văn bản đến (báo giá) và đơn mua sắm trên; hồ sơ `01.HC` đang trống.

## Kiểm thử
- Kiểm thử đơn vị: `bookings.service.test.ts` (sinh buổi lặp, giới hạn 26 buổi/183 ngày, vị trí khối trên lưới giờ, kiểm tra nhật trình, khoảng tháng), `assets.service.test.ts`, `records.service.test.ts`, và một ca mới trong `approvals.service.test.ts` (người duyệt duy nhất chưa có quản lý thì chuyển lên Tổng giám đốc).
- E2E `scripts/e2e/v4-bookings.spec.ts`:
  - B1: đặt lặp hằng tuần có một buổi trùng, hệ thống báo trước rồi bỏ qua buổi trùng, ràng buộc chống trùng vẫn chặn, vượt 26 buổi bị từ chối, xe không đặt lặp được, hủy "buổi này và các buổi sau";
  - B2: đơn xe bị trả lại, sửa trực tiếp trên đơn bị chặn, "Sửa lịch xe" vào giờ đã có người đặt bị từ chối, dời giờ thành công thì nhả giờ cũ, gửi lại, duyệt, lập lệnh có đổi xe, xem PDF và kiểm tra quyền, ghi nhật trình với dữ liệu sai rồi dữ liệu đúng, báo cáo tháng;
  - B3: quản lý hành chính đặt xe thì đơn chuyển lên Tổng giám đốc và không tự duyệt được;
  - B4: lưới giờ trên màn 390px.
- E2E `scripts/e2e/v3-office.spec.ts` gồm 4 kịch bản:
  - đặt phòng, đặt trùng, vượt sức chứa, hủy;
  - đặt xe → đơn `VEHICLE` → duyệt / từ chối;
  - ghi tăng TSCĐ/CCDC, ghi vượt số lượng, bàn giao, hai bên ký số, đổi người giữ;
  - lập hồ sơ, đưa văn bản, kết thúc, nộp lưu, in mục lục, kiểm tra quyền.

## Chưa làm
- Lịch lặp chưa sửa hàng loạt được (đổi giờ hay đổi phòng cho cả chuỗi): hiện phải hủy các buổi sau rồi đặt chuỗi mới. Chưa có lặp theo tháng.
- Lái xe chưa là tài khoản: lái xe không tự ghi nhật trình trên điện thoại được, người dùng xe hoặc hành chính ghi thay. Chưa có định mức nhiên liệu theo xe, chưa có lịch bảo dưỡng hay đăng kiểm, chưa xuất báo cáo xe ra Excel.
- Lưới giờ chưa kéo thả để đặt hay dời lịch.
- Chưa tính khấu hao TSCĐ, chưa có kiểm kê định kỳ, chưa có quy trình thanh lý qua hội đồng (hiện chỉ ghi trạng thái kèm căn cứ).
- Chưa có Biên bản giao nhận hồ sơ khi nộp lưu, chưa có Mục lục hồ sơ của phông lưu trữ, chưa có quy trình tiêu hủy tài liệu hết hạn.
