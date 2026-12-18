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

**Khấu hao TSCĐ và phân bổ CCDC** (v4)
- Phương pháp đường thẳng theo Thông tư 45/2013/TT-BTC (Phụ lục 2 của Thông tư; chưa đối chiếu lại số điều). Mức trích tháng = nguyên giá / số tháng khấu hao, làm tròn xuống đồng; phần dư do làm tròn dồn vào tháng cuối nên tổng trích luôn đúng bằng nguyên giá. Khi thời gian sử dụng là số năm tròn, công thức này cho cùng kết quả với "mức trích năm / 12" của Thông tư.
- Trích từ tháng đưa vào sử dụng (`purchase_date`), dừng khi đã trích đủ hoặc từ tháng thanh lý. Thông tư 45 tính theo số ngày của tháng tăng, giảm (theo chúng tôi hiểu là Điều 9 khoản 2); OmniFlow làm tròn theo tháng: tháng đưa vào sử dụng trích đủ tháng, tháng thanh lý không trích. Đây là đơn giản hóa có chủ ý.
- Công cụ, dụng cụ phân bổ cùng cách, tối đa 36 tháng (`TOOL_MAX_ALLOCATION_MONTHS`). Ngưỡng 3 năm lấy theo thực tiễn kế toán và quy định chi phí được trừ khi tính thuế TNDN (Thông tư 96/2015/TT-BTC; chưa đối chiếu điều khoản cụ thể). Thông tư 200/2014 và 133/2016 không đặt trần số tháng.
- Toán khấu hao nằm trong `depreciationFor`, `depreciationSchedule`, `residualAt` (`assets.service.ts`) và được kiểm thử đơn vị: tổng đúng nguyên giá với nhiều nguyên giá/số tháng, phần dư tháng cuối, chưa đến tháng sử dụng, hết khấu hao, thanh lý giữa kỳ, thanh lý ngay tháng đầu, thanh lý tháng cuối.
- Tab "Khấu hao": chọn kỳ `YYYY-MM`, bấm "Tính khấu hao kỳ này". Hệ thống ghi `asset_depreciation_runs` (một dòng mỗi kỳ) và `asset_depreciation_lines` (mức trích, lũy kế, còn lại của từng tài sản). Tính lại kỳ bản nháp thì thay toàn bộ dòng cũ (khóa advisory theo kỳ nên hai người bấm cùng lúc vẫn ra một kết quả). Kế toán, kế toán trưởng hoặc admin "Khóa sổ" thì kỳ chuyển `POSTED`, không tính lại được. Không tính được kỳ tương lai.
- Xuất bảng khấu hao CSV theo kỳ: `/api/assets/depreciation?period=YYYY-MM`.
- Trang chi tiết tài sản có lịch khấu hao/phân bổ từng tháng và đánh dấu kỳ nào đã vào bảng khấu hao (nháp hay đã khóa).

**Kiểm kê tài sản** (v4)
- Căn cứ: Luật Kế toán 2015 (kiểm kê tài sản, theo chúng tôi hiểu là Điều 40); mẫu tham khảo 05-TSCĐ "Biên bản kiểm kê TSCĐ" Phụ lục 3 Thông tư 200/2014/TT-BTC.
- Quản lý tài sản lập phiên kiểm kê: nội dung, ngày kiểm kê, phạm vi (một bộ phận hoặc toàn công ty), Ban kiểm kê (người đầu tiên là trưởng ban). Hệ thống chụp lại sổ sách lúc lập: trạng thái, người giữ, giá trị còn lại theo lịch khấu hao.
- Ban kiểm kê hoặc quản lý tài sản ghi kết quả từng tài sản: "Có, dùng tốt", "Có, hư hỏng", "Không thấy" và tình trạng. Chênh lệch được đánh dấu: thiếu; hư hỏng mà sổ ghi đang dùng; sổ ghi hỏng mà thực tế dùng tốt.
- Ghi đủ kết quả thì "Chốt và trình ký": hệ thống dựng PDF "Biên bản kiểm kê tài sản" (A4 ngang, bảng sổ sách so thực tế, tổng hợp, chênh lệch) và tạo hồ sơ trình ký, các thành viên ký lần lượt. Ký xong thì phiên `COMPLETED` và mỗi tài sản có sự kiện `COUNTED`. Hủy trình ký thì phiên quay lại bước ghi kết quả.
- Kiểm kê không tự đổi trạng thái tài sản; xử lý chênh lệch (báo hỏng, thanh lý, quy trách nhiệm) làm tiếp bằng các chức năng sẵn có.

**Thanh lý qua Ban thanh lý** (v4)
- Mẫu tham khảo 02-TSCĐ "Biên bản thanh lý TSCĐ" Phụ lục 3 Thông tư 200/2014/TT-BTC. Thẩm quyền quyết định thanh lý theo điều lệ, quy chế tài chính của công ty; OmniFlow giao cho Tổng giám đốc (`ceo`) hoặc admin.
- Quản lý tài sản bấm "Đề nghị thanh lý" trên trang tài sản: lý do, hình thức, Ban thanh lý. Hệ thống tính hao mòn lũy kế và giá trị còn lại đến hiện tại, dựng PDF biên bản và gửi Ban thanh lý ký. Mỗi tài sản chỉ có một hồ sơ thanh lý đang mở (chỉ mục duy nhất có điều kiện); trong lúc đó tài sản không bàn giao, không đổi trạng thái được.
- Ban thanh lý ký đủ thì hồ sơ chờ quyết định và Tổng giám đốc nhận thông báo. Tổng giám đốc ghi số, ngày quyết định, số thu và chi phí thanh lý. Hệ thống tính lại giá trị còn lại đến tháng trước tháng quyết định, chuyển tài sản `DISPOSED`, ghi `disposed_at`, ghi sự kiện `DISPOSED`. Từ tháng quyết định tài sản thôi trích khấu hao.
- Nếu một kỳ khấu hao đã khóa sổ có trích cho tài sản ở tháng bằng hoặc sau tháng quyết định thì hệ thống chặn, yêu cầu chọn ngày quyết định sau kỳ đó.
- TSCĐ không còn thanh lý trực tiếp bằng "Đổi trạng thái". CCDC vẫn đổi thẳng sang "Thanh lý" kèm lý do (ghi `disposed_at` là ngày hiện tại).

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

**Biên bản giao nhận hồ sơ khi nộp lưu** (v4)
- Căn cứ: Chương IV Nghị định 30/2020/NĐ-CP; mẫu Mục lục hồ sơ, tài liệu nộp lưu và Biên bản giao nhận hồ sơ, tài liệu ở Phụ lục V của Nghị định (chưa đối chiếu số điều và số mẫu cụ thể).
- Văn thư chọn một hoặc nhiều hồ sơ đã kết thúc, có văn bản, cùng một đơn vị (tick ở danh mục hồ sơ, hoặc nút "Nộp lưu" trên trang hồ sơ). Hệ thống dựng một PDF gồm Biên bản giao nhận (bên giao là trưởng đơn vị, nếu không có thì người lập hồ sơ; bên nhận là văn thư) và Mục lục hồ sơ, tài liệu nộp lưu (số TT, số ký hiệu, tiêu đề, thời gian, thời hạn bảo quản, số tờ, ghi chú), rồi gửi hai bên ký số lần lượt.
- Trong lúc chờ ký, hồ sơ giữ trạng thái "Đã kết thúc" kèm nhãn "Chờ ký giao nhận", không mở lại được, không đưa vào biên bản khác được. Ký đủ thì hồ sơ chuyển "Đã nộp lưu", người tiếp nhận là văn thư. Hủy trình ký thì gỡ khóa.

**Tiêu hủy tài liệu hết giá trị** (v4)
- Căn cứ: Luật Lưu trữ số 33/2024/QH15 (hiệu lực từ 01/7/2025) về xác định giá trị tài liệu, Hội đồng xác định giá trị tài liệu và hủy tài liệu hết giá trị; chưa đối chiếu số điều của Luật mới. Luật Lưu trữ 2011 trước đây quy định tại Điều 18 và Điều 28.
- Hạn bảo quản: tính từ ngày 01/01 của năm sau năm công việc kết thúc (`closed_at`). Ví dụ hồ sơ kết thúc năm 2015, 10 năm thì hết hạn từ 01/01/2026. Đây là cách hiểu "tính từ năm công việc kết thúc" của Thông tư 10/2022/TT-BNV.
- Trang "Hồ sơ hết hạn, tiêu hủy" (`/workspace/records/destructions`, cho văn thư và Tổng giám đốc) liệt kê hồ sơ đã nộp lưu, hết hạn bảo quản, chưa vào đợt xét hủy nào. Hồ sơ "Vĩnh viễn" không bao giờ xuất hiện, và CSDL chặn bằng ràng buộc `case_files_permanent_kept`.
- Quy trình: văn thư chọn hồ sơ, ghi lý do, chọn Hội đồng (người đầu là Chủ tịch, người cuối là Thư ký, tối thiểu 3 người) → hệ thống dựng "Biên bản họp Hội đồng xác định giá trị tài liệu" kèm "Danh mục hồ sơ, tài liệu hết giá trị" và gửi Hội đồng ký số → Tổng giám đốc ghi số, ngày quyết định hủy → văn thư ghi ngày hủy, phương thức hủy → hồ sơ chuyển `DESTROYED`.
- Hồ sơ đã hủy giữ lại thông tin mô tả (bia mộ): số, tiêu đề, thời hạn, đơn vị, danh sách văn bản, số và ngày quyết định, ngày hủy. Trang hồ sơ hiện cảnh báo "đã bị tiêu hủy", văn bản trong hồ sơ không còn liên kết. "Biên bản về việc hủy tài liệu hết giá trị" in tại `/api/records/destructions/{id}/pdf`.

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
- (v4) Máy photocopy đưa vào sử dụng từ 15/07/2024 để lịch khấu hao có lũy kế. Bốn hồ sơ đã nộp lưu năm 2014 và 2019 của phòng Hành chính: ba hồ sơ hết hạn bảo quản (10 năm, 5 năm) và một hồ sơ Vĩnh viễn. Văn thư và Quản lý hành chính được cấp chứng thư số demo (PIN `123456`) để ký biên bản giao nhận và biên bản hội đồng.

## Kiểm thử
- Kiểm thử đơn vị: `bookings.service.test.ts`, `assets.service.test.ts` (gồm toán khấu hao, phân bổ, chênh lệch kiểm kê), `records.service.test.ts` (gồm thời hạn bảo quản).
- E2E `scripts/e2e/v4-assets-records.spec.ts`: thanh lý qua hội đồng (TS1), khấu hao tháng, khóa sổ, CSV (TS2), kiểm kê (TS3), biên bản giao nhận nộp lưu (LT1), tiêu hủy hồ sơ hết hạn và chặn hồ sơ vĩnh viễn (LT2). HC4 trong `v3-office.spec.ts` ký thêm biên bản giao nhận.
- E2E `scripts/e2e/v3-office.spec.ts` gồm 4 kịch bản:
  - đặt phòng, đặt trùng, vượt sức chứa, hủy;
  - đặt xe → đơn `VEHICLE` → duyệt / từ chối;
  - ghi tăng TSCĐ/CCDC, ghi vượt số lượng, bàn giao, hai bên ký số, đổi người giữ;
  - lập hồ sơ, đưa văn bản, kết thúc, nộp lưu, in mục lục, kiểm tra quyền.

## Chưa làm
- Chưa có lịch dạng lưới giờ, chưa có lịch đặt lặp lại (họp giao ban hằng tuần), chưa có lệnh điều xe hay nhật trình xe.
- Khấu hao chưa tính theo ngày trong tháng tăng/giảm, chưa có phương pháp số dư giảm dần hay theo sản lượng, chưa kiểm khung thời gian khấu hao theo Phụ lục 1 Thông tư 45, chưa có đánh giá lại hay nâng cấp làm tăng nguyên giá, chưa sinh bút toán (Nợ 627/641/642, Có 214).
- Mỗi hồ sơ thanh lý chỉ gồm một tài sản. Kiểm kê chưa tự xử lý chênh lệch (ghi giảm tài sản thiếu, quy trách nhiệm bồi thường).
- Mục lục hồ sơ nộp lưu ghi thời gian tài liệu theo năm của hồ sơ, chưa theo ngày văn bản sớm nhất và muộn nhất. Chưa có Mục lục hồ sơ của toàn phông lưu trữ, chưa có nộp lưu lịch sử vào Lưu trữ lịch sử.
- Chưa theo dõi thời hạn lưu giữ chính hồ sơ về việc hủy tài liệu.
- Chưa sinh văn bản Quyết định thanh lý, Quyết định hủy tài liệu qua module văn bản đi; số quyết định đang nhập tay.
- Đơn xe bị trả lại để sửa vẫn giữ khung giờ ban đầu. Đổi giờ thì người đặt hủy lịch rồi đặt lại.

## Thay đổi CSDL v4 (chưa có migration, điều phối viên sinh)
- `assets.disposed_at date` + ràng buộc `assets_disposed_at`: `(status = 'DISPOSED') = (disposed_at is not null)`. Cần điền dữ liệu cũ trước khi thêm ràng buộc:
  `UPDATE assets SET disposed_at = (updated_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date WHERE status = 'DISPOSED' AND disposed_at IS NULL;`
- Enum mới: `asset_depreciation_run_status`, `asset_inventory_status`, `asset_count_result`, `asset_disposal_status`, `archive_transfer_status`, `record_destruction_status`. Thêm giá trị: `asset_event_action` + `COUNTED`, `DISPOSED`; `case_file_status` + `DESTROYED`.
- Sequence mới: `asset_inventory_seq`, `asset_disposal_seq`, `archive_transfer_seq`, `record_destruction_seq`.
- Bảng mới: `asset_depreciation_runs`, `asset_depreciation_lines`, `asset_inventories`, `asset_inventory_lines`, `asset_disposals` (chỉ mục duy nhất có điều kiện `asset_disposals_open_asset`), `archive_transfers`, `record_destructions`.
- `case_files`: thêm `archive_transfer_id`, `destruction_id` (FK `on delete set null`, có chỉ mục); ràng buộc `case_files_archived` đổi thành `(status::text in ('ARCHIVED','DESTROYED')) = (archived_at is not null)`; thêm `case_files_permanent_kept`. Hai ràng buộc này so `status::text` vì `ALTER TYPE ... ADD VALUE 'DESTROYED'` và việc dùng giá trị mới không được nằm chung một giao dịch.
