# Review 5 — Pháp lý tài chính cho OmniFlow (cập nhật 18/12/2026)

Phạm vi: đề nghị chi/thanh toán, hóa đơn GTGT, ngân sách, tạm ứng – hoàn ứng, phiếu chi / ủy nhiệm chi, ký duyệt, lưu trữ, dữ liệu cá nhân người nhận tiền.

Quy ước độ tin cậy:
- **[GỐC]**: đã đọc văn bản gốc hoặc văn bản hợp nhất trên cổng chính thức hay cơ sở dữ liệu luật.
- **[THỨ CẤP]**: lấy từ bản tin của Big4, MISA, LuatVietnam hoặc Thư viện Pháp luật; chưa đọc được nguyên văn vì trang trả 403 hoặc PDF bị mã hóa.
- **[CHƯA XÁC NHẬN]**: cần kế toán hoặc luật sư đối chiếu trước khi đưa lên production.

> Đây là kết quả rà soát kỹ thuật cho phần mềm, không phải tư vấn pháp lý. Mọi ngưỡng số được đặt thành **config có ngày hiệu lực**, không hard-code. Lý do: riêng năm 2025–2026, ngưỡng tiền mặt, nghị định hóa đơn, thông tư kế toán và thông tư đăng ký thuế đều đã đổi.

---

## 0. Bản đồ văn bản đang có hiệu lực (tháng 12/2026)

| Lĩnh vực | Văn bản hiện hành | Văn bản đã bị thay thế | Độ tin cậy |
|---|---|---|---|
| Kế toán (luật) | Luật Kế toán 88/2015/QH13, sửa đổi bởi Luật 56/2024/QH15 (hiệu lực 01/01/2025) | — | [GỐC] cho điều khoản; nội dung sửa đổi [THỨ CẤP] |
| Kế toán (nghị định) | NĐ 174/2016/NĐ-CP (VBHN 02/VBHN-BTC 2019) | — | [GỐC] |
| Chế độ kế toán DN lớn | **TT 99/2025/TT-BTC** (ký 27/10/2025, hiệu lực 01/01/2026, áp dụng cho năm tài chính bắt đầu từ ngày đó) | TT 200/2014/TT-BTC | [THỨ CẤP] (KPMG, MISA) |
| Chế độ kế toán DNNVV | TT 133/2016/TT-BTC **vẫn còn hiệu lực**; TT 46/2025 sửa Điều 10; dự thảo thay thế đã có từ 09/2026 nhưng chưa ban hành | TT 132/2018 (DN siêu nhỏ) bị TT 58/2026 thay | [THỨ CẤP] |
| Hóa đơn, chứng từ điện tử | **NĐ 254/2026/NĐ-CP** + **TT 91/2026/TT-BTC** (cùng ký 30/6/2026, hiệu lực 01/7/2026) | NĐ 123/2020, NĐ 70/2025, Điều 1 NĐ 41/2022, TT 32/2025 (TT 32 đã thay TT 78/2021) | [THỨ CẤP] (EY, KPMG, LuatVietnam) |
| Quản lý thuế | **Luật QLT 108/2025/QH15** (hiệu lực 01/7/2026) | Luật QLT 38/2019 | [THỨ CẤP] |
| Đăng ký thuế, MST | **TT 90/2026/TT-BTC** (hiệu lực 01/7/2026) | TT 86/2024/TT-BTC | [THỨ CẤP] |
| Thuế GTGT | Luật 48/2024/QH15 (hiệu lực 01/7/2025), sửa bởi Luật 90/2025 và Luật 149/2025 (hiệu lực 01/01/2026); NQ 204/2025 giảm thuế suất còn 8% **đến hết 31/12/2026**; NĐ 181/2025 (đã sửa bởi NĐ 359/2025 và NĐ 144/2026) | Luật 13/2008 | [GỐC] (VBHN 12/VBHN-VPQH 2026) |
| Thuế TNDN | Luật 67/2025/QH15; **NĐ 320/2025/NĐ-CP** (hiệu lực 15/12/2025, áp dụng từ kỳ tính thuế 2025); TT 20/2026/TT-BTC | Luật 14/2008, NĐ 218/2013, TT 78/2014, TT 96/2015 | [THỨ CẤP] |
| Thuế TNCN | Luật 109/2025/QH15 (hiệu lực 01/7/2026; riêng tiền lương, tiền công áp dụng cho kỳ tính thuế 2026), sửa bởi Luật 09/2026/QH16; **NĐ 253/2026/NĐ-CP** | Luật TNCN 2007, TT 111/2013 | [THỨ CẤP] |
| Giao dịch điện tử | Luật GDĐT 20/2023/QH15 (VBHN 154/VBHN-VPQH ngày 28/9/2026); NĐ 23/2025/NĐ-CP về chữ ký điện tử | — | [GỐC] |
| Dữ liệu cá nhân | **Luật BVDLCN 91/2025/QH15** (hiệu lực 01/01/2026) + **NĐ 356/2025/NĐ-CP** (hiệu lực 01/01/2026); NĐ 330/2026 về xử phạt | NĐ 13/2023/NĐ-CP | [THỨ CẤP] |
| Thanh toán không dùng tiền mặt | NĐ 52/2024/NĐ-CP; TT 09/2015/TT-BTC (giao dịch tài chính của DN) | — | [THỨ CẤP]; tình trạng của TT 09/2015 trong năm 2026 [CHƯA XÁC NHẬN] |
| Doanh nghiệp | Luật DN 59/2020/QH14, sửa bởi Luật 76/2025/QH15 (hiệu lực 01/7/2025); BLDS 2015 (đại diện theo ủy quyền) | — | [THỨ CẤP] |

**Cảnh báo cho giảng viên và người chấm:** nếu tài liệu thiết kế v2 còn trích "NĐ 123/2020", "TT 78/2021", "TT 200/2014" hay "NĐ 13/2023" như văn bản hiện hành thì **sai tại thời điểm 12/2026**. Cần sửa thành NĐ 254/2026, TT 91/2026, TT 99/2025 (hoặc TT 133/2016 cho DNNVV) và Luật 91/2025 cùng NĐ 356/2025.

---

## 1. Luật Kế toán — chứng từ, chữ ký, sửa sai, lưu trữ

Nguồn: Luật Kế toán 88/2015 trên caselaw.vn [GỐC]. Từ 01/01/2025, Luật 56/2024 bỏ yêu cầu bắt buộc ghi tên và địa chỉ bên nhận chứng từ (sửa điểm d khoản 1 Điều 16) [THỨ CẤP].

### 1.1 Nội dung bắt buộc của chứng từ (Điều 16 khoản 1)
- a) Tên và số hiệu chứng từ.
- b) Ngày, tháng, năm lập.
- c) Tên, địa chỉ của bên lập chứng từ.
- d) Tên, địa chỉ của bên nhận chứng từ. **Không còn bắt buộc từ 01/01/2025**, nhưng phần mềm vẫn nên giữ.
- đ) Nội dung nghiệp vụ kinh tế, tài chính phát sinh.
- e) Số lượng, đơn giá, số tiền bằng số. Với chứng từ thu, chi tiền, **tổng số tiền phải ghi cả bằng số và bằng chữ**.
- g) Chữ ký và họ tên của người lập, người duyệt và những người liên quan.

### 1.2 Lập chứng từ (Điều 18)
- Khoản 1: mỗi nghiệp vụ **chỉ lập chứng từ một lần**. App phải chặn trùng, ví dụ cùng một hóa đơn gắn vào hai đề nghị thanh toán.
- Khoản 2: nếu chưa có mẫu, đơn vị tự lập nhưng phải đủ nội dung của Điều 16.
- Khoản 3: không viết tắt, **không tẩy xóa hay sửa chữa**. Chứng từ đã bị tẩy xóa, sửa chữa **không có giá trị thanh toán và ghi sổ**. Viết sai thì gạch chéo để hủy, tức là hủy rồi lập chứng từ mới.
- Khoản 5: người lập, người duyệt và người ký chịu trách nhiệm về nội dung.
- Khoản 6: chứng từ điện tử được in ra giấy hoặc lưu trên phương tiện điện tử, với điều kiện an toàn, bảo mật và tra cứu được trong suốt thời hạn lưu trữ.

### 1.3 Chứng từ điện tử (Điều 17)
- Chứng từ điện tử phải có đủ nội dung của Điều 16 và được bảo đảm không bị thay đổi trong quá trình truyền.
- Khi chứng từ giấy đã được chuyển sang điện tử để giao dịch, bản điện tử là bản có giá trị thực hiện nghiệp vụ. Bản giấy chỉ dùng để ghi sổ và kiểm tra.

### 1.4 Ký chứng từ (Điều 19)
1. Ký đủ theo chức danh, bằng mực không phai, không dùng mực đỏ, không dùng dấu chữ ký khắc sẵn. **Chữ ký của một người phải thống nhất.**
2. Người ký phải là người có thẩm quyền hoặc **người được ủy quyền**. **Cấm ký khi chưa ghi đủ nội dung** thuộc trách nhiệm của người ký.
3. **Chứng từ chi tiền phải có chữ ký của người có thẩm quyền duyệt chi và của kế toán trưởng (hoặc người được ủy quyền) TRƯỚC khi thực hiện chi**, ký theo từng liên.
4. Chứng từ điện tử phải có **chữ ký điện tử**, có giá trị như chữ ký trên chứng từ giấy.

### 1.5 Hành vi bị cấm (Điều 13)
- Giả mạo, khai man chứng từ; thỏa thuận hoặc ép người khác giả mạo, khai man, **tẩy xóa** chứng từ.
- Cố ý cung cấp thông tin sai.
- Để tài sản hoặc nợ phải trả ngoài sổ.
- Hủy hoặc làm hư hỏng tài liệu kế toán trước hạn lưu trữ (Điều 13; số khoản cụ thể [CHƯA XÁC NHẬN]).

### 1.6 Sửa sai sổ kế toán (Điều 27)
- **Không được tẩy xóa làm mất dấu vết.**
- Sửa theo một trong ba cách: cải chính, ghi số âm (đảo bút toán), hoặc lập chứng từ điều chỉnh.
- Sai sót phát hiện **sau khi đã nộp BCTC năm** thì sửa vào sổ của năm phát hiện, kèm thuyết minh.
- Hệ quả cho app: bản ghi đã ký hoặc đã chi là **append-only**. Muốn sửa thì phải hủy kèm lý do và lập bản mới, hoặc lập bút toán đảo. Không có lệnh UPDATE hay DELETE trên bản ghi đã chốt.

### 1.7 Lưu trữ (Luật Điều 41; NĐ 174/2016 Điều 9–15)
- Luật Điều 41 khoản 3: tài liệu phải đưa vào lưu trữ trong **12 tháng** kể từ khi kết thúc kỳ kế toán năm.
- NĐ 174 **Điều 12 (tối thiểu 5 năm)**: chứng từ không dùng trực tiếp để ghi sổ và lập BCTC; tài liệu dùng cho quản lý, điều hành.
- NĐ 174 **Điều 13 (tối thiểu 10 năm)**: chứng từ dùng trực tiếp để ghi sổ và lập BCTC, các bảng kê; sổ kế toán; BCTC năm.
- NĐ 174 **Điều 14 (vĩnh viễn)**: tài liệu có tính sử liệu. Khoản 3 định nghĩa "vĩnh viễn" là trên 10 năm, cho đến khi tài liệu tự hủy hoại. Danh mục do người đại diện theo pháp luật quyết định.
- NĐ 174 Điều 15: thời hạn tính **từ ngày kết thúc kỳ kế toán năm**.
- NĐ 174 Điều 9–10: được chọn lưu bằng giấy hoặc điện tử. Lưu điện tử phải an toàn, bảo mật và **tra cứu được trong suốt thời hạn lưu trữ**.
- **Xếp loại cho OmniFlow:**
  - Phiếu chi, ủy nhiệm chi, giấy báo nợ, hóa đơn đầu vào, Giấy thanh toán tạm ứng, Giấy đề nghị thanh toán kèm phiếu chi, sổ quỹ, sổ chi tiết: **≥10 năm** (chứng từ dùng trực tiếp ghi sổ).
  - Log quy trình duyệt nội bộ, bản nháp, bình luận: **≥5 năm**. Nếu log là bằng chứng ký duyệt của chứng từ chi thì nên giữ **10 năm** cùng chứng từ.
- Khuyến nghị: config `retention.accountingVoucherYears = 10`, `retention.internalMgmtYears = 5`. Chặn xóa cứng trước hạn. Hủy tài liệu phải theo thủ tục của NĐ 174 Điều 16–17: có hội đồng hủy và biên bản.

---

## 2. Mẫu chứng từ: TT 99/2025 (DN lớn) và TT 133/2016 (DNNVV)

- **TT 99/2025/TT-BTC** thay TT 200/2014 từ 01/01/2026 [THỨ CẤP: KPMG 11/2025, MISA].
- **Điều 9 TT 99:** DN **được tự thiết kế hoặc sửa đổi biểu mẫu chứng từ**, với điều kiện:
  - tuân thủ Luật Kế toán, tức là đủ nội dung của Điều 16 và chữ ký của Điều 19;
  - phản ánh đầy đủ, trung thực, dễ kiểm tra;
  - ban hành **Quy chế hạch toán kế toán** (hoặc văn bản tương đương) cho các nội dung tự sửa.
- Nếu DN không tự thiết kế thì dùng Phụ lục I. Các yêu cầu chi tiết cũ như màu mực hay số liên đã bị bỏ.
- TT 99 cũng **nhấn mạnh việc xây dựng quy chế quản trị nội bộ và kiểm soát nội bộ**.
- **Kết luận: mẫu trong Phụ lục I là mẫu hướng dẫn, không bắt buộc.** Phần **nội dung tối thiểu** thì bắt buộc vì đến từ Luật Kế toán Điều 16 và 19.
- Mẫu tiền tệ trong Phụ lục I TT 99:

| Mẫu số | Tên chứng từ |
|---|---|
| 01-TT | Phiếu thu |
| 02-TT | Phiếu chi |
| 03-TT | Giấy đề nghị tạm ứng |
| 04-TT | Giấy thanh toán tiền tạm ứng |
| 05-TT | Giấy đề nghị thanh toán |
| 06-TT | Biên lai thu tiền |
| 07-TT | Bảng kê vàng tiền tệ |
| 08a-TT | Bảng kiểm kê quỹ (VND) |
| 08b-TT | Bảng kiểm kê quỹ (ngoại tệ, vàng tiền tệ) |
| 09-TT | Bảng kê chi tiền |

- Số hiệu mẫu **giữ như TT 200**.
- **TT 133/2016** vẫn hiệu lực cho DNNVV và có cùng bộ mẫu 01–05-TT. Từ 2017, TT 133 cũng đã cho DN tự thiết kế chứng từ, trừ hóa đơn.

### Trường và chữ ký (thực hành từ mẫu 02-TT; chưa đọc được ảnh mẫu TT 99 gốc nên [THỨ CẤP])

| Chứng từ | Trường | Chức danh ký |
|---|---|---|
| **Phiếu chi 02-TT** | Đơn vị, địa chỉ; quyển số, số phiếu (liên tục trong kỳ); ngày lập; Nợ/Có TK; người nhận tiền (họ tên, địa chỉ hoặc bộ phận); lý do chi (cụ thể); số tiền bằng số và **bằng chữ**; kèm theo … chứng từ gốc; ngoại tệ thì thêm tỷ giá và số quy đổi | **Giám đốc (hoặc người được ủy quyền)**, **Kế toán trưởng**, **Người lập phiếu**, **Thủ quỹ**, **Người nhận tiền**. Thủ quỹ chỉ chi khi đã đủ chữ ký duyệt; người nhận ký và ghi đã nhận đủ số tiền |
| **Giấy đề nghị tạm ứng 03-TT** | Kính gửi; họ tên, bộ phận; số tiền tạm ứng bằng số và bằng chữ; lý do; thời hạn thanh toán | Thủ trưởng đơn vị, Kế toán trưởng, Phụ trách bộ phận, Người đề nghị tạm ứng |
| **Giấy thanh toán tiền tạm ứng 04-TT** | Phần I: số tạm ứng (kỳ trước chưa chi hết, kỳ này). Phần II: số đã chi (theo từng chứng từ). Phần III: chênh lệch (chi không hết thì nộp lại; chi quá thì đơn vị trả thêm) | Thủ trưởng, Kế toán trưởng, Kế toán thanh toán, Người đề nghị thanh toán |
| **Giấy đề nghị thanh toán 05-TT** | Họ tên, bộ phận; nội dung thanh toán; số tiền bằng số và bằng chữ; kèm theo … chứng từ gốc | Người đề nghị, Kế toán trưởng, Người duyệt |

Chữ ký của 03/04/05-TT lấy theo mẫu TT 200 và TT 133. Với TT 99 cần đối chiếu Phụ lục I [CHƯA XÁC NHẬN chi tiết ô ký].

**Ủy nhiệm chi:** dùng mẫu của ngân hàng (lĩnh vực của NHNN, không thuộc TT 99). Chứng từ ghi sổ là **giấy báo Nợ hoặc sao kê ngân hàng**. App nên lưu số tham chiếu giao dịch ngân hàng làm bằng chứng "thanh toán không dùng tiền mặt" (xem mục 4).

---

## 3. Hóa đơn điện tử (từ 01/7/2026: NĐ 254/2026 + TT 91/2026)

[THỨ CẤP: EY 07/2026, KPMG 15/7/2026, LuatVietnam, einvoice.vn]

### 3.1 Nội dung bắt buộc (NĐ 254 Điều 10 và Phụ lục)
- Tên hóa đơn, **ký hiệu mẫu số**, **ký hiệu hóa đơn**, **số hóa đơn**.
- Tên, địa chỉ, **MST người bán**.
- Tên, địa chỉ, **MST / mã ĐVQHNS / số định danh cá nhân của người mua**, tùy trường hợp.
  - Người mua không cung cấp thông tin thì ghi "**Bán cho người tiêu dùng**". Hóa đơn như vậy **không dùng được để hạch toán chi phí** của tổ chức mua.
- Tên hàng, đơn vị tính, số lượng, đơn giá, thành tiền chưa thuế, **thuế suất**, tiền thuế theo từng thuế suất, tổng tiền thuế, tổng thanh toán.
- **Chữ ký số của người bán.** Chữ ký người mua **không bắt buộc**, trừ khi hai bên thỏa thuận.
- Thời điểm lập hóa đơn (Điều 9); thời điểm ký số.
- **Mã của cơ quan thuế** nếu là hóa đơn có mã.
- Phí, lệ phí, chiết khấu, khuyến mại (nếu có); quy tắc về ngôn ngữ, chữ số và đồng tiền.
- Số hóa đơn: theo quy định cũ là tối đa 8 chữ số, đánh từ 1 và quay về đầu mỗi năm. Việc NĐ 254 giữ nguyên quy tắc này: [CHƯA XÁC NHẬN].

### 3.2 Ký hiệu (TT 91/2026 Điều 4 và Phụ lục I)

**Ký hiệu mẫu số** là 1 chữ số từ 1 đến 9:

| Số | Loại |
|---|---|
| 1 | Hóa đơn GTGT |
| 2 | Hóa đơn bán hàng |
| 3 | Hóa đơn bán tài sản công |
| 4 | Hóa đơn bán hàng dự trữ quốc gia |
| 5 | Tem, vé, thẻ, phiếu thu hoặc chứng từ khác có nội dung hóa đơn |
| 6 | Phiếu xuất kho kiêm vận chuyển nội bộ / hàng gửi đại lý |
| 7 | Hóa đơn thương mại điện tử |
| 8 | Hóa đơn GTGT tích hợp biên lai |
| 9 | Hóa đơn bán hàng tích hợp biên lai |

**Ký hiệu hóa đơn** gồm 6 ký tự:

| Vị trí | Ý nghĩa |
|---|---|
| 1 | `C` = có mã CQT; `K` = không mã |
| 2–3 | 2 số cuối của năm lập |
| 4 | Loại: `T` (DN, tổ chức, HKD đăng ký), `D` (tài sản công, dự trữ quốc gia, đặc thù), `L` (CQT cấp theo từng lần), `M` (máy tính tiền), `N` (phiếu xuất kho nội bộ), `B` (hàng gửi đại lý), `G` (tem, vé là HĐ GTGT), `H` (tem, vé là HĐ bán hàng), `X` (HĐ thương mại điện tử), `F` (HĐ GTGT kiêm tờ khai hoàn thuế) |
| 5–6 | 2 chữ cái do người bán tự đặt; `YY` nếu không có nhu cầu quản lý |

- Ví dụ: `1C26TAA`.
- Regex gợi ý cho chuỗi gộp 7 ký tự: `^[1-9][CK]\d{2}[TDLMNBGHXF][A-Z]{2}$`. Kiểm tra thêm rằng hai số năm khớp năm của ngày hóa đơn. Ký tự 5–6 có thể bị giới hạn bảng chữ cái [CHƯA XÁC NHẬN], nên chỉ cảnh báo (warn), không chặn (block).

### 3.3 Hóa đơn không hợp lệ: các trường hợp app phải cảnh báo hoặc chặn
- Hóa đơn của người bán có MST ở trạng thái ngừng hoạt động, bỏ địa chỉ hoặc bị cưỡng chế dừng sử dụng hóa đơn.
- Hóa đơn chưa được cấp mã CQT dù là loại `C`.
- Hóa đơn đã bị thay thế hoặc điều chỉnh mà vẫn dùng bản gốc.
- Hóa đơn lập sai thời điểm.
- Hóa đơn của người bán không đăng ký sử dụng hóa đơn điện tử.
- **Thay đổi đáng chú ý:** NĐ 254 **bỏ** "hóa đơn không ghi đủ nội dung bắt buộc" khỏi định nghĩa "sử dụng không hợp pháp hóa đơn" [THỨ CẤP: KPMG]. Thiếu nội dung vẫn là sai, nhưng được xử lý bằng điều chỉnh hoặc thay thế thay vì bị coi là hóa đơn bất hợp pháp.
- Định nghĩa đầy đủ "hóa đơn không hợp pháp" theo NĐ 254: [CHƯA XÁC NHẬN nguyên văn].
- Xử lý hóa đơn sai: TT 91 vẫn giữ cơ chế **hóa đơn điều chỉnh và thay thế** cùng Mẫu 04/SS-HĐĐT. App phải liên kết hóa đơn gốc với hóa đơn điều chỉnh hoặc thay thế, và tránh hạch toán trùng.

### 3.4 Tra cứu, xác minh
- Cổng chính thức: **https://hoadondientu.gdt.gov.vn**, tra theo MST người bán, ký hiệu mẫu, ký hiệu và số hóa đơn. Cổng này có captcha và không có API công khai cho bên thứ ba.
- Vì vậy app nên **lưu file XML gốc**, kiểm tra chữ ký số trong XML (chứng thư của người bán, mã CQT) và ghi nhận "đã tra cứu thủ công ngày X bởi Y".
- Tra cứu trạng thái MST: tracuunnt.gdt.gov.vn hoặc cổng thuế điện tử. App ghi lại kết quả tra cứu, không tự gọi API trái phép.

### 3.5 Mã số thuế
- Cấu trúc (TT 86/2024 Điều 5 [GỐC qua caselaw]; TT 90/2026 thay thế, nghe nói giữ cấu trúc [CHƯA XÁC NHẬN]): `N1N2 N3…N9 N10 - N11N12N13`.
  - N1N2 = số phân khoảng.
  - N3–N9 = số thứ tự từ 0000001 đến 9999999.
  - **N10 = chữ số kiểm tra.**
  - N11–N13 = 001–999, dành cho **đơn vị phụ thuộc**, cách 10 số đầu bằng dấu gạch ngang.
- **10 số:** DN, tổ chức có tư cách pháp nhân hoặc tự chịu nghĩa vụ thuế. **Mã số doanh nghiệp đồng thời là MST.**
- **13 số (10-3):** chi nhánh, đơn vị phụ thuộc và một số đối tượng đặc thù.
- **Cá nhân:** từ 01/7/2025, **số định danh cá nhân 12 số (số CCCD)** dùng thay MST cho cá nhân, người phụ thuộc và đại diện hộ kinh doanh. Luật QLT 108/2025 tiếp tục quy định này từ 01/7/2026.
  - App phải chấp nhận ô "MST người nhận" dạng 12 số. Số này **không có checksum MST**.
- **Thuật toán chữ số kiểm tra:** không có văn bản pháp luật hiện hành nào công bố công thức. TT 68/2003/TT-BTC chỉ ghi "N10 là chữ số kiểm tra". Thuật toán dùng rộng rãi (python-stdnum `stdnum.vn.mst`):
  - trọng số `31,29,23,19,17,13,7,5,3` nhân lần lượt với N1..N9;
  - `N10 = 10 − (tổng mod 11)`; nếu kết quả là 10 hoặc 11 thì MST không hợp lệ.
  - Ngoài ra: `N3..N9 ≠ 0000000`; ba số cuối của mã 13 số `≠ 000`.
  - **[CHƯA XÁC NHẬN là thuật toán chính thức]**, nên dùng ở mức **warn**, không block. Nguồn xác thực thật là cổng tra cứu của CQT.

---

## 4. Ngưỡng thanh toán không dùng tiền mặt (12/2026)

| Nội dung | Ngưỡng | Căn cứ | Độ tin cậy |
|---|---|---|---|
| Điều kiện khấu trừ thuế GTGT đầu vào | Luật chỉ quy định "có chứng từ thanh toán không dùng tiền mặt, trừ trường hợp đặc thù do Chính phủ quy định". **Ngưỡng 5.000.000 đ (đã gồm VAT)**, kể cả hàng nhập khẩu, do **NĐ 181/2025 Điều 26** đặt | Luật 48/2024 **Điều 14 khoản 2 điểm b** [GỐC, VBHN 2026]; NĐ 181/2025 Điều 26 [THỨ CẤP] | Ngưỡng 5 triệu [THỨ CẤP, nhiều nguồn thống nhất] |
| VAT đầu vào không khấu trừ được vì thiếu chứng từ không tiền mặt | **Không được tính vào chi phí** (ngoại lệ so với quy tắc chung "VAT không khấu trừ được thì tính vào chi phí") | Luật 48/2024 Điều 14 khoản 1 điểm e [GỐC] | — |
| Chi phí được trừ khi tính thuế TNDN | Mỗi lần mua **từ 5.000.000 đ trở lên** phải có chứng từ thanh toán không dùng tiền mặt; áp dụng cả cho **chi lương, thưởng từ 5 triệu** | **NĐ 320/2025 Điều 9 khoản 1 điểm c**; Điều 10 khoản 8 (lương) | [THỨ CẤP] |
| Hiệu lực ngưỡng TNDN | Từ 15/12/2025, không hồi tố cho cả năm 2025 (trước đó là 20 triệu) | NĐ 320/2025 | [THỨ CẤP: RSM] |
| Chia nhỏ hóa đơn | **Mua nhiều lần trong cùng một ngày của cùng một người bán**, tổng ≥ 5 triệu thì vẫn phải có chứng từ không tiền mặt | NĐ 181/2025 (VAT) và NĐ 320/2025 (TNDN) | [THỨ CẤP] |
| Trả chậm, trả góp | Được khấu trừ hoặc tạm tính chi phí trước. Nếu đến hạn mà **trả bằng tiền mặt** thì phải điều chỉnh giảm VAT đã khấu trừ hoặc giảm chi phí vào kỳ phát sinh việc trả tiền mặt | NĐ 181/2025; NĐ 320/2025 | [THỨ CẤP] |
| Nhân viên mua hộ | Được chấp nhận nếu NLĐ thanh toán không dùng tiền mặt, có quy chế hoặc quyết định của DN cho phép, và DN hoàn trả cho NLĐ (nên bằng chuyển khoản) | NĐ 181/2025; NĐ 320/2025 Điều 9 | [THỨ CẤP] |
| Bù trừ công nợ, thanh toán qua bên thứ ba | Chấp nhận nếu có biên bản đối chiếu hoặc bù trừ, hoặc có ủy quyền thanh toán bằng văn bản trong hợp đồng | Luật 48/2024 Điều 14.2.b; NĐ 181/2025 | [THỨ CẤP] |
| **Cấm chi tiền mặt?** | **Không có lệnh cấm chung** DN trả tiền mặt cho hóa đơn ≥ 5 triệu; hậu quả chỉ là **mất quyền khấu trừ VAT và chi phí không được trừ**. **Riêng góp vốn, mua bán hoặc chuyển nhượng phần vốn góp, vay và trả nợ vay giữa các DN thì không được dùng tiền mặt** | TT 09/2015/TT-BTC (theo Điều 6 NĐ 222/2013) | [THỨ CẤP]; tình trạng năm 2026 [CHƯA XÁC NHẬN] |
| Chứng từ thanh toán không dùng tiền mặt gồm | Ủy nhiệm chi, chuyển khoản, thẻ, ví điện tử, séc… | NĐ 52/2024/NĐ-CP | [THỨ CẤP] |
| Thuế suất GTGT | 0% / 5% / 10%; **giảm còn 8% cho nhóm 10% (trừ ngoại lệ) đến hết 31/12/2026**. Tính đến đầu 12/2026 **chưa có văn bản gia hạn sang 2027** | Luật 48/2024 Điều 9; NQ 204/2025/QH15 [GỐC, chú thích VBHN] | Việc gia hạn [CHƯA XÁC NHẬN, cần kiểm tra lại sau 31/12/2026] |
| Khấu trừ TNCN 10% với thu nhập vãng lai | Cá nhân không ký HĐLĐ hoặc HĐLĐ dưới 3 tháng: khấu trừ khi **mỗi lần chi trả từ 5.000.000 đ** (trước là 2 triệu) | NĐ 253/2026 Điều 50 khoản 2 (hiệu lực 01/7/2026) | [THỨ CẤP: EY, VCCI] |

**Hệ quả cho app**
1. Đề nghị thanh toán có hóa đơn với tổng **≥ 5.000.000 đ (đã gồm VAT)** mà chọn phương thức "tiền mặt" thì **cảnh báo cứng**: "Không được khấu trừ VAT và không được tính vào chi phí được trừ". Bắt người duyệt nhập lý do. Gắn cờ `nonDeductible`.
2. Kiểm tra chia nhỏ: gộp các dòng có **cùng MST người bán và cùng ngày hóa đơn**, kể cả khi chúng nằm ở nhiều đề nghị khác nhau.
3. Khi đánh dấu đã chi bằng chuyển khoản, bắt buộc có **số tham chiếu ngân hàng hoặc ủy nhiệm chi** và tài khoản của bên bán.
4. Đề nghị tạm ứng mà người nhận là doanh nghiệp khác dưới dạng góp vốn hoặc cho vay thì **block tiền mặt**.
5. Thuế suất là config có ngày hiệu lực: `{rate: 8, from: 2025-07-01, to: 2026-12-31}`. **Không hard-code 8%**, vì từ 01/01/2027 có thể quay về 10%.

---

## 5. Công tác phí, tạm ứng, hoàn ứng trong doanh nghiệp

- **TT 40/2017/TT-BTC** chỉ áp dụng cho cơ quan nhà nước, đơn vị sự nghiệp và đơn vị dùng NSNN. DN có thể tham chiếu mức chi nhưng **không bị ràng buộc**.
- DN **tự quy định** trong **quy chế tài chính / quy chế chi tiêu nội bộ / quy chế công tác phí**. TT 99 còn yêu cầu quy chế quản trị và kiểm soát nội bộ.

### Quy chế nên có (thực hành; dùng làm căn cứ cho chi phí được trừ theo NĐ 320 và miễn TNCN theo NĐ 253)
1. Đối tượng được cử đi công tác, thẩm quyền cử, giấy cử đi công tác hoặc quyết định.
2. Mức khoán hoặc thực chi:
   - phụ cấp lưu trú theo ngày và theo vùng;
   - phòng nghỉ (khoán hay theo hóa đơn, mức trần theo chức danh);
   - phương tiện (hạng vé, taxi, xe công ty).
3. Chứng từ bắt buộc: hóa đơn cho phần thực chi, thẻ lên máy bay, giấy đi đường có xác nhận nơi đến. Phần **khoán** thì không cần hóa đơn nhưng phải đúng mức trong quy chế.
4. Hạn mức tạm ứng theo chức danh; điều kiện tạm ứng; **hạn hoàn ứng**.
5. Thẩm quyền duyệt theo ngưỡng tiền (ma trận phê duyệt).
6. Phương thức chi: chuyển khoản bắt buộc từ 5 triệu (xem mục 4).

### Hạn hoàn ứng
- **Không có luật nào ấn định số ngày cho DN.**
- Nguyên tắc kế toán TK 141 (TT 200 Điều 22; TT 99 kế thừa [CHƯA XÁC NHẬN nguyên văn]):
  - người nhận tạm ứng phải là người lao động của DN;
  - tạm ứng phải dùng đúng mục đích;
  - khi hoàn thành công việc thì lập **Giấy thanh toán tạm ứng** kèm chứng từ gốc;
  - phần chi không hết phải **nộp lại quỹ hoặc trừ vào lương**;
  - **phải thanh toán dứt điểm tạm ứng kỳ trước mới được tạm ứng kỳ sau**.
- Thông lệ là quyết toán trong **5–15 ngày làm việc** sau khi về, cấu hình được.
- **App nên:**
  - chặn tạm ứng mới khi còn khoản quá hạn (config `advance.blockIfOutstanding = true`);
  - cảnh báo khi quá `advance.settlementDays`;
  - cho phép trừ lương phần chưa hoàn, có ghi nhận đồng ý của NLĐ (BLLĐ 2019 Điều 102 về khấu trừ lương [CHƯA XÁC NHẬN chi tiết]).

### TNCN (tóm tắt)
- NĐ 253/2026 **Điều 8 khoản 2 điểm đ**: khoản **khoán chi văn phòng phẩm, công tác phí, điện thoại, trang phục** không tính vào thu nhập chịu thuế nếu **không vượt mức theo quy chế hoặc quy định**. Phần vượt mức khoán, hoặc khoản trả không gắn với công việc, là thu nhập chịu thuế TNCN [THỨ CẤP].
- Tiền ăn giữa ca: tối đa **1,2 triệu đ/người/tháng** từ 01/7/2026 (NĐ 253 Điều 8 và Điều 69).
- Các khoản thực chi có hóa đơn đứng tên công ty là chi phí của DN, không phải thu nhập của NLĐ.
- App cần tách "khoán" và "thực chi theo hóa đơn". Phần vượt định mức thì gắn cờ `pitTaxable` để chuyển sang bảng lương.

---

## 6. Thẩm quyền duyệt chi và ủy quyền

- **Luật DN 2020** (sửa 2025):
  - Người đại diện theo pháp luật (Điều 12) có thể ủy quyền bằng văn bản.
  - **Giám đốc/Tổng giám đốc** điều hành công việc kinh doanh hằng ngày (Điều 63 TNHH hai thành viên; Điều 82 TNHH một thành viên; Điều 162 CTCP).
  - Hợp đồng, giao dịch vượt thẩm quyền (ví dụ từ 35% hoặc 50% tổng tài sản, hoặc giao dịch với người có liên quan) thuộc thẩm quyền của HĐTV, HĐQT hoặc ĐHĐCĐ theo điều lệ.
  - Số điều đúng theo Luật 2020; Luật 76/2025 có sửa một số điều, cần đối chiếu [CHƯA XÁC NHẬN].
- **BLDS 2015 Điều 135, 138–143:**
  - đại diện theo ủy quyền; thời hạn đại diện là thời hạn ghi trong văn bản ủy quyền;
  - người đại diện chỉ xác lập giao dịch **trong phạm vi được ủy quyền**;
  - giao dịch vượt phạm vi không ràng buộc người được đại diện, trừ khi được chấp thuận sau.
- **Luật Kế toán Điều 19 khoản 2–3:** chữ ký duyệt chi và chữ ký của kế toán trưởng có thể do "**người được ủy quyền**" ký. Thực tế cần **giấy ủy quyền hoặc quyết định ủy quyền bằng văn bản**, ghi:
  - người ủy quyền và người được ủy quyền;
  - phạm vi (loại chứng từ, **hạn mức tiền**);
  - thời hạn từ ngày đến ngày;
  - không được ủy quyền lại, trừ khi văn bản cho phép.
- Khi người được ủy quyền ký phiếu chi, chức danh ghi "**KT. Giám đốc** / Phó Giám đốc" (ký thay) hoặc "TUQ.". Đây là **thực hành văn thư, không phải quy định của Luật Kế toán**. Ký hiệu KT, TL, TUQ chính thức thuộc NĐ 30/2020 về công tác văn thư, vốn áp dụng cho cơ quan nhà nước; DN chỉ tham chiếu.
- **App:**
  - Delegation phải là **bản ghi riêng**: người ủy quyền, người được ủy quyền, phạm vi loại chứng từ, `maxAmount`, `validFrom`/`validTo`, file văn bản ủy quyền đã ký, trạng thái thu hồi.
  - Chữ ký ủy quyền lưu "ký bởi B **thay mặt** A theo UQ số …".
  - Chặn nếu số tiền vượt hạn mức hoặc ủy quyền đã hết hạn.
  - **Tách nhiệm vụ (SoD):** người lập ≠ người duyệt ≠ thủ quỹ; người đề nghị không tự duyệt khoản của mình. Đây là kiểm soát nội bộ theo tinh thần TT 99, không phải điều luật cụ thể.

---

## 7. Giao dịch điện tử, chữ ký điện tử (Luật GDĐT 2023, VBHN 154/2026 [GỐC])

- **Điều 8:** thông điệp dữ liệu không bị phủ nhận giá trị pháp lý chỉ vì ở dạng điện tử.
- **Điều 9:** đáp ứng yêu cầu "văn bản" nếu truy cập và dùng được để tham chiếu.
- **Điều 10:** có giá trị **như bản gốc** khi (1) thông tin được **bảo đảm toàn vẹn** từ lúc khởi tạo hoàn chỉnh (chỉ cho phép thay đổi về hình thức hiển thị) và (2) truy cập được ở dạng hoàn chỉnh.
- **Điều 11:** giá trị chứng cứ phụ thuộc độ tin cậy của cách khởi tạo, lưu trữ, bảo đảm toàn vẹn và **xác định người khởi tạo**.
- **Điều 12:** chuyển đổi giấy sang điện tử phải có ký hiệu riêng xác nhận đã chuyển đổi, kèm thông tin người chuyển đổi. Chuyển điện tử sang giấy (bản in) phải có thông tin để tra cứu bản gốc **và ký hiệu riêng xác nhận đã chuyển đổi**.
  - Hệ quả cho app: **bản in phiếu chi phải có chân trang** dạng "Bản chuyển đổi từ chứng từ điện tử số …, hệ thống OmniFlow, mã tra cứu/QR …, người in …, thời điểm in …".
- **Điều 13:** lưu trữ thông điệp dữ liệu hợp lệ khi:
  - (a) truy cập được;
  - (b) **lưu đúng khuôn dạng khi khởi tạo, gửi, nhận** hoặc khuôn dạng thể hiện chính xác;
  - (c) **xác định được nguồn gốc, người gửi, người nhận, thời gian**.
  - Thời hạn theo pháp luật chuyên ngành (kế toán: 10 năm).
- **Điều 22:** ba loại chữ ký điện tử: chữ ký điện tử chuyên dùng, chữ ký số công cộng, chữ ký số chuyên dùng công vụ. Chữ ký số phải:
  - (a) xác nhận chủ thể;
  - (b) gắn duy nhất với nội dung;
  - (c) chỉ chủ thể kiểm soát;
  - (d) **mọi thay đổi sau khi ký đều phát hiện được**;
  - (đ) có chứng thư số.
- **Điều 23:** mọi chữ ký điện tử đều không bị phủ nhận giá trị. Nhưng **chỉ chữ ký số, hoặc chữ ký điện tử chuyên dùng bảo đảm an toàn, mới có giá trị tương đương chữ ký tay**. Khi văn bản cần xác nhận của tổ chức thì dùng chữ ký số của tổ chức.
- **Hệ quả rất quan trọng cho OmniFlow:**
  - Nút "Duyệt" trong app là **chữ ký điện tử** theo nghĩa rộng. Muốn đạt mức "tương đương chữ ký tay" cho **chứng từ chi tiền** (Luật Kế toán Điều 19 khoản 3–4), cần một trong hai cách:
    - (i) tích hợp **chữ ký số công cộng** (USB token, HSM, ký số từ xa của CA được cấp phép), hoặc
    - (ii) xây dựng chữ ký điện tử chuyên dùng **đáp ứng Điều 22 khoản 2** và được **chứng nhận bảo đảm an toàn** theo NĐ 23/2025 [CHƯA XÁC NHẬN thủ tục chứng nhận].
  - Tối thiểu về kỹ thuật:
    - băm (SHA-256) **toàn bộ nội dung chứng từ đã chuẩn hóa** tại thời điểm ký;
    - lưu kèm user ID, thời điểm (nên có **dấu thời gian** của dịch vụ cấp dấu thời gian, Điều 31) và phương thức xác thực (mật khẩu + OTP/2FA);
    - mọi sửa đổi sau khi ký đều làm chữ ký mất hiệu lực và bắt buộc ký lại.

---

## 8. Dữ liệu cá nhân (Luật 91/2025 + NĐ 356/2025, hiệu lực 01/01/2026; NĐ 13/2023 đã hết hiệu lực)

[THỨ CẤP: EY 03/2026, LuatVietnam]

- **Dữ liệu nhạy cảm theo NĐ 356** bao gồm **thông tin tài khoản ngân hàng, thẻ ngân hàng, lịch sử giao dịch tài chính** và **hình ảnh CCCD/CMND**.
  - Số tài khoản ngân hàng của người nhận tiền và ảnh CCCD đính kèm chứng từ đều là **dữ liệu nhạy cảm**.
  - Số CCCD dạng chữ (số định danh) thuộc nhóm cơ bản hay nhạy cảm: [CHƯA XÁC NHẬN].
  - MST cá nhân đã bị loại khỏi danh mục dữ liệu cơ bản.
- **Sự đồng ý** phải rõ ràng, **kiểm chứng được** (lưu thời điểm và nội dung đồng ý), và **không được mặc định là đồng ý**.
- Luật 91/2025 **Điều 19 khoản 1** cho phép xử lý **không cần đồng ý** khi "thực hiện thỏa thuận của chủ thể với cơ quan, tổ chức, cá nhân liên quan theo quy định của luật" và trong "trường hợp khác theo quy định của pháp luật". Việc trả lương hay thanh toán theo hợp đồng và việc lưu chứng từ theo Luật Kế toán **có thể** thuộc các trường hợp này. Tuy vậy đây là diễn giải [CHƯA XÁC NHẬN]. **Thực hành an toàn: vẫn lấy đồng ý hoặc thông báo xử lý** khi thu thập tài khoản ngân hàng hay CCCD của nhân viên hoặc nhà cung cấp cá nhân.
- **Thông báo vi phạm:**
  - thông báo cho A05 (Bộ Công an);
  - với dữ liệu vị trí hoặc sinh trắc học, thông báo cho chủ thể **trong 72 giờ**;
  - **hồ sơ vi phạm lưu ≥ 5 năm** sau khi khắc phục.
- Tổ chức có xử lý dữ liệu nhạy cảm phải **lập hồ sơ đánh giá tác động (DPIA)** và chỉ định DPO hoặc bộ phận BVDLCN.
- **Miễn trừ 5 năm** (NĐ 356 Điều 41) cho DN nhỏ và startup, với điều kiện **không xử lý dữ liệu nhạy cảm** hoặc tích lũy dưới 100.000 chủ thể. App có lưu tài khoản ngân hàng nên **dễ không được miễn trừ**.
- Xử phạt: NĐ 330/2026 (ký 19/8/2026).
- **Yêu cầu tối thiểu cho app:**
  1. Mã hóa khi lưu trữ (at-rest) các trường số tài khoản và ảnh CCCD; **che số khi hiển thị** (`****1234`). Chỉ kế toán thanh toán, thủ quỹ và kế toán trưởng được xem đầy đủ, và **có log mỗi lần xem**.
  2. Ghi nhận đồng ý hoặc thông báo có phiên bản và thời điểm; không có checkbox tick sẵn.
  3. Thu thập tối thiểu: không bắt chụp CCCD nếu chỉ cần số tài khoản và họ tên.
  4. Thời hạn: dữ liệu nằm trên chứng từ kế toán giữ theo hạn **10 năm** (nghĩa vụ luật). Dữ liệu ngoài chứng từ thì xóa khi hết mục đích.
  5. Không xuất dữ liệu ra ngoài lãnh thổ khi chưa đánh giá CTIA. Lưu ý vị trí server, ví dụ Supabase hay Vercel đặt ở region nước ngoài là **chuyển dữ liệu xuyên biên giới**.
  6. Có quy trình phản hồi quyền của chủ thể (xem, sửa) và quy trình sự cố.

---

## 9. BẢNG YÊU CẦU TUÂN THỦ CHO PHẦN MỀM

Ký hiệu cột "Cách app thực thi": **BLOCK** = chặn; **WARN** = cảnh báo, cho đi tiếp kèm lý do; **REC** = bắt buộc ghi nhận; **CFG** = giá trị cấu hình.

| # | Yêu cầu | Căn cứ | Cách app thực thi |
|---|---|---|---|
| 1 | Chứng từ có đủ: tên + số hiệu, ngày, bên lập, nội dung nghiệp vụ, số lượng/đơn giá/số tiền, họ tên + chữ ký người lập và người duyệt | Luật KT Điều 16.1 | BLOCK khi phát hành (submit/issue) nếu thiếu trường |
| 2 | Chứng từ thu/chi ghi số tiền bằng số **và bằng chữ** | Luật KT Điều 16.1.e | REC: tự sinh số tiền bằng chữ từ số nguyên VND; in trên phiếu |
| 3 | Mỗi nghiệp vụ chỉ lập chứng từ một lần | Luật KT Điều 18.1 | BLOCK trùng (MST người bán + ký hiệu + số hóa đơn) trên nhiều đề nghị; khóa idempotency khi chi |
| 4 | Không sửa hay tẩy xóa chứng từ đã ký; sai thì hủy và lập mới, hoặc điều chỉnh | Luật KT Điều 18.3, 27; Điều 13 | BLOCK UPDATE/DELETE sau khi ký; chỉ cho "Hủy (kèm lý do)", "Lập thay thế", "Bút toán đảo"; giữ nguyên bản cũ |
| 5 | Không ký khi chưa đủ nội dung | Luật KT Điều 19.2 | BLOCK nút Duyệt nếu form còn thiếu hoặc đang là nháp |
| 6 | Chứng từ chi tiền phải được người duyệt chi **và** KTT (hoặc người được UQ) ký **trước khi chi** | Luật KT Điều 19.3 | BLOCK chuyển sang "Đã chi" khi thiếu một trong hai chữ ký; thủ quỹ chỉ thấy phiếu đã đủ ký |
| 7 | Phiếu chi có đủ ô ký: Giám đốc/UQ, KTT, người lập, thủ quỹ, người nhận | Mẫu 02-TT (TT 99 PL I / TT 133) | REC: workflow 5 bước; thủ quỹ xác nhận đã chi; người nhận ký nhận (ký điện tử hoặc ký trên bản in rồi upload) |
| 8 | Chứng từ điện tử phải có chữ ký điện tử; muốn tương đương chữ ký tay thì dùng chữ ký số hoặc chữ ký chuyên dùng bảo đảm an toàn | Luật KT Điều 19.4; Luật GDĐT Điều 22, 23 | REC: băm SHA-256 nội dung + userId + thời điểm + phương thức 2FA; CFG `signature.mode = internal\|pki`; khuyến nghị ký số PKI cho phiếu chi và UNC |
| 9 | Toàn vẹn và truy vết của thông điệp dữ liệu | Luật GDĐT Điều 10, 11, 13 | REC: audit log append-only (ai, gì, khi nào, giá trị trước/sau); kiểm tra hash khi mở; lưu file gốc (XML hóa đơn, PDF đã ký) |
| 10 | Bản in từ chứng từ điện tử có dấu hiệu chuyển đổi và mã tra cứu | Luật GDĐT Điều 12.2 | REC: chân trang "Bản chuyển đổi từ chứng từ điện tử…", số chứng từ, QR, người in, giờ in |
| 11 | Lưu chứng từ ghi sổ, sổ kế toán, BCTC | Luật KT Điều 41.5; NĐ 174 Điều 13, 15 | CFG `retention.voucherYears = 10` (tính từ cuối năm tài chính); BLOCK xóa cứng trước hạn |
| 12 | Lưu tài liệu quản lý không dùng ghi sổ | NĐ 174 Điều 12 | CFG `retention.internalYears = 5` |
| 13 | Đưa vào lưu trữ trong 12 tháng sau kỳ kế toán; tra cứu được suốt thời hạn | Luật KT Điều 41.3; NĐ 174 Điều 10 | REC: job khóa sổ và lưu trữ năm; backup có kiểm tra khả năng khôi phục |
| 14 | Hủy tài liệu hết hạn có hội đồng và biên bản | NĐ 174 Điều 16–17 | REC: quy trình hủy có duyệt và biên bản; không tự động purge |
| 15 | Mẫu chứng từ tự thiết kế phải có quy chế hạch toán | TT 99 Điều 9 | REC: lưu số và ngày quy chế; in "Mẫu số 02-TT (theo QC số …)"; CFG `accountingRegime = TT99\|TT133` |
| 16 | Hóa đơn hợp lệ có ký hiệu mẫu `[1-9]`, ký hiệu `[CK]\d{2}[TDLMNBGHXF]..`, số HĐ, MST người bán, chữ ký số người bán, mã CQT nếu loại C | NĐ 254 Điều 10; TT 91 Điều 4, PL I | BLOCK định dạng sai; WARN khi năm trong ký hiệu ≠ năm của ngày hóa đơn; WARN khi loại C mà thiếu mã CQT |
| 17 | Hóa đơn ghi "Bán cho người tiêu dùng" hoặc không có MST người mua thì không hạch toán được chi phí của công ty | NĐ 254 PL; LuatVietnam | WARN và gắn cờ `nonDeductible` |
| 18 | Xác minh hóa đơn và trạng thái MST người bán | hoadondientu.gdt.gov.vn | REC: lưu XML gốc, kết quả tra cứu, người tra, thời điểm tra; WARN nếu chưa tra |
| 19 | MST 10 số hoặc 10-3 số; cá nhân dùng số định danh 12 số | TT 86/2024 Điều 5 → TT 90/2026; Luật QLT 2025 | BLOCK sai định dạng `^\d{10}(-\d{3})?$` hoặc `^\d{12}$`; WARN nếu checksum (trọng số 31…3 mod 11, không chính thức) sai |
| 20 | Hóa đơn điều chỉnh hoặc thay thế phải liên kết hóa đơn gốc | TT 91/2026 | REC: quan hệ `replaces`/`adjusts`; BLOCK hạch toán cả hóa đơn gốc lẫn hóa đơn thay thế |
| 21 | Mua vào **≥ 5.000.000 đ (gồm VAT)** phải có chứng từ thanh toán không dùng tiền mặt mới được khấu trừ VAT | Luật GTGT 48/2024 Điều 14.2.b; NĐ 181/2025 Điều 26 | CFG `cashless.vatThreshold = 5_000_000`; WARN mạnh khi chọn tiền mặt; gắn cờ `vatNonDeductible` |
| 22 | Mỗi lần chi **≥ 5.000.000 đ** (cả lương, thưởng) phải không dùng tiền mặt mới được trừ chi phí TNDN | NĐ 320/2025 Điều 9.1.c, Điều 10.8 | CFG `cashless.citThreshold = 5_000_000`; WARN; gắn cờ `citNonDeductible` |
| 23 | Chống chia nhỏ: cùng người bán, cùng ngày, tổng ≥ 5 triệu | NĐ 181/2025; NĐ 320/2025 | WARN: gộp theo (MST người bán, ngày hóa đơn) trên mọi đề nghị |
| 24 | Đã chi chuyển khoản phải có bằng chứng | NĐ 52/2024; Luật GTGT Điều 14.2.b | BLOCK "Đã chi (CK)" khi thiếu số UNC hoặc mã giao dịch ngân hàng và số tài khoản bên nhận |
| 25 | Trả chậm mà sau đó trả tiền mặt thì điều chỉnh giảm VAT đã khấu trừ và chi phí | NĐ 181/2025; NĐ 320/2025 | REC: sự kiện điều chỉnh; báo cáo cho kế toán thuế |
| 26 | Góp vốn, cho vay, trả nợ vay giữa các DN không dùng tiền mặt | TT 09/2015/TT-BTC | BLOCK phương thức tiền mặt cho loại chi này |
| 27 | Thuế suất VAT 0/5/10%; giảm còn 8% đến 31/12/2026 | Luật GTGT Điều 9; NQ 204/2025 | CFG bảng thuế suất có `validFrom`/`validTo`; không hard-code; xét lại sau 01/01/2027 |
| 28 | Tiền là số nguyên VND; ngoại tệ ghi nguyên tệ + tỷ giá + VND | Luật KT Điều 10 | REC: kiểu integer VND; lưu tỷ giá và nguồn tỷ giá |
| 29 | Khấu trừ 10% TNCN khi chi cho cá nhân vãng lai từ 5.000.000 đ/lần | NĐ 253/2026 Điều 50.2 | CFG `pit.casualThreshold = 5_000_000`, `pit.casualRate = 0.10`; WARN và tính sẵn số khấu trừ; đề nghị lập chứng từ khấu trừ TNCN điện tử |
| 30 | Khoán công tác phí, điện thoại… trong mức quy chế thì không chịu TNCN; phần vượt thì chịu | NĐ 253/2026 Điều 8.2.đ | CFG bảng định mức theo chức danh và vùng; gắn cờ `pitTaxable` cho phần vượt |
| 31 | Tạm ứng: kỳ trước phải hoàn xong mới được tạm ứng kỳ sau; chi không hết thì nộp lại hoặc trừ lương | Hướng dẫn TK 141 (TT 200 Điều 22 / TT 99) | CFG `advance.blockIfOutstanding = true`, `advance.settlementDays` (mặc định 15); WARN khi quá hạn |
| 32 | Quyết toán tạm ứng theo cấu trúc 04-TT (tạm ứng / đã chi / chênh lệch) | Mẫu 04-TT | REC: tự tính chênh lệch → phiếu thu (nộp lại) hoặc phiếu chi (chi bổ sung) |
| 33 | Người ký phải có thẩm quyền; ủy quyền bằng văn bản, trong phạm vi và thời hạn | Luật KT Điều 19.2; BLDS Điều 138–143; Luật DN Điều 12 | REC: bản ghi ủy quyền (phạm vi, `maxAmount`, thời hạn, file UQ); BLOCK khi vượt hạn mức hoặc hết hạn; hiển thị "KT./TUQ." |
| 34 | Giao dịch vượt thẩm quyền của Giám đốc (theo điều lệ) phải có nghị quyết HĐQT/HĐTV | Luật DN Điều 63, 82, 162, 167 | CFG ma trận phê duyệt theo ngưỡng; REC: đính kèm số nghị quyết |
| 35 | Tách nhiệm vụ: người lập ≠ người duyệt ≠ thủ quỹ; không tự duyệt khoản của mình | KSNB theo TT 99 (nguyên tắc) | BLOCK tự duyệt; CFG `sod.strict = true` |
| 36 | Số tài khoản ngân hàng và ảnh CCCD là dữ liệu nhạy cảm | NĐ 356/2025; Luật 91/2025 | REC: mã hóa at-rest, che số khi hiển thị, RBAC, log truy cập |
| 37 | Đồng ý xử lý dữ liệu phải rõ ràng, kiểm chứng được, không mặc định | Luật 91/2025; NĐ 356/2025 | REC: lưu đồng ý hoặc thông báo kèm phiên bản và thời điểm; không tick sẵn |
| 38 | Thu thập tối thiểu; hết mục đích thì xóa (trừ dữ liệu trên chứng từ: giữ 10 năm) | Luật 91/2025 | CFG retention cho PII; không bắt upload CCCD khi không cần |
| 39 | Sự cố lộ dữ liệu: thông báo A05 (và chủ thể nếu bắt buộc); lưu hồ sơ ≥ 5 năm | NĐ 356/2025 | REC: quy trình sự cố; CFG đặt region lưu trữ; đánh giá CTIA nếu server ở nước ngoài |

---

## 10. Danh sách CHƯA XÁC NHẬN từ nguồn gốc (cần kế toán hoặc luật sư chốt)

1. Nguyên văn TT 99/2025 Điều 9 và ô chữ ký trên các mẫu 03-TT, 04-TT, 05-TT của Phụ lục I. Mới thấy qua KPMG và MISA; chưa đọc được file gốc.
2. Nguyên văn NĐ 181/2025 Điều 26. Ngưỡng 5 triệu đã gồm VAT và quy tắc "cùng người bán, cùng ngày" chỉ thấy qua MISA, LuatVietnam và VCCI. Cũng chưa rõ NĐ 359/2025 và NĐ 144/2026 có sửa Điều 26 hay không.
3. NĐ 320/2025 Điều 9 khoản 1 điểm c (TNDN 5 triệu): nguồn LuatVietnam và RSM, chưa đọc văn bản gốc.
4. NĐ 254/2026: định nghĩa đầy đủ "hóa đơn không hợp pháp"; quy tắc số hóa đơn tối đa 8 chữ số; số khoản cụ thể. TT 91/2026 Phụ lục I: giới hạn ký tự 5–6.
5. TT 90/2026 Điều 5 có giữ nguyên cấu trúc MST và "N10 là chữ số kiểm tra" như TT 86/2024 hay không. **Thuật toán checksum MST không có trong văn bản pháp luật hiện hành nào tìm được**; chỉ có trong thư viện cộng đồng (python-stdnum).
6. Tình trạng hiệu lực của TT 09/2015/TT-BTC năm 2026, sau khi NĐ 222/2013 được thay bằng các văn bản về thanh toán không dùng tiền mặt.
7. Việc gia hạn giảm thuế GTGT 8% sang năm 2027: tính đến 07/12/2026 chưa có văn bản. **Kiểm tra lại ngay sau 31/12/2026.**
8. Luật 91/2025 Điều 19: việc xử lý tài khoản ngân hàng để trả tiền theo hợp đồng có được miễn xin đồng ý hay không (diễn giải). Số CCCD dạng chữ thuộc nhóm cơ bản hay nhạy cảm theo NĐ 356 Điều 3–4.
9. Số điều chính xác của Luật DN sau khi sửa bởi Luật 76/2025; thủ tục chứng nhận "chữ ký điện tử chuyên dùng bảo đảm an toàn" theo NĐ 23/2025.
10. Mâu thuẫn ngưỡng TNCN vãng lai cũ (2 triệu hay 3 triệu): ngưỡng mới 5 triệu thì các nguồn thống nhất.

---

## 11. Nguồn

**Gốc / chính thức**
- Luật GDĐT 2023, VBHN 154/2026/VBHN-VPQH (28/9/2026): https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/10/154-vbhn-vpqh.signed.pdf
- Luật Thuế GTGT, VBHN 12/VBHN-VPQH 2026 (gồm Luật 90/2025, 149/2025, NQ 204/2025): https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/02/12-vbhn-vpqh.pdf
- Luật Kế toán 88/2015: https://caselaw.vn/van-ban-phap-luat/115612-luat-ke-toan-so-88-2015-qh13-ngay-20-11-2015-cua-quoc-hoi
- NĐ 174/2016: https://caselaw.vn/van-ban-phap-luat/116303-nghi-dinh-174-2016-nd-cp-huong-dan-luat-ke-toan ; VBHN 02/VBHN-BTC: https://vbpl.vn/TW/Lists/vbpq/Attachments/139746/VBHN%20s%E1%BB%91%2002%20ng%C3%A0y%2014.1.2019.doc
- TT 86/2024 (cấu trúc MST, Điều 5): https://caselaw.vn/van-ban-phap-luat/412762-thong-tu-so-86-2024-tt-btc-ngay-23-12-2024-cua-bo-truong-bo-tai-chinh-quy-dinh-ve-dang-ky-thue
- Luật 56/2024/QH15: https://vbpl.vn/TW/Lists/vbpq/Attachments/173331/Luat%20so%2056%20ve%20sdbs%209%20luat%20(CTQH%20da%20ky%20ban%20hanh)%202.doc
- TT 09/2015/TT-BTC: https://vbpl.vn/FileData/TW/Lists/vbpq/Attachments/49360/VanBanGoc_09-2015-TT-BTC_09-2015-TT-BTC.pdf
- Tra cứu hóa đơn: https://hoadondientu.gdt.gov.vn

**Thứ cấp (Big4 / tư vấn / cơ sở dữ liệu luật)**
- KPMG, TT 99/2025: https://assets.kpmg.com/content/dam/kpmg/vn/pdf/2025/11/circular-99-vi.pdf
- MISA, Điều 9 TT 99: https://amis.misa.vn/251555/doanh-nghiep-duoc-tu-chu-trong-viec-mo-sua-bo-sung-he-thong-tai-khoan-va-bieu-mau-chung-tu-ke-toan/ ; danh mục mẫu: https://amis.misa.vn/251419/mau-chung-tu-ke-toan-theo-thong-tu-99-2025-btc/
- Phiếu chi 02-TT TT 99: https://ketoanleanh.edu.vn/kinh-nghiem-ke-toan/mau-phieu-chi-theo-thong-tu-99-2025-tt-btc.html
- TT 133 còn hiệu lực: https://thuvienphapluat.vn/ma-so-thue/phap-luat-thue/thong-tu-1332016-co-bi-thay-the-boi-thong-tu-582026-khong-225798.html
- EY, NĐ 254/2026: https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-vn-decree-254-on-electronic-invoices-and-electronic-documents.pdf
- KPMG, NĐ 254 và TT 91: https://assets.kpmg.com/content/dam/kpmgsites/vn/pdf/2026/07/tax-alert-on-decree-254-and-circular-91-vi.pdf.coredownload.inline.pdf
- Ký hiệu hóa đơn TT 91: https://luatvietnam.vn/thue-phi-le-phi/giai-ma-ky-hieu-mau-va-ky-hieu-hoa-don-dien-tu-565-110328-article.html
- Nội dung hóa đơn NĐ 254: https://einvoice.vn/tin-tuc/noi-dung-hoa-don-dien-tu
- NĐ 320/2025, ngưỡng 5 triệu: https://luatvietnam.vn/tin-van-ban-moi/hoa-don-tu-5-trieu-dong-phai-thanh-toan-khong-tien-mat-de-duoc-tru-thue-tndn-186-106006-article.html ; RSM: https://www.rsm.global/vietnam/sites/default/files/media/spotlight/2026/RSM_VN_Tax_Spotlight_Decree_3202025_guiding_the_2025_Law_on_Corporate_Income_Tax_vn.pdf
- VAT 5 triệu, NĐ 181/2025: https://amis.misa.vn/51249/quy-dinh-thanh-toan-khong-dung-tien-mat/ ; https://luatvietnam.vn/tin-van-ban-moi/chinh-thuc-hang-hoa-mua-vao-tu-05-trieu-dong-phai-co-chung-tu-thanh-toan-khong-dung-tien-mat-186-102781-article.html
- Gia hạn giảm VAT 2027: https://thue.man.net.vn/2-chinh-sach-giam-thue-het-hieu-luc-tu-01-01-2027/
- EY, NĐ 253/2026 TNCN: https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-decree-253-providing-guidance-on-the-implementation-of-personal-income-tax-law-109-vi.pdf ; VCCI vãng lai 5 triệu: https://vcci.com.vn/tin-tuc/thu-nhap-vang-lai-tren-5-trieu-dong-moi-phai-khau-tru-thue-tncn
- EY, NĐ 356/2025 BVDLCN: https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-vietnam-legal-alert-march-2026-decree-no356-2025-nd-cp-providing-detailed-guidance-for-implementation-of-personal-data-protection-law-viet.pdf
- Điều 19 Luật 91/2025: https://luatvietnam.vn/tin-van-ban-moi/5-truong-hop-xu-ly-du-lieu-ca-nhan-khong-can-su-dong-y-cua-chu-the-186-103746-article.html
- TT 90/2026 đăng ký thuế: https://luatvietnam.vn/tin-van-ban-moi/cuc-thue-gioi-thieu-diem-moi-tai-thong-tu-90-2026-tt-btc-ve-dang-ky-thue-186-110479-article.html
- Checksum MST (cộng đồng): https://sources.debian.org/src/python-stdnum/2.2-1/stdnum/vn/mst.py
- Luật QLT 108/2025: https://luatvietnam.vn/tin-van-ban-moi/da-co-luat-quan-ly-thue-2025-186-105928-article.html
