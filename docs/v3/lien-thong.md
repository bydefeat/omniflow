# OmniFlow v3: liên thông quy trình và văn bản đầu ra

Mục tiêu: một việc chỉ nhập một lần. Đơn sau lấy dữ liệu từ đơn trước đã được duyệt. Mỗi đơn duyệt xong ra đúng loại văn bản mà một văn phòng công ty thực tế sẽ ban hành. Hệ thống chặn chi trùng và chi vượt chứng từ.

## 1. Chuỗi quy trình được nối

| Đơn gốc (đã duyệt) | Đơn lập tiếp | Dữ liệu điền sẵn | Ràng buộc |
|---|---|---|---|
| Mua sắm (`ASSET_BUY`, loại tài chính PURCHASE) | Đề nghị thanh toán (`PAYMENT`) | Hạng mục theo **số lượng và đơn giá được duyệt** (không lấy số đề nghị), nhà cung cấp, đơn vị thụ hưởng | Tổng các đề nghị thanh toán cộng phiếu chi lập thẳng trên đơn mua sắm không vượt số được duyệt. Phải có biên bản nghiệm thu trước khi trình. |
| Đề nghị cử đi công tác (`CONG_TAC`) | Tạm ứng (`ADVANCE`) | Mục đích, nơi đến, khoản tạm ứng bằng kinh phí dự trù, hạn hoàn ứng mặc định 5 ngày sau khi về (tối đa theo cấu hình) | Tổng tạm ứng không vượt kinh phí dự trù, nếu đề nghị có ghi kinh phí. |
| Tạm ứng (`ADVANCE`) | Hoàn ứng (`SETTLEMENT`) | (đã có từ v2) | Một khoản tạm ứng chỉ có một đơn hoàn ứng đang xử lý. |

Chỉ người lập đơn gốc được lập đơn tiếp. Với đơn mua sắm thì thêm nhân viên có vai trò **Mua hàng** (`purchaser`). Đơn gốc phải ở trạng thái Đã duyệt hoặc Hoàn thành.

Trang chi tiết đơn (của người làm đơn, người duyệt và quản trị) có thẻ **Liên thông hồ sơ**. Thẻ này hiện:

- **Đơn gốc**: đơn mua sắm hoặc đề nghị công tác sinh ra đơn này, hoặc khoản tạm ứng mà đơn hoàn ứng quyết toán.
- **Đơn liên quan**: các đề nghị thanh toán hoặc tạm ứng lập từ đơn này và các đơn hoàn ứng. Mỗi dòng ghi số tiền được duyệt, số đã chi và tình trạng chi.
- Nút **Lập đề nghị thanh toán** hoặc **Lập đơn tạm ứng**, kèm số tiền còn được đề nghị.

### Chống chi trùng (kiểm ở máy chủ)

1. Khi lập đơn tiếp, khi nộp và khi trình lại, máy chủ khóa dòng đơn gốc (`SELECT … FOR UPDATE`) rồi tính: số đã đề nghị = tổng tiền các đơn liên thông đang xét, bị trả lại, đã duyệt hoặc hoàn thành (lấy số được duyệt nếu đã có) + số đã lập phiếu chi trên chính đơn gốc. Đơn mới chỉ được đề nghị phần còn lại.
2. Khi kế toán lập phiếu chi thẳng trên đơn mua sắm, số còn được lập đã trừ phần đã chuyển sang các đề nghị thanh toán.
3. Ngân sách: khi đề nghị thanh toán giữ chỗ ngân sách, phần giữ chỗ tương ứng của đơn mua sắm được trả lại trong cùng giao dịch và trên cùng dòng ngân sách (khoản mục của đơn mua sắm). Nhờ vậy ngân sách không bị giữ hai lần. Khi đề nghị thanh toán bị từ chối, hủy, trả lại hoặc bị duyệt giảm, phần chênh được trả về đơn mua sắm.

## 2. Nghiệm thu trước khi thanh toán

Đề nghị thanh toán lập từ đơn mua sắm chỉ nộp được khi đã có biên bản nghiệm thu, theo một trong hai cách:

- Tải lên biên bản giấy đã ký (bản scan) và đánh dấu là **biên bản nghiệm thu**.
- Bấm **Lập biên bản & trình ký số**. Hệ thống sinh PDF "Biên bản nghiệm thu hàng hóa, dịch vụ" theo thể thức NĐ 30/2020 từ các hạng mục của đề nghị thanh toán, rồi tạo hồ sơ trình ký: người nhận hàng (người làm đơn) ký trước, trưởng bộ phận ký sau. Đơn chỉ nộp được khi hồ sơ ở trạng thái **Đã ký đủ**.

Biên bản giấy do người đề nghị tự đánh dấu chưa đủ để chi tiền: trước khi lập phiếu chi, **kế toán hoặc một người duyệt đơn** mở thẻ Liên thông hồ sơ (trang duyệt đơn hoặc trang tài chính của đơn) và bấm **Xác nhận đúng biên bản nghiệm thu đã ký**. Hệ thống ghi người xác nhận, thời điểm và tệp được xác nhận. Người làm đơn không tự xác nhận được; đánh dấu tệp khác thì phải xác nhận lại. Hàng chờ chi gắn nhãn "Chờ xác nhận biên bản nghiệm thu" và khóa nút lập phiếu. Biên bản ký số đủ chữ ký được coi là đã xác nhận.

Cơ sở: Luật Kế toán 2015 (Điều 16 đến 19) yêu cầu mọi khoản chi phải có chứng từ chứng minh nghiệp vụ đã phát sinh. Biên bản giao nhận, nghiệm thu là chứng từ chứng minh hàng hóa, dịch vụ đã được giao đúng số lượng và chất lượng. Quy chế chi tiêu nội bộ của doanh nghiệp thường đặt biên bản này làm điều kiện thanh toán cho nhà cung cấp. Chữ ký số của đại diện bên nhận có giá trị theo Luật Giao dịch điện tử 2023. Bên giao (nhà cung cấp) ký trên bản giấy, bản này lưu kèm hồ sơ.

## 3. Văn bản đầu ra cấu hình theo loại đơn

Quản trị chọn **Văn bản phát hành khi duyệt xong** trong thông tin chung của loại đơn (cột `request_types.output_document_kind`). Để trống nghĩa là không phát hành văn bản. Khi đó đơn dừng ở trạng thái Đã duyệt và không chờ cấp số.

| Loại đơn | Văn bản |
|---|---|
| Nghỉ phép | Giấy nghỉ phép (Mẫu 1.10) |
| Mua sắm thiết bị | Quyết định phê duyệt mua sắm |
| Tờ trình tuyển dụng | Quyết định phê duyệt kế hoạch tuyển dụng |
| Đề nghị cử đi công tác | Quyết định cử đi công tác |
| Thanh toán công tác, đề nghị thanh toán, tạm ứng, hoàn ứng | Giấy đề nghị thanh toán |

Quyết định theo Mẫu 1.2 Phụ lục III, thể thức theo Phụ lục I NĐ 30/2020/NĐ-CP:

- **Căn cứ**: Điều lệ tổ chức và hoạt động của công ty; Quy chế phân cấp phê duyệt và Quy chế chi tiêu nội bộ; "Xét đề nghị số … ngày … của ông (bà) …, bộ phận … và kết quả phê duyệt của các cấp có thẩm quyền".
- **Điều 1**: nội dung được phê duyệt. Số tiền ghi bằng số và bằng chữ (`readVnd`), lấy theo **số được duyệt** (sau duyệt giảm, gồm thuế GTGT), kèm danh sách hạng mục được duyệt. Với quyết định cử đi công tác: người được cử, người đi cùng, nơi đến, thời gian, mục đích và kinh phí dự trù.
- **Điều 2**: trách nhiệm thực hiện. Với mua sắm: chỉ đề nghị thanh toán khi có biên bản nghiệm thu, hóa đơn hợp lệ và trong phạm vi Điều 1. Với công tác: tạm ứng và thanh toán theo quy chế, báo cáo kết quả và hoàn ứng đúng hạn.
- **Điều 3**: hiệu lực kể từ ngày ký và các đơn vị, cá nhân thi hành.

Người ký là người duyệt bước cuối. Hệ thống tự ghi KT./TUQ. khi người này duyệt thay có văn bản ủy quyền.

## 4. Danh mục nhà cung cấp, hóa đơn và phiếu chi

- Trang **Tài chính → Nhà cung cấp** do kế toán, kế toán trưởng, nhân viên mua hàng hoặc quản trị quản lý. Mỗi nhà cung cấp có mã số thuế (kiểm tra số kiểm tra theo quy tắc của Tổng cục Thuế), tên, địa chỉ và tài khoản ngân hàng. Số tài khoản được mã hóa giống tài khoản nhận tiền của nhân viên, màn hình chỉ hiện 4 số cuối.
- Người làm đơn mua sắm hoặc đề nghị thanh toán chọn nhà cung cấp ở trang tài chính của đơn. Đề nghị thanh toán lập từ đơn mua sắm thừa hưởng nhà cung cấp này. Khi nhập hóa đơn, chọn nhà cung cấp để điền sẵn tên và mã số thuế người bán.
- Khi lập phiếu chi: nếu đơn có nhà cung cấp, người nhận mặc định là nhà cung cấp, kèm tên, địa chỉ, ngân hàng và người thụ hưởng. Nếu để trống số tài khoản, máy chủ dùng tài khoản đã mã hóa trong danh mục. "Số chứng từ gốc kèm theo" mặc định bằng số tệp đính kèm cộng số hóa đơn chưa gắn tệp. "Lý do chi" ghi theo **số lượng được duyệt**.
- Trang tài chính của đơn so sánh **tổng hóa đơn / tổng đề nghị / số được duyệt** và cảnh báo khi lệch. Ví dụ đã gặp khi kiểm tra: hóa đơn 35,2 triệu, đề nghị 26,4 triệu, được duyệt 25,74 triệu. Khi nộp đơn mua sắm mà hóa đơn lệch tổng đề nghị, hệ thống hiện cảnh báo. Đề nghị thanh toán thì vẫn bắt buộc khớp như v2. Khi lập phiếu chi, máy chủ **chặn** nếu tổng đã lập phiếu vượt tổng hóa đơn hợp lệ của đơn, vì không được chi vượt chứng từ.

## 5. Ghi chú triển khai

- Cột thêm sau v3: `request_finance.acceptance_confirmed_attachment_id`, `acceptance_confirmed_by_id`, `acceptance_confirmed_at` (ràng buộc đủ cả ba hoặc trống cả ba). Đơn cũ đã nộp bằng biên bản tự đánh dấu cần kế toán xác nhận trước khi lập phiếu chi; không điền sẵn.
- Các cột mới: `request_types.output_document_kind`, `requests.source_request_id`, `attachments.is_acceptance_record`, `request_finance.acceptance_envelope_id`, `request_finance.supplier_id`. Bảng mới: `suppliers`.
- Dữ liệu cũ: các loại đơn đã có trong CSDL có `output_document_kind = null`, nên sẽ không sinh văn bản. Cần chạy cập nhật một lần trong migration:

```sql
update request_types set output_document_kind = case code
  when 'LEAVE' then 'GIAY_NGHI_PHEP'
  when 'ASSET_BUY' then 'QUYET_DINH'
  when 'RECRUIT' then 'QUYET_DINH'
  when 'CONG_TAC' then 'QUYET_DINH'
  else 'GIAY_DE_NGHI_THANH_TOAN' end
where output_document_kind is null and code in ('LEAVE','ASSET_BUY','RECRUIT','CONG_TAC','EXPENSE','PAYMENT','ADVANCE','SETTLEMENT');
update request_types set form_schema = (select coalesce(jsonb_agg(f), '[]'::jsonb) from jsonb_array_elements(form_schema) f where f->>'key' <> 'bankAccount')
where code = 'PAYMENT';
```

- Loại đơn `PAYMENT` chỉ còn một định nghĩa (trong `scripts/seed.ts`) và bỏ ô nhập tay số tài khoản. `finance.seed.ts` chỉ thêm cấu hình tài chính cho loại đơn này. Các bước duyệt của ADVANCE và SETTLEMENT trong seed nay có người duyệt (trước đây seed dùng cột `approverType` đã bị bỏ, nên các bước không có người duyệt). CSDL đã seed trước đó cần thêm người duyệt cho các bước này bằng màn hình cấu hình loại đơn.
