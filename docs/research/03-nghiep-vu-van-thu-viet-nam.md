# Rà soát nghiệp vụ: văn thư, chữ ký số, luồng phê duyệt tại Việt Nam, và đề xuất cho OmniFlow

Ngày rà soát: 18/12/2026. Phạm vi: nghiên cứu trên web, không sửa code.

Mức độ tin cậy của nguồn:
- **[gốc]**: đọc trực tiếp văn bản gốc. Gồm PDF Phụ lục NĐ 30/2020 do VCCI đăng lại, văn bản hợp nhất Luật GDĐT trên datafiles.chinhphu.vn, và tài liệu API/HDSD của nhà cung cấp.
- **[thứ cấp]**: bài tổng hợp.
- **[suy luận]**: đánh giá của người viết.

---

## 0. Tóm tắt nhanh cho nhóm

1. **Nghị định 30/2020/NĐ-CP vẫn còn hiệu lực** tính đến 12/2026 và chưa có nghị định sửa đổi hay thay thế. Bộ Nội vụ mới thông báo sẽ sửa nghị định (Công văn 1826/BNV-CVT ngày 03/3/2026), với nội dung dự kiến là xử lý văn bản ban hành sai thẩm quyền. NĐ 30 bắt buộc với cơ quan nhà nước và DNNN; tổ chức khác được *khuyến khích* áp dụng. Vì vậy OmniFlow, dù là phần mềm cho doanh nghiệp, vẫn nên theo NĐ 30 làm "chuẩn thể thức".
2. **Sửa lại một quan niệm sai về số ký hiệu.** Công văn **không có** chữ viết tắt tên loại kiểu "CV". Ký hiệu công văn có dạng `Số: 12/<viết tắt cơ quan>-<viết tắt đơn vị soạn>`, ví dụ `12/OMF-KT`. Các văn bản có tên loại thì ghi `Số: 15/QĐ-OMF` hoặc `Số: 03/TTr-OMF`. Nguồn: Phụ lục I, mục II.3 và Phụ lục III.
3. **Chữ ký số trên văn bản có quy định trình bày cụ thể:**
   - Hình chữ ký người ký: màu xanh, file PNG nền trong suốt, đặt giữa dòng chức vụ và dòng họ tên.
   - Chữ ký số của cơ quan: hình con dấu màu đỏ, đúng kích thước thật, PNG nền trong suốt, **trùm khoảng 1/3 hình chữ ký về bên trái**.
   - Văn bản kèm theo nằm ở tệp riêng: chỉ hiện dòng chữ ở góc trên bên phải trang đầu (số ký hiệu và thời gian ký theo ISO 8601), cỡ 10, màu đen.
4. **Cơ sở pháp lý của chữ ký số** là Luật GDĐT 20/2023/QH15, có hiệu lực từ 01/7/2024 và đã được sửa bởi các luật năm 2024, 2025 và 2026. Văn bản hướng dẫn là NĐ 23/2025/NĐ-CP, có hiệu lực từ 10/4/2025, thay NĐ 130/2018 và NĐ 48/2024. Với bản demo:
   - Một CA nội bộ tạo ra **"chữ ký điện tử chuyên dùng"** (Điều 22.1a). Loại chữ ký này **không bị phủ nhận giá trị** (Điều 23.1).
   - Nó chỉ **tương đương chữ ký tay** khi là chữ ký số do CA công cộng được cấp phép cấp (VNPT, Viettel, FPT, BKAV…), hoặc khi được Bộ KH&CN chứng nhận "bảo đảm an toàn" (Điều 23.2, Điều 25).
5. **Mọi e-office thật đều có các thao tác sau:**
   - Xin ý kiến (song song) và đồng xử lý.
   - Trả lại, sau đó sửa và trình lại.
   - Chuyển xử lý hoặc luân chuyển.
   - Ký nháy rồi ký chính thức.
   - Văn thư cấp số và phát hành.
   - Văn bản đến gồm vào sổ, phân phối (chủ trì, phối hợp, để biết), hạn xử lý, theo dõi đôn đốc.
   - In hoặc xuất PDF.

   OmniFlow hiện thiếu đúng những phần này. Vì thế giảng viên mới nhận xét nó giống "tạo task rồi todo".

---

## 1. Nghị định 30/2020/NĐ-CP về công tác văn thư

### 1.1 Tình trạng hiệu lực
- Ban hành và có hiệu lực ngày 05/3/2020. Gồm 7 chương, 38 điều, 6 phụ lục. Thay thế NĐ 110/2004 và NĐ 09/2010. [thứ cấp] https://www.quanlynhanuoc.vn/?p=6622
- Đến 12/2026 vẫn còn hiệu lực và chưa có văn bản sửa đổi. Bộ Nội vụ dự kiến sửa (CV 1826/BNV-CVT ngày 03/3/2026), bổ sung cách xử lý văn bản ban hành sai thẩm quyền. [thứ cấp]
  - https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/tu-van-phap-luat/106673/se-sua-nghi-dinh-30-ve-cong-tac-van-thu
  - https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/chinh-sach-moi/110716/nghi-dinh-ve-cong-tac-van-thu-moi-nhat-nam-2026
- Liên quan đến chữ ký số công vụ: NĐ 68/2024/NĐ-CP về chữ ký số chuyên dùng công vụ (do Ban Cơ yếu cấp), có hiệu lực từ 15/8/2024. https://luatvietnam.vn/hanh-chinh/nghi-dinh-68-2024-nd-cp-cua-chinh-phu-quy-dinh-ve-chu-ky-so-chuyen-dung-cong-vu-357645-d1.html
- Văn bản gốc:
  - https://thuvienphapluat.vn/van-ban/bo-may-hanh-chinh/Nghi-dinh-30-2020-ND-CP-cong-tac-van-thu-436532.aspx
  - Phụ lục PDF: https://vanban.vcci.com.vn/hm_content/uploads/van-ban/ND_30-2020-ND-CP_Phu_luc.pdf [gốc, đã đọc toàn văn]

### 1.2 Thành phần thể thức (Điều 8)
**Thành phần chính:**
1. Quốc hiệu và Tiêu ngữ
2. Tên cơ quan, tổ chức ban hành
3. Số, ký hiệu
4. Địa danh và thời gian ban hành
5. Tên loại và trích yếu nội dung
6. Nội dung
7. Chức vụ, họ tên và chữ ký của người có thẩm quyền
8. Dấu hoặc chữ ký số của cơ quan
9. Nơi nhận

**Thành phần khác:** phụ lục, dấu chỉ độ mật và mức độ khẩn, chỉ dẫn phạm vi lưu hành, ký hiệu người soạn thảo và số lượng bản, thông tin liên hệ. [gốc qua caselaw] https://caselaw.vn/van-ban-phap-luat/351088-nghi-dinh-so-30-2020-nd-cp-ngay-05-03-2020-cua-chinh-phu-ve-cong-tac-van-thu

### 1.3 Quy trình văn bản đi (Điều 10–19)
| Bước | Nội dung chính | Điều |
|---|---|---|
| Soạn thảo | Người đứng đầu giao đơn vị hoặc cá nhân chủ trì. Người soạn xác định tên loại, nội dung, độ mật, độ khẩn. Văn bản điện tử thì bản thảo và tài liệu kèm theo được đưa lên Hệ thống. | Đ10 |
| Duyệt bản thảo | Bản thảo do người có thẩm quyền ký duyệt. Nếu sửa sau khi đã duyệt thì phải trình lại. | Đ11 |
| Kiểm tra trước khi ký | Lãnh đạo đơn vị soạn thảo chịu trách nhiệm về **nội dung**. Người được giao chịu trách nhiệm về **thể thức, kỹ thuật trình bày** (trên thực tế là Chánh VP hoặc Văn thư **ký nháy hoặc ký tắt**). | Đ12 |
| Ký ban hành | Chế độ thủ trưởng hoặc tập thể. Cấp phó ký **KT.** Ký thay mặt tập thể ghi **TM.** Được giao quyền ghi **Q.** Ký thừa lệnh ghi **TL.** Ký thừa ủy quyền ghi **TUQ.** (ủy quyền bằng văn bản, có thời hạn, không được ủy quyền lại). Văn bản giấy ký bằng mực xanh. Văn bản điện tử ký số. | Đ13, PL I |
| Cấp số | Số theo thứ tự trong năm, **bắt đầu từ 01 vào ngày 01/01 và kết thúc ngày 31/12**. Số là duy nhất và thống nhất giữa bản giấy và bản điện tử. Văn bản giấy được cấp số sau khi ký, chậm nhất ngày làm việc tiếp theo. Văn bản điện tử được cấp số **qua chức năng của Hệ thống**. Văn bản mật dùng hệ thống số riêng. | Đ15 |
| Đăng ký văn bản đi | Đăng ký vào sổ hoặc trên Hệ thống. Nếu đăng ký trên Hệ thống thì phải **in sổ ra giấy** đủ các trường và đóng sổ. | Đ16 |
| Nhân bản, đóng dấu, ký số cơ quan | Nhân bản đúng số lượng ở mục "Nơi nhận". Văn thư đóng dấu hoặc **ký số của cơ quan**. | Đ17 |
| Phát hành, theo dõi | Phát hành **ngay trong ngày ký**, chậm nhất ngày làm việc tiếp theo. Văn bản khẩn gửi ngay. Sai nội dung thì ban hành văn bản sửa đổi hoặc thay thế. Sai thể thức thì **đính chính bằng công văn**. Có cơ chế **thu hồi**. | Đ18 |
| Lưu | Bản gốc lưu tại Văn thư. Văn bản điện tử lưu bản gốc trên Hệ thống. | Đ19 |

### 1.4 Quy trình văn bản đến (Điều 20–24)
**Thứ tự:** Tiếp nhận → Đăng ký → Trình, chuyển giao → Giải quyết → Theo dõi, đôn đốc.

- **Tiếp nhận (Đ21):**
  - Văn bản giấy: bóc bì, đóng dấu **"ĐẾN"** (35×50 mm, gồm Số đến, Ngày, Chuyển, Số và ký hiệu hồ sơ).
  - Văn bản điện tử: kiểm tra tính xác thực và toàn vẹn của chữ ký số, rồi **báo đã nhận cho bên gửi** trong ngày.
- **Đăng ký (Đ22):** cấp **số đến** liên tục trong năm. Văn bản không đăng ký thì đơn vị không có trách nhiệm giải quyết.
- **Trình, chuyển giao (Đ23):**
  - Trình trong ngày; văn bản khẩn trình ngay.
  - Lãnh đạo **ghi ý kiến chỉ đạo**, giao **đơn vị chủ trì, đơn vị phối hợp và thời hạn**.
  - Văn bản giấy: ghi vào mục "Chuyển" trên dấu ĐẾN hoặc trên **Phiếu giải quyết văn bản đến**.
- **Giải quyết (Đ24):** giải quyết theo thời hạn; văn bản khẩn giải quyết ngay. Có người theo dõi và đôn đốc.

### 1.5 Phụ lục I: kỹ thuật trình bày [gốc]
**Quy định chung:**
- Khổ giấy A4 (210×297 mm), trình bày theo chiều dọc.
- Lề trên và dưới 20–25 mm, lề trái 30–35 mm, lề phải 15–20 mm.
- Phông Times New Roman, Unicode TCVN 6909:2001, màu đen.
- Số trang: chữ số Ả Rập, cỡ 13–14, đặt giữa phần lề trên, **không hiện số trang ở trang 1**.

| Ô | Thành phần | Trình bày |
|---|---|---|
| 1 | Quốc hiệu | "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", in hoa, cỡ 12–13, đứng, đậm, ở góc trên bên phải. |
| 1 | Tiêu ngữ | "Độc lập - Tự do - Hạnh phúc", in thường, cỡ 13–14, đứng, đậm, căn giữa dưới Quốc hiệu, có gạch nối và khoảng cách. Bên dưới có đường kẻ liền **dài bằng dòng chữ**. |
| 2 | Tên cơ quan chủ quản | In hoa, cỡ 12–13, đứng, không đậm. |
| 2 | Tên cơ quan ban hành | In hoa, cỡ 12–13, đứng, **đậm**, căn giữa dưới tên cơ quan chủ quản. Đường kẻ dài **1/3–1/2** dòng chữ. |
| 3 | Số, ký hiệu | Căn giữa dưới tên cơ quan. Chữ "Số" thường, cỡ 13, sau có dấu ":". **Số nhỏ hơn 10 thêm 0 phía trước.** Ký hiệu in hoa, cỡ 13. Giữa số và ký hiệu là "/", giữa các nhóm là "-", không có khoảng trắng. |
| 4 | Địa danh, ngày tháng | Cùng dòng với số ký hiệu, căn giữa dưới Quốc hiệu và Tiêu ngữ, cỡ 13–14, **nghiêng**. Ví dụ: "Hà Nội, ngày 05 tháng 02 năm 2026" (ngày nhỏ hơn 10 và tháng 1, 2 thêm số 0). |
| 5a | Tên loại, trích yếu | Căn giữa. Tên loại in hoa, cỡ 13–14, đậm. Trích yếu thường, cỡ 13–14, đậm. Bên dưới có đường kẻ 1/3–1/2. |
| 5b | Trích yếu công văn | "V/v ...", thường, cỡ 12–13, đứng, căn giữa dưới số ký hiệu, cách 6pt. |
| 6 | Nội dung | Cỡ 13–14, căn đều hai lề, thụt đầu dòng 1 hoặc 1,27 cm. Cách đoạn ≥ 6pt, giãn dòng từ 1 đến 1,5. Căn cứ viết nghiêng, mỗi căn cứ kết thúc bằng ";", căn cứ cuối kết thúc bằng ".". |
| 7a | Quyền hạn, chức vụ | Ví dụ "KT. GIÁM ĐỐC" / "PHÓ GIÁM ĐỐC", in hoa, cỡ 13–14, đậm. |
| 7c | Chữ ký | Văn bản điện tử: **hình chữ ký màu xanh, PNG nền trong suốt, đặt giữa chức vụ và họ tên**. |
| 7b | Họ tên | Thường, cỡ 13–14, đậm, căn giữa theo khối chức vụ. Không ghi học hàm, học vị. |
| 8 | Dấu, chữ ký số cơ quan | **Hình dấu màu đỏ, đúng kích thước thật, PNG nền trong suốt, trùm khoảng 1/3 hình chữ ký về bên trái.** |
| 9a | Kính gửi | Dùng cho công văn, tờ trình, báo cáo gửi cấp trên. Cỡ 13–14. Một nơi nhận thì ghi cùng dòng. Nhiều nơi nhận thì mỗi nơi một dòng, bắt đầu bằng "-", kết thúc bằng ";", dòng cuối kết thúc bằng ".". |
| 9b | Nơi nhận | "Nơi nhận:" cỡ 12, **nghiêng đậm**, sát lề trái, ngang hàng với dòng chức vụ người ký. Danh sách cỡ 11, mỗi dòng "- ...;". Dòng cuối là "- Lưu: VT, <đơn vị soạn>, <số bản>." |
| 10b | Độ khẩn | Khung chữ nhật: HỎA TỐC 30×8 mm, THƯỢNG KHẨN 40×8 mm, KHẨN 20×8 mm. In hoa, đậm, màu đỏ tươi. |
| 11 | Phạm vi lưu hành | Ví dụ "LƯU HÀNH NỘI BỘ", in hoa, đậm, trong khung viền đơn. |
| 12 | Ký hiệu người soạn, số bản | Cỡ 11. Ví dụ "NVA.05". |
| 13 | Địa chỉ, email, website, điện thoại | Ở trang 1, cỡ 11–12, dưới một đường kẻ ngang hết chiều rộng vùng trình bày. |

**Chữ ký số trên văn bản kèm theo hoặc phụ lục ở tệp riêng:**
- Vị trí: **góc trên bên phải trang đầu**.
- **Không hiện hình** chữ ký.
- Nội dung: "Số và ký hiệu văn bản; thời gian ký (ngày tháng năm; giờ phút giây; múi giờ Việt Nam theo ISO 8601)", Times New Roman cỡ 10, màu đen.
- Phụ lục nằm cùng tệp với văn bản chính thì không ký riêng.

**Ví dụ thực tế:** văn bản hợp nhất trên Cổng Chính phủ in dòng "Người ký: CỤC THÔNG TIN VÀ TRUYỀN THÔNG CHÍNH PHỦ / Email / Cơ quan: VĂN PHÒNG CHÍNH PHỦ / Thời gian ký: 08.10.2026 08:46:47 +07:00". https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/10/154-vbhn-vpqh.signed.pdf

**Kích thước ảnh tham khảo (không phải quy định chung):** chữ ký khoảng 200×180 px, dấu khoảng 145×145 px. Hướng dẫn eGov của Tây Ninh có lưu ý phải chỉnh trục X để dấu đè đúng 1/3. https://thanhpho.tayninh.gov.vn/uploads/news/2023_07/huong-dan-ky-so-theo-nd-30.pdf

### 1.6 Phụ lục III: chữ viết tắt tên loại và mẫu [gốc]
**Chữ viết tắt tên loại văn bản:**

| Tên loại | Viết tắt | Tên loại | Viết tắt | Tên loại | Viết tắt |
|---|---|---|---|---|---|
| Nghị quyết | NQ | Thông báo | TB | Biên bản | BB |
| Quyết định | QĐ | Hướng dẫn | HD | **Tờ trình** | **TTr** |
| Chỉ thị | CT | Chương trình | CTr | Hợp đồng | HĐ |
| Quy chế | QC | Kế hoạch | KH | Công điện | CĐ |
| Quy định | QyĐ | Phương án | PA | Bản ghi nhớ | BGN |
| Thông cáo | TC | Đề án | ĐA | Bản thỏa thuận | BTT |
| Báo cáo | BC | Dự án | DA | Giấy ủy quyền | GUQ |
| Giấy mời | GM | Giấy giới thiệu | GGT | **Giấy nghỉ phép** | **GNP** |
| Phiếu gửi | PG | Phiếu chuyển | PC | Phiếu báo | PB |

Bản sao: Sao y SY, Trích sao TrS, Sao lục SL.

**Không có ký hiệu cho "Công văn".** Mẫu 1.5 ghi `Số: .../<viết tắt cơ quan>-<viết tắt đơn vị soạn>` kèm dòng `V/v ...`.

**Danh sách mẫu:**
- Mẫu 1.1: Nghị quyết
- Mẫu 1.2 và 1.3: Quyết định trực tiếp và gián tiếp
- **Mẫu 1.4: Văn bản có tên loại** (dùng cho tờ trình, báo cáo, thông báo, kế hoạch…)
- **Mẫu 1.5: Công văn**
- Mẫu 1.6: Công điện
- Mẫu 1.7: Giấy mời
- Mẫu 1.8: Giấy giới thiệu
- Mẫu 1.9: Biên bản
- **Mẫu 1.10: Giấy nghỉ phép**

### 1.7 Phụ lục IV: sổ và phiếu [gốc]
- **Sổ đăng ký văn bản đi** (tối thiểu 10 cột): Số ký hiệu · Ngày tháng · Tên loại và trích yếu · Người ký · Nơi nhận · Đơn vị hoặc người nhận bản lưu · Số lượng bản · Ngày chuyển · Ký nhận · Ghi chú. Bìa sổ ghi Năm, Từ ngày đến ngày, Từ số đến số, Quyển số.
- **Sổ đăng ký văn bản đến** (10 cột): Ngày đến · Số đến · Tác giả · Số ký hiệu · Ngày tháng văn bản · Tên loại và trích yếu · Đơn vị hoặc người nhận · Ngày chuyển · Ký nhận · Ghi chú.
- **Phiếu giải quyết văn bản đến:** gồm (1) ý kiến lãnh đạo cơ quan: giao chủ trì, phối hợp, thời hạn, ngày; (2) ý kiến lãnh đạo đơn vị: giao cá nhân, thời hạn; (3) ý kiến đề xuất của người giải quyết.
- **Sổ theo dõi giải quyết văn bản đến** (7 cột): Số đến · Văn bản · Người nhận · **Thời hạn** · **Tiến độ** · **Số ký hiệu văn bản trả lời** · Ghi chú.

### 1.8 Phụ lục VI: yêu cầu chức năng của Hệ thống quản lý tài liệu điện tử [gốc]
Đây là "đề bài chức năng" chính thức, dùng được trực tiếp làm checklist cho OmniFlow:
- Cấp **mã định danh** văn bản đi.
- **Tự động cấp số đi và số đến** theo thứ tự thời gian trong năm.
- Bên nhận **tự động báo đã nhận** cho bên gửi.
- Cảnh báo **trùng số, ký hiệu hoặc cơ quan ban hành**.
- Thông báo khi có văn bản mới.
- Thống kê, theo dõi, **đôn đốc** giải quyết văn bản đến.
- Người có thẩm quyền được "truy cập, chỉnh sửa, **chuyển lại dự thảo**". Đây là căn cứ pháp lý cho luồng trả lại và trình lại.
- **Lưu toàn bộ vết xử lý**: ý kiến chỉ đạo, *các phiên bản dự thảo*, ý kiến góp ý, ý kiến phê duyệt nội dung của lãnh đạo đơn vị, ý kiến phê duyệt thể thức, lịch sử truy cập.
- **Thu hồi**: đóng băng văn bản đi và hủy văn bản đến khi có lệnh thu hồi.
- Xuất hồ sơ sang **.pdf và .xml**. **Cho phép tải hoặc in, và đánh dấu văn bản đã in ra từ Hệ thống.**
- "Cho phép ký số, kiểm tra, xác thực chữ ký số".
- **Đầu ra:** Sổ đăng ký văn bản đến và đi, Báo cáo tình hình giải quyết văn bản đến và đi, Mục lục hồ sơ.
- **Trường dữ liệu văn bản đi:** FileCode, DocOrdinal, TypeName, CodeNumber (11 ký tự), CodeNotation (30), IssuedDate, OrganName, Subject (500), Language, PageAmount, Description, SignerInfo (Position, FullName), To (OrganId, OrganName), Priority, IssuedAmount, **DueDate**.

---

## 2. Chữ ký điện tử và chữ ký số: cơ sở pháp lý

### 2.1 Luật Giao dịch điện tử 20/2023/QH15 [gốc, văn bản hợp nhất 2026]
- Có hiệu lực từ 01/7/2024. Đã được sửa bởi Luật Dữ liệu 60/2024 (từ 01/7/2025), Luật An ninh mạng 116/2025 và Luật Chuyển đổi số 148/2025 (cùng từ 01/7/2026), và **Luật 20/2026/QH16 ngày 24/8/2026, có hiệu lực từ 01/3/2027**. Luật 20/2026 thay cụm "Bộ Thông tin và Truyền thông" bằng "Bộ Khoa học và Công nghệ". https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/10/154-vbhn-vpqh.signed.pdf
- **Điều 3.11, chữ ký điện tử:** dữ liệu điện tử gắn liền hoặc kết hợp lô gíc với thông điệp dữ liệu, dùng để xác nhận chủ thể ký và sự chấp thuận của người đó.
- **Điều 3.12, chữ ký số:** loại chữ ký điện tử dùng thuật toán khóa không đối xứng. Bảo đảm tính xác thực, toàn vẹn và chống chối bỏ, **nhưng không bảo đảm tính bí mật**.
- **Điều 22, phân loại:**
  - (a) **Chữ ký điện tử chuyên dùng**: do cơ quan hoặc tổ chức tự tạo lập để dùng riêng.
  - (b) **Chữ ký số công cộng**: được bảo đảm bởi chứng thư của CA công cộng.
  - (c) **Chữ ký số chuyên dùng công vụ**: do Ban Cơ yếu cấp.
  - Chữ ký số phải đủ các điều kiện: xác nhận chủ thể; gắn duy nhất với nội dung; khóa thuộc sự kiểm soát của người ký tại thời điểm ký; **mọi thay đổi sau khi ký đều phát hiện được**; có chứng thư bảo đảm.
- **Điều 23, giá trị pháp lý:**
  - (1) Không bị phủ nhận giá trị chỉ vì là chữ ký điện tử.
  - (2) **Chữ ký điện tử chuyên dùng bảo đảm an toàn hoặc chữ ký số** có giá trị tương đương chữ ký tay.
  - (3) Ký bằng chữ ký số của **cơ quan hoặc tổ chức** thì đáp ứng yêu cầu "có xác nhận của cơ quan", tức tương đương đóng dấu.
- **Điều 25:** chữ ký điện tử chuyên dùng chỉ được coi là "bảo đảm an toàn" khi có **chứng nhận của Bộ KH&CN** (trước đây là Bộ TT&TT). Đơn vị tạo lập không được kinh doanh loại chữ ký này.

### 2.2 Nghị định 23/2025/NĐ-CP về chữ ký điện tử và dịch vụ tin cậy
- Ban hành ngày 21/02/2025, có hiệu lực từ 10/4/2025, thay NĐ 130/2018 và NĐ 48/2024. Không áp dụng cho chữ ký số chuyên dùng công vụ, vốn theo NĐ 68/2024. Chưa thấy văn bản sửa đổi trong năm 2026. [thứ cấp]
  - https://hatinh.gov.vn/vi/bai-viet/quy-định-mới-về-chữ-ky-điện-tử-va-dịch-vụ-tin-cậy
  - https://thuvienphapluat.vn/van-ban/thue-phi-le-phi/decree-23-2025-nd-cp-digital-signatures-and-trust-services-649650.aspx
- **Điều 4, các loại chứng thư:** chứng thư gốc quốc gia; chứng thư của tổ chức cung cấp dịch vụ tin cậy; chứng thư chữ ký số công cộng; chứng thư chữ ký điện tử chuyên dùng.
- **Điều 7, thời hạn:** chứng thư số công cộng của thuê bao tối đa 3 năm; chứng thư chuyên dùng tối đa 10 năm.
- **Điều 9:** chữ ký điện tử chuyên dùng bảo đảm an toàn được dùng **trong nội bộ** cơ quan hoặc tổ chức, và khi giao dịch với bên ngoài nếu đã được chứng nhận. https://luatvietan.vn/chu-ky-dien-tu-va-dich-vu-tin-cay-theo-nghi-dinh-23-2025.html
- Nghị định công nhận ba mô hình ký: **token phần cứng (USB), ký trên thiết bị di động, và ký số từ xa (remote signing)**. Yêu cầu kết nối với hệ thống định danh điện tử quốc gia để xác minh người ký. Các dịch vụ tin cậy gồm **dấu thời gian** và chứng thực thông điệp dữ liệu (Điều 24, 25). https://fastca.vn/nd-23-2025-nd-cp-ve-chu-ky-dien-tu-va-dich-vu-tin-cay ; https://english.luatvietnam.vn/thue/decree-23-2025-nd-cp-defining-e-signatures-and-trust-services-390758-d1.html

### 2.3 Ký số từ xa: mô hình API của các nhà cung cấp
| Nhà cung cấp | Mô hình | Ghi chú tích hợp |
|---|---|---|
| **Viettel MySign** [gốc, tài liệu API] | Theo chuẩn CSC (Cloud Signature Consortium) | `POST /vtss/service/ras/v1/login` (client_id, client_secret, user_id) trả về access_token. `POST /adss/service/ras/csc/v1/credentials/list` trả về credential_id và chứng thư (Base64, kèm chuỗi). `POST /vtss/service/signHash` gửi `hash[]` (Base64 SHA-256), `hashAlgo`, `signAlgo` (RSA), `documents[]`, `async` (0 hoặc 1), và nhận `signatures[]`. **Chỉ gửi băm, không gửi tài liệu.** Việc nhúng chữ ký vào PDF (PAdES) do phía tích hợp tự làm. Người dùng xác nhận trên app MySign. https://viettel-ca.vn/ho-tro/viettelca/huong-dan-su-dung/h-ng-d-n-t-ch-h-p-api-k--ng-b-d-ch-v-mysign |
| **VNPT SmartCA** [thứ cấp] | Đối tác được cấp client_id và ClientSecret. Lấy token và credentialId, backend **tạo giao dịch ký (tranId)**, người dùng **xác nhận hoặc hủy trên app SmartCA**, rồi backend lấy kết quả. Có SDK Android và iOS. Đã tích hợp sẵn trong VNPT iOffice. | https://smartca.vnpt.vn/help/docs/sdks/sdk/steps/android ; https://github.com/VNPT-SmartCA/vnpt_smartca_sdk_android ; https://www.vietnamplus.vn/go-diem-nghen-cho-ky-voi-vnpt-smartca-post1139465.vnp |
| **FPT CA, BKAV CA, MobiFone/Mobile-ID** | Mô hình tương tự (ký từ xa hoặc RSS, có API ký băm). Mobile-ID có đặc tả RSS API công khai. | https://docs.mobile-id.vn/RSS/RSS-API%20Specifications-V1.7.260225.pdf |

**Luồng chung [suy luận từ các tài liệu trên]:**
1. Server render PDF cuối.
2. Chèn placeholder chữ ký (PAdES, SubFilter `ETSI.CAdES.detached`).
3. Tính SHA-256 của ByteRange.
4. Gọi signHash hoặc tạo giao dịch.
5. Người ký xác nhận trên app hoặc nhập OTP.
6. Nhận chữ ký thô hoặc CMS.
7. Ghép thành CMS SignedData (cert, signingTime) và nhúng vào placeholder.
8. (Tùy chọn) Gắn dấu thời gian TSA để đạt mức PAdES-B-T.

---

## 3. Cách các hệ thống e-office và phê duyệt tại Việt Nam mô hình hóa nghiệp vụ

### 3.1 Hệ thống QLVB và điều hành khu vực công (VNPT iOffice, Viettel VOffice, eGov)
Nguồn chính là HDSD "Quản lý văn bản điều hành VNPT" bản cho chuyên viên (An Giang, 2025) [gốc]: https://angiang.gov.vn/sites/default/files/2025-05/HDSD%20-%20ChuyenVien.pdf

**Tạo văn bản đi (dự thảo):**
- Trường bắt buộc: Trích yếu, Hình thức, Độ khẩn.
- Trường khác: Lĩnh vực, Đơn vị soạn, Loại văn bản, **Hạn xử lý**, Có bản giấy, Tệp đính kèm (cho phép scan), **Văn bản liên quan**, Nội dung xử lý.
- Có tab **"Sơ đồ luồng văn bản"** để xem văn bản đang ở bước nào. Đây chính là phần "workflow đi đâu, đến đâu" mà giảng viên hỏi.

**Các thao tác:**
- **[Lưu]**: lưu nháp.
- **[Chuyển]**: chọn **1 người xử lý chính**, có thể thêm **nhiều người đồng xử lý** (góp ý) và **nhiều người đồng gửi** (để biết).
- **[Luân chuyển]**: chuyển ngang cho chuyên viên khác.
- **[Xin ý kiến]**: chọn một hoặc nhiều người, nhập nội dung hoặc file. Đây là cơ chế **song song, không chặn luồng**.
- Màn hình xử lý có mục **tổng hợp ý kiến** và **lịch sử xử lý**.

**Văn bản đến:**
- [Chuyển xử lý] tới cá nhân hoặc phòng ban; trưởng phòng nhận thay cho phòng.
- **[Trả lại]**.
- **[Văn bản trả lời]**: tạo văn bản đi phúc đáp, liên kết với văn bản đến.
- **[Kết thúc văn bản]**.

**Các hệ thống khác:**
- Bộ Tư pháp có HDSD với các bước: Trình ký, Cập nhật/Xin ý kiến, **Thu hồi**, **Chuyển phát hành dự thảo**, Ký duyệt và trình tiếp phiếu trình. https://www.moj.gov.vn/qt/tintuc/Lists/ChiDaoDieuHanh/Attachments/2855/HDSD_ChuyenVien_QLVB.doc
- Ninh Bình định nghĩa **phiếu trình** là văn bản dùng để trình hoặc xin ý kiến lãnh đạo trước về nội dung văn bản sắp phát hành. Bản nâng cấp có thêm **hủy ký số** và **cập nhật văn bản sau ký**. https://lienthong.ninhbinh.gov.vn/document/Phụ lục tóm tắt các thay đổi(khi nâng cấp_VB_311_VNPT_NBH20200314051734.pdf
- VNPT iOffice: ký nháy, ký số văn bản đi tại mục "văn bản chờ duyệt". https://binhphuoc.gov.vn/uploads/binhphuoc/cks/2019_04/huong-dan-ky-so-tren-vnpt-ioffice.pdf
- UTT eOffice: thông báo qua Email và Zalo cho người kế tiếp trong luồng ký. Trạng thái chỉ chuyển sang "đã duyệt" khi tất cả đã ký. https://itc.utt.edu.vn/wp-content/uploads/2025/12/Huong-dan-su-dung-chuc-nang-ky-so-tren-UTT-Eoffice.pdf

**Luồng văn bản đi điển hình trong e-office [tổng hợp]:**
1. Chuyên viên soạn dự thảo kèm phiếu trình.
2. Trưởng phòng duyệt nội dung (**ký nháy**), hoặc **trả lại** để sửa.
3. (Song song) Xin ý kiến các phòng liên quan.
4. Chánh VP hoặc Văn thư kiểm tra thể thức (**ký nháy thể thức**).
5. Lãnh đạo **ký số chính thức**, hoặc trả lại.
6. Văn thư **cấp số, ký số cơ quan (dấu), vào sổ, phát hành** (gửi liên thông hoặc email) và lưu.
7. Theo dõi phản hồi; có thể **thu hồi** hoặc **đính chính**.

### 3.2 Phần mềm phê duyệt cho doanh nghiệp (MISA AMIS, Base Request, 1Office)
- **Base Request** [gốc, help center]:
  - Người duyệt có 3 lựa chọn: **Approve, Forward, Reject**. https://help.base.vn/support/solutions/articles/63000284948-base-request-how-to-solve-a-request
  - **Return to creator**: phải bật trong phần cấu hình nhóm đề xuất, bắt buộc nhập lý do, chỉ người đến lượt duyệt hoặc người duyệt cao nhất được dùng.
  - Khi trả lại: dữ liệu và tệp đính kèm được giữ, lịch sử được giữ, **SLA chạy lại từ đầu**, các phê duyệt trước đó bị **hủy**. Người tạo bấm "Edit" rồi "Resend", trạng thái quay về Pending. https://help.base.vn/support/solutions/articles/63000284950-base-request-return-a-request
  - Có **người duyệt theo điều kiện** (ví dụ theo giá trị trường), **quản lý trực tiếp** làm người duyệt, **người duyệt linh hoạt** (người tạo @mention), cấu hình thứ tự duyệt, và thay người duyệt hàng loạt.
    - https://help.base.vn/support/solutions/articles/63000284880-base-request-how-to-set-up-conditional-approvers
    - https://help.base.vn/support/solutions/articles/63000268684-base-request-how-to-set-up-direct-manager-as-approver
    - https://help.base.vn/support/solutions/articles/63000268690-base-request-replace-approver
- **MISA AMIS Quy trình:**
  - Tạm ứng tiền mặt tự động đi qua **Kế toán xét duyệt** rồi **Giám đốc phê duyệt**.
  - Sau khi duyệt, dữ liệu **đẩy sang AMIS Kế toán** để lập phiếu chi hoặc quyết toán tạm ứng. Hệ thống theo dõi để **không chi vượt mức đã duyệt**.
  - Chỉ người có quyền "Thiết kế quy trình" mới cấu hình được luồng.
  - Phê duyệt được định nghĩa là: đồng ý, từ chối, hoặc **yêu cầu điều chỉnh**; quyền duyệt theo loại nghiệp vụ và giá trị.
  - Nguồn: https://helpact.misa.vn/kb/tu-dong-hoa-quy-trinh-tam-ung-thanh-toan-quyet-toan-tam-ung/ ; https://amis.misa.vn/?p=133815 ; https://amis.misa.vn/289259/phe-duyet-la-gi/
- **1Office:** có phân hệ Văn bản (số hóa văn bản đi và đến), **1Sign** (ký số không tiếp xúc) và 1CA tích hợp vào quy trình. https://1office.vn/en/van-ban ; https://1office.vn/en/1sign

---

## 4. Các loại đề nghị nội bộ phổ biến và quy tắc duyệt thực tế

Lưu ý: doanh nghiệp tư nhân **tự quy định** hạn mức trong Quy chế tài chính hoặc Quy chế phân cấp, ủy quyền. Pháp luật không quy định một con số chung. Các ngưỡng dưới đây là **thông lệ** để dùng làm seed demo.

**Chứng từ kế toán:** từ năm tài chính 2026, **Thông tư 99/2025/TT-BTC** (ban hành 27/10/2025, có hiệu lực từ 01/01/2026) thay Thông tư 200/2014. Phiếu chi là Mẫu 02-TT, Phụ lục 1. Doanh nghiệp được tự thiết kế chứng từ nếu đủ nội dung bắt buộc. [thứ cấp] https://luatvietnam.vn/tin-van-ban-moi/da-co-thong-tu-99-2025-tt-btc-thay-the-thong-tu-200-2014-tt-btc-ve-che-do-ke-toan-doanh-nghiep-186-105033-article.html ; https://kpmg.com/vn/vi/home/phan-tich-chuyen-sau/2025/11/key-changes-in-vietnamese-accounting-system-for-enterprises.html

| Loại | Luồng duyệt thường gặp | Hạn mức hoặc điều kiện (seed demo) | Đính kèm bắt buộc |
|---|---|---|---|
| **Đề nghị tạm ứng** | Quản lý trực tiếp → Kế toán kiểm tra → Kế toán trưởng → Giám đốc (theo hạn mức) | ≤ 5 triệu: KTT duyệt cuối. ≤ 50 triệu: GĐ/CFO. > 50 triệu: TGĐ. Chặn nếu còn tạm ứng cũ chưa quyết toán. | Lý do, kế hoạch hoặc dự toán. Công tác: quyết định cử đi công tác. |
| **Đề nghị thanh toán** (bao gồm quyết toán tạm ứng) | Quản lý → Kế toán kiểm tra chứng từ → KTT → GĐ/CFO | Theo số tiền như trên. Tự trừ số đã tạm ứng. | **Hóa đơn GTGT** (bắt buộc với khoản từ 5 triệu chi bằng chuyển khoản để được trừ thuế), hợp đồng, biên bản nghiệm thu hoặc giao nhận, bảng kê. |
| **Mua sắm** | Phòng đề xuất → Trưởng phòng → (IT hoặc HC thẩm định kỹ thuật) → Mua hàng → KTT → GĐ/CEO | < 20 triệu: 1 báo giá. 20–100 triệu: **3 báo giá** và bảng so sánh. > 100 triệu: tờ trình kèm quyết định phê duyệt, có hợp đồng. | Báo giá, bảng so sánh, cấu hình hoặc thông số, dự toán. https://amis.misa.vn/234425/quy-trinh-mua-sam-hang-hoa-tren-duoi-50-trieu/ ; https://amis.misa.vn/234675/quy-trinh-mua-sam-hang-hoa-tren-100-trieu/ |
| **Nghỉ phép** | Quản lý trực tiếp → (HCNS ghi nhận). Trên 3 ngày: thêm cấp trưởng đơn vị. | Kiểm tra số ngày phép còn lại (BLLĐ 2019 Điều 113: tối thiểu 12 ngày mỗi năm với điều kiện bình thường). Có người bàn giao công việc. | Giấy tờ y tế (nghỉ ốm). Đầu ra theo **Mẫu 1.10 Giấy nghỉ phép (GNP)**. |
| **Công tác** | Quản lý → GĐ khối → (nếu kèm tạm ứng: Kế toán) | Đi nước ngoài: TGĐ duyệt. Đầu ra là **Quyết định cử đi công tác** (QĐ) hoặc **Giấy đi đường**. | Kế hoạch, dự toán chi phí. Khi quyết toán: vé, hóa đơn khách sạn, giấy đi đường có xác nhận nơi đến. |

---

## 5. Đề xuất cụ thể cho OmniFlow (ở quy mô đồ án)

Mục tiêu là trả lời từng ý của giảng viên:
- (a) in ấn
- (b) chữ ký số
- (c) công văn
- (d) trả lại, sửa, trình lại cho đến khi đạt
- (e) workflow đi đâu, đến đâu

Stack hiện có của dự án: Next 16, Drizzle + Postgres, antd, Playwright có sẵn trong devDeps, S3.

### 5.1 Định dạng số văn bản
- Bảng `document_registers`: `(id, org_id, kind ['OUT','IN'], year, book_no, prefix_rule, next_seq)`. Mỗi năm một sổ.
- Cấp số **trong transaction** bằng `UPDATE ... SET next_seq = next_seq + 1 RETURNING next_seq`. Có ràng buộc `UNIQUE(register_id, seq)`. Reset ngày 01/01 bằng cách tạo sổ năm mới.
- Hiển thị số dạng `lpad(seq, 2, '0')`, khớp với quy tắc "số nhỏ hơn 10 thêm 0".
- **Ký hiệu:**
  - Văn bản có tên loại: `{seq}/{TYPE}-{ORG}`, ví dụ `05/TTr-OMF`, `12/QĐ-OMF`, `03/GNP-OMF`.
  - Công văn: `{seq}/{ORG}-{DEPT}`, ví dụ `27/OMF-KT`.
  - Mã đơn đề nghị nội bộ (chưa phải văn bản hành chính) đánh riêng, ví dụ `DN-2026-000123`. **Không dùng chung** sổ với văn bản đi.
- Số **chỉ được cấp sau khi ký chính thức**, đúng Điều 15. Dự thảo không có số, chỉ có mã định danh nội bộ (uuid).
- **Số đến** dùng một sổ riêng (`kind='IN'`).

### 5.2 Vòng đời văn bản đi (công văn, tờ trình, quyết định)
```
DRAFT ──submit──▶ REVIEW_CONTENT (trưởng đơn vị: ký nháy nội dung)
  ▲                    │approve            │return(lý do)
  │◀──────────────────────────────────────┘
  │                    ▼
  │            CONSULTING (xin ý kiến song song, không chặn; tổng hợp ý kiến)
  │                    ▼
  │            REVIEW_FORMAT (Văn thư/Chánh VP: kiểm tra thể thức, ký nháy)
  │◀──return───────────┤
  │                    ▼
  │            PENDING_SIGN (người có thẩm quyền: ký số chính thức; KT./TL./TUQ.)
  │◀──return───────────┤
                       ▼ sign
               SIGNED → Văn thư: cấp số + đóng dấu số (ký số cơ quan) + vào sổ đi
                       ▼
               ISSUED (phát hành: gửi nơi nhận nội bộ → tạo văn bản đến bên nhận; email ngoài)
                       ▼
               ARCHIVED │ RECALLED (thu hồi: đóng băng) │ CORRECTED (đính chính bằng công văn mới, liên kết)
```
- **Phiên bản dự thảo** là bắt buộc (`document_versions`). Mỗi lần trả lại rồi sửa thì tạo version mới. Hiển thị diff hoặc danh sách phiên bản, đúng yêu cầu "lưu các dự thảo" của PL VI.
- **Ký nháy** được lưu như một approval có `kind='initial'`. Có thể in ký nháy dạng chữ tắt ở cuối mục "Nơi nhận", sát dòng "Lưu: VT".
- **Văn bản đến** (thiếu nhiều nhất hiện nay):
  1. Văn thư tiếp nhận (upload hoặc nhận từ phát hành nội bộ) và cấp số đến.
  2. Trình lãnh đạo, lãnh đạo ghi **ý kiến chỉ đạo**.
  3. Phân công **chủ trì** (1), **phối hợp** (n), **để biết** (n), kèm **hạn xử lý**.
  4. Xử lý. Người chủ trì có thể **trả lại**, **chuyển xử lý**, hoặc **tạo văn bản trả lời** (liên kết hai chiều).
  5. Kết thúc.
  6. Báo cáo **tình hình giải quyết** (đúng hạn, quá hạn).
- In **Sổ đăng ký văn bản đi và đến** cùng **Phiếu giải quyết văn bản đến** theo PL IV.

### 5.3 Vòng đời đơn đề nghị với trả lại và trình lại
```
DRAFT → SUBMITTED → IN_REVIEW(step k) ─approve→ step k+1 … → APPROVED → (EXECUTED: kế toán chi/HC xếp lịch) → CLOSED
                         │                                                 
                         ├─ request_changes(lý do, trường cần sửa) → RETURNED → (người tạo sửa → version+1) → RESUBMITTED → về step 1 (hoặc step đã trả, cấu hình)
                         ├─ reject(lý do) → REJECTED (kết thúc; muốn làm lại thì "nhân bản đơn")
                         ├─ forward/delegate → người khác cùng step
                         └─ consult (xin ý kiến song song, không chặn)
người tạo: withdraw khi chưa ai duyệt → DRAFT; cancel → CANCELLED
```
- **Phân biệt rõ ba hành động:**
  - **Trả lại để bổ sung**: có thể sửa và trình lại không giới hạn số vòng.
  - **Từ chối**: kết thúc đơn.
  - **Rút đơn**.
- Tham số theo từng loại đơn: `resubmit_restart = 'from_start' | 'from_returning_step'`. Base mặc định chạy lại từ đầu và hủy các phê duyệt cũ.
- **Mỗi vòng** đều lưu `round_no`, phiên bản dữ liệu (snapshot form và tệp), lý do trả lại. Timeline hiển thị "Vòng 1: trả lại bởi Kế toán (thiếu hóa đơn) → Vòng 2: …".
- **Điều kiện rẽ nhánh**: bước có `condition` (ví dụ `amount > 50_000_000`) thì thêm bước CEO. Kèm **danh sách đính kèm bắt buộc** cho mỗi loại đơn và chặn submit khi thiếu.
- **SLA từng bước**: đã có script `sla:remind`. Thêm hiển thị quá hạn.
- **Ủy quyền** (đã có): khi in, thêm "TUQ." hoặc ghi "Duyệt thay bởi …".
- **Sơ đồ luồng** (trả lời "đi đâu, đến đâu"): trên trang chi tiết đơn, vẽ các bước dạng Steps của antd (`Steps` hoặc `Timeline`), mỗi bước có trạng thái done, current, returned, pending, cùng người, thời điểm, ý kiến. Thêm một trang "Sơ đồ quy trình" cho mỗi loại đơn trong phần admin.
- **Đầu ra sau khi duyệt**: đơn đã duyệt có thể **sinh văn bản hành chính**. Ví dụ đơn nghỉ phép sinh "Giấy nghỉ phép số 03/GNP-OMF"; đơn mua sắm lớn sinh "Tờ trình" rồi "Quyết định phê duyệt mua sắm". Văn bản này đi qua luồng ký số, cấp số và phát hành ở mục 5.2. Đây là điểm nối giữa phê duyệt và văn thư, và là phần giảng viên đang chờ.

### 5.4 Mẫu in HTML/PDF theo NĐ 30 (đặc tả cho developer)
**Kỹ thuật:**
- Dùng route `/print/documents/[id]` để render HTML.
- Xuất PDF bằng `page.pdf({ format: 'A4', margin:{ top:'20mm', bottom:'20mm', left:'30mm', right:'15mm' }, displayHeaderFooter:true })` của Playwright (đã có trong devDeps; production cần `playwright-core` + chromium), hoặc đơn giản là `window.print()` với `@page`.
- Không cần thêm thư viện PDF cho phần render.

**CSS khung:**
```css
@page { size: A4; margin: 20mm 15mm 20mm 30mm; }
@page :first { @top-center { content: none } }
body { font-family: "Times New Roman", serif; color:#000; font-size:14pt; }
.header { display:grid; grid-template-columns: 2fr 3fr; column-gap: 4mm; }
.header .left, .header .right { text-align:center; }
.org-parent { font-size:13pt; text-transform:uppercase; }
.org-name   { font-size:13pt; font-weight:700; text-transform:uppercase; }
.rule-short { width:40%; margin:1pt auto 0; border-top:1px solid #000; }
.nation     { font-size:13pt; font-weight:700; text-transform:uppercase; white-space:nowrap; }
.motto      { font-size:14pt; font-weight:700; display:inline-block; border-bottom:1px solid #000; }
.number     { font-size:13pt; margin-top:6pt; }
.vv         { font-size:13pt; margin-top:6pt; }
.date       { font-size:14pt; font-style:italic; margin-top:6pt; }
.title      { text-align:center; font-weight:700; margin-top:12pt; }
.title .type{ text-transform:uppercase; }
.body p     { text-align:justify; text-indent:1.27cm; margin:0 0 6pt; line-height:1.3; }
.bases p    { font-style:italic; }
.footer     { display:grid; grid-template-columns: 1fr 1fr; margin-top:12pt; }
.recipients .label { font-size:12pt; font-style:italic; font-weight:700; }
.recipients li     { font-size:11pt; list-style:none; }
.signer     { text-align:center; position:relative; }
.signer .authority { font-weight:700; text-transform:uppercase; }
.signer .sigbox    { height:30mm; position:relative; }
.signer img.sig    { position:absolute; left:50%; transform:translateX(-50%); height:22mm; }
.signer img.seal   { position:absolute; width:36mm; height:36mm;
                     left:calc(50% - 18mm - 22mm); top:-4mm; opacity:.95; }
.signer .name      { font-weight:700; }
.urgent { border:1px solid #c00; color:#c00; font-weight:700; padding:0 4pt; display:inline-block; }
.contact { border-top:1px solid #000; font-size:11pt; margin-top:12pt; }
```
Chỉnh `img.seal` để dấu trùm khoảng 1/3 bên trái của ảnh chữ ký. Dấu tròn tròn của doanh nghiệp thường có đường kính 36–40 mm.

**Bố cục (từ trên xuống):**
1. **Khối đầu trang**, chia hai cột khoảng 40/60:
   - **Trái (ô 2 và 3)**: TÊN CƠ QUAN CHỦ QUẢN (in hoa, thường), TÊN CƠ QUAN BAN HÀNH (in hoa, đậm), gạch ngắn, rồi `Số: 05/TTr-OMF`. Nếu là công văn thì thêm `V/v ...` (cỡ 12–13) dưới số.
   - **Phải (ô 1 và 4)**: CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM (in hoa, đậm), `Độc lập - Tự do - Hạnh phúc` (đậm, gạch dưới bằng chiều dài chữ), rồi *"Hà Nội, ngày 05 tháng 02 năm 2026"* (nghiêng, cùng dòng với "Số").
   - Ô 10b (độ khẩn) nằm dưới số ký hiệu.
2. **Ô 9a (chỉ với công văn, tờ trình, báo cáo)**: dòng `Kính gửi: ...` căn giữa. Nếu nhiều nơi nhận thì làm danh sách "- ...;".
3. **Ô 5a**: tên loại (VD "TỜ TRÌNH", in hoa, đậm, căn giữa), trích yếu (đậm), gạch ngắn. Công văn không có ô này.
4. **Ô 6, nội dung**: căn cứ (nghiêng) rồi các đoạn văn căn đều. Quyết định thì có các "Điều 1.", "Điều 2.", in đậm.
5. **Khối chân văn bản**, hai cột:
   - **Trái (ô 9b)**: *Nơi nhận:* (nghiêng đậm, cỡ 12), danh sách cỡ 11: "- Như trên;", "- …;", "- Lưu: VT, KT(2)." Bên dưới có thể đặt ký hiệu người soạn và số bản (ô 12, cỡ 11).
   - **Phải (ô 7 và 8)**: "KT. GIÁM ĐỐC" rồi "PHÓ GIÁM ĐỐC" (in hoa, đậm), khoảng ký 25–30 mm chứa **ảnh chữ ký (PNG xanh)** và **ảnh dấu (PNG đỏ) đè 1/3 bên trái**, cuối cùng là **Họ tên** (đậm).
6. **Ô 13**: đường kẻ ngang hết chiều rộng, phía dưới là địa chỉ, điện thoại, email (cỡ 11) ở chân trang 1.
7. **Phụ lục** (nếu có): trang mới, "Phụ lục I" (đậm, cỡ 14, căn giữa), TÊN PHỤ LỤC (in hoa, đậm), *(Kèm theo Tờ trình số 05/TTr-OMF ngày 05/02/2026 của …)* in nghiêng.
8. Số trang từ trang 2 trở đi, căn giữa lề trên. Khi dùng Playwright thì đặt `headerTemplate` có `<span class="pageNumber">` và ẩn ở trang 1 bằng JS hoặc dùng hai lượt render.
9. **Bản in từ hệ thống**: chân trang hiện "In từ OmniFlow lúc … bởi …" cùng mã QR hoặc URL tra cứu `/verify/{docId}`. Điều này đáp ứng yêu cầu "đánh dấu văn bản in ra từ Hệ thống" của PL VI.

**Mẫu cho đơn đề nghị** (Phiếu đề nghị tạm ứng, thanh toán, mua sắm): dùng cùng khung đầu trang, tên loại "GIẤY ĐỀ NGHỊ THANH TOÁN". Nội dung là bảng thông tin (người đề nghị, bộ phận, số tiền bằng số và **bằng chữ**, lý do, danh sách chứng từ kèm theo). Cuối trang là **bảng chữ ký ngang** theo từng bước duyệt: Người đề nghị | Trưởng bộ phận | Kế toán | Kế toán trưởng | Giám đốc. Mỗi ô gồm tên, thời điểm duyệt, ảnh chữ ký hoặc "Đã ký số", và ý kiến. Đây là kiểu phiếu doanh nghiệp in ra đính kèm chứng từ.

### 5.5 Chữ ký số cho bản demo
**Phương án khuyến nghị:** PAdES với CA nội bộ, kèm ảnh chữ ký. Phương án này đủ cho demo và trung thực về mặt pháp lý.

1. **CA nội bộ** (OpenSSL, làm một lần):
   - Root CA "OmniFlow Demo Root CA". Khóa giữ ngoài repo, chỉ dùng để cấp chứng thư.
   - Chứng thư cá nhân cho từng người ký: CN là họ tên, O=OmniFlow, OU là phòng, emailAddress.
   - Một chứng thư **"tổ chức"** (CN=Công ty OmniFlow) đóng vai **dấu cơ quan**.
   - Lưu khóa bí mật **mã hóa** trong DB hoặc KMS (S3 hiện có cũng được nếu được mã hóa). Không bao giờ đưa khóa xuống client.
2. **Luồng ký (mô phỏng ký số từ xa giống MySign hoặc SmartCA):**
   1. Người ký bấm "Ký số".
   2. Server render PDF (5.4) và chèn placeholder bằng `@signpdf/placeholder-pdf-lib` (SubFilter `ETSI.CAdES.detached`, gắn widget hình chữ ký ở vị trí ô 7c).
   3. Server tạo **giao dịch ký** và gửi **OTP qua email**. Có thể dùng nodemailer đã có, hoặc mã TOTP.
   4. Người dùng nhập OTP. Bước này mô phỏng việc "xác nhận trên app".
   5. Server ký bằng `@signpdf/signpdf` và `@signpdf/signer-p12`. Đây là phụ thuộc mới, nhưng nhỏ và là phương án tiêu chuẩn. https://www.npmjs.com/package/@signpdf/signpdf
   6. Văn thư cấp số, rồi **ký lần hai bằng chứng thư tổ chức** (incremental update, không phá chữ ký thứ nhất). Bước này tương ứng "ký số của cơ quan" (ô 8). Hình dấu đè 1/3 chữ ký.
   7. Lưu file `.signed.pdf` cùng SHA-256 và trạng thái `signatures[]` (signer, cert serial, signingTime, hash).
3. **Kiểm tra:**
   - Trang `/verify/{id}`: tính lại hash và kiểm tra chuỗi chứng thư về Root nội bộ, hiển thị "Hợp lệ" hoặc "Đã bị sửa".
   - Mở bằng Adobe Reader sẽ thấy chữ ký. Báo "unknown identity" là bình thường, trừ khi import Root CA vào Reader.
   - Đây là minh chứng cho tính toàn vẹn (Điều 22.3d).
4. **Trường hợp không kịp làm PAdES:** dùng mức tối thiểu "chữ ký điện tử". Hash nội dung, ký bằng `crypto.sign` của Node với khóa từng người, lưu chữ ký và hiển thị ảnh chữ ký cùng khối thông tin ký. Cách này không cần phụ thuộc mới, nhưng file PDF không tự kiểm tra được bằng Reader.
5. **Thiết kế mở rộng:**
   - Interface `Signer { sign(hash): Promise<{cms|signature, cert}> }` với hai triển khai: `InternalCaSigner` và (về sau) `RemoteCscSigner` theo đúng API MySign: login → credentials/list → signHash.
   - Khi trình bày, nói rõ: "Thay CA nội bộ bằng VNPT SmartCA hoặc Viettel MySign chỉ cần đổi lớp Signer."

**Ghi chú pháp lý để đưa vào báo cáo:**
- Chữ ký từ CA nội bộ là **chữ ký điện tử chuyên dùng** (Luật GDĐT 2023, Điều 22.1a). Chữ ký này **không bị phủ nhận giá trị** (Điều 23.1) và phù hợp cho **giao dịch nội bộ** khi có quy chế nội bộ thừa nhận.
- Nó **chưa tương đương chữ ký tay hoặc con dấu** theo Điều 23.2 và 23.3, vì chưa phải chữ ký số do CA công cộng được cấp phép cấp, cũng chưa được Bộ KH&CN chứng nhận "bảo đảm an toàn" (Điều 25).
- Văn bản gửi ra ngoài phải dùng chữ ký số công cộng (VNPT SmartCA, Viettel MySign, FPT CA, BKAV…), có kiểm tra trạng thái chứng thư (OCSP/CRL) và nên có dấu thời gian (TSA, NĐ 23/2025).
- Khu vực nhà nước dùng chữ ký số chuyên dùng công vụ (NĐ 68/2024, Ban Cơ yếu).
- Bản demo **không** có: HSM, kiểm tra OCSP, TSA, định danh qua VNeID. Đây là giới hạn đã biết.

### 5.6 Thứ tự ưu tiên triển khai (đề xuất)
1. Thêm **trả lại, sửa, trình lại** có vòng và phiên bản, cùng **sơ đồ luồng** trên chi tiết đơn. Đây là việc rẻ nhất và đúng nhất lời phê.
2. Làm **mẫu in A4 theo NĐ 30** cho đơn đề nghị (phiếu có bảng chữ ký), xuất PDF.
3. Thêm module **Văn bản đi**: dự thảo, ký nháy, ký, **cấp số theo sổ năm**, phát hành, vào sổ. Kèm mẫu Công văn (1.5) và Tờ trình hoặc văn bản có tên loại (1.4).
4. Làm **ký số PAdES với CA nội bộ** cộng OTP, cùng trang verify.
5. Thêm **Văn bản đến**: số đến, phân công chủ trì, phối hợp, để biết, hạn xử lý, văn bản trả lời. In sổ đi, sổ đến và phiếu giải quyết.
6. Thêm **điều kiện theo số tiền** và **đính kèm bắt buộc** theo loại đơn. Sinh văn bản (GNP, QĐ, TTr) từ đơn đã duyệt.

---

## Phụ lục: danh sách nguồn
- NĐ 30/2020 (trang tra cứu): https://thuvienphapluat.vn/van-ban/bo-may-hanh-chinh/Nghi-dinh-30-2020-ND-CP-cong-tac-van-thu-436532.aspx
- Phụ lục NĐ 30 (PDF gốc): https://vanban.vcci.com.vn/hm_content/uploads/van-ban/ND_30-2020-ND-CP_Phu_luc.pdf
- Điều 8–24 NĐ 30: https://caselaw.vn/van-ban-phap-luat/351088-nghi-dinh-so-30-2020-nd-cp-ngay-05-03-2020-cua-chinh-phu-ve-cong-tac-van-thu
- Bảng thể thức theo ô: https://thuviennhadat.vn/phap-luat/so-do-bo-tri-cac-thanh-phan-the-thuc-van-ban-hc-ap-dung-tu-0532020-640632.html
- Kế hoạch sửa NĐ 30 (2026): https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/tu-van-phap-luat/106673/se-sua-nghi-dinh-30-ve-cong-tac-van-thu
- Hướng dẫn ký số theo NĐ 30 (Tây Ninh): https://thanhpho.tayninh.gov.vn/uploads/news/2023_07/huong-dan-ky-so-theo-nd-30.pdf ; Lạng Sơn: https://sotc.langson.gov.vn/upload/105374/20231225/6b57257d499b0d24fc3451fe7d07dbccNh_E1_BB_AFng_20thay_20_C4_91_E1_BB_95i_20b_E1_BA_AFt_20bu_E1_BB_99c_20v_E1_BB_81_20th_E1_BB_83_20th_E1_BB_A9c_20v_C3_A0_20c_C3_A1ch_20tr_C3_ACnh_20b_C3_A0y_20v_C4_83n_20b_E1_BA_A3n.pdf
- Luật GDĐT, văn bản hợp nhất 2026: https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/10/154-vbhn-vpqh.signed.pdf ; Luật 20/2023/QH15: https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Luat-Giao-dich-dien-tu-2023-20-2023-QH15-513347.aspx
- NĐ 23/2025: https://thuvienphapluat.vn/van-ban/thue-phi-le-phi/decree-23-2025-nd-cp-digital-signatures-and-trust-services-649650.aspx ; https://hatinh.gov.vn/vi/bai-viet/quy-định-mới-về-chữ-ky-điện-tử-va-dịch-vụ-tin-cậy ; https://fastca.vn/nd-23-2025-nd-cp-ve-chu-ky-dien-tu-va-dich-vu-tin-cay
- NĐ 68/2024: https://luatvietnam.vn/hanh-chinh/nghi-dinh-68-2024-nd-cp-cua-chinh-phu-quy-dinh-ve-chu-ky-so-chuyen-dung-cong-vu-357645-d1.html
- Viettel MySign API: https://viettel-ca.vn/ho-tro/viettelca/huong-dan-su-dung/h-ng-d-n-t-ch-h-p-api-k--ng-b-d-ch-v-mysign
- VNPT SmartCA SDK: https://smartca.vnpt.vn/help/docs/sdks/sdk/steps/android ; https://doitac-smartca.vnpt.vn/help/docs/tich-hop/tich-hop-ky-smart-ca/ky-so/sdk/android/
- Mobile-ID RSS API: https://docs.mobile-id.vn/RSS/RSS-API%20Specifications-V1.7.260225.pdf
- HDSD QLVB VNPT (An Giang): https://angiang.gov.vn/sites/default/files/2025-05/HDSD%20-%20ChuyenVien.pdf
- HDSD QLVB Bộ Tư pháp: https://www.moj.gov.vn/qt/tintuc/Lists/ChiDaoDieuHanh/Attachments/2855/HDSD_ChuyenVien_QLVB.doc
- Ký số trên VNPT iOffice: https://binhphuoc.gov.vn/uploads/binhphuoc/cks/2019_04/huong-dan-ky-so-tren-vnpt-ioffice.pdf
- UTT eOffice ký số: https://itc.utt.edu.vn/wp-content/uploads/2025/12/Huong-dan-su-dung-chuc-nang-ky-so-tren-UTT-Eoffice.pdf
- Base Request: https://help.base.vn/support/solutions/articles/63000284950-base-request-return-a-request ; https://help.base.vn/support/solutions/articles/63000284948-base-request-how-to-solve-a-request ; https://help.base.vn/support/solutions/articles/63000284880-base-request-how-to-set-up-conditional-approvers
- MISA AMIS: https://helpact.misa.vn/kb/tu-dong-hoa-quy-trinh-tam-ung-thanh-toan-quyet-toan-tam-ung/ ; https://amis.misa.vn/289259/phe-duyet-la-gi/ ; https://amis.misa.vn/234425/quy-trinh-mua-sam-hang-hoa-tren-duoi-50-trieu/
- 1Office: https://1office.vn/en/van-ban ; https://1office.vn/en/1sign
- TT 99/2025/TT-BTC: https://luatvietnam.vn/tin-van-ban-moi/da-co-thong-tu-99-2025-tt-btc-thay-the-thong-tu-200-2014-tt-btc-ve-che-do-ke-toan-doanh-nghiep-186-105033-article.html
- @signpdf: https://www.npmjs.com/package/@signpdf/signpdf ; https://github.com/vbuch/node-signpdf
