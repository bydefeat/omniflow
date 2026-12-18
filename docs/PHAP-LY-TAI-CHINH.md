# Pháp lý phân hệ tài chính OmniFlow

Bảng này ghi những yêu cầu pháp lý mà phân hệ tài chính (track 4) **đã thực thi trong mã nguồn**, căn cứ, cách hệ thống làm và vị trí trong mã. Mục cuối liệt kê phần chưa làm và các căn cứ còn cần kế toán hoặc luật sư xác nhận. Nguồn nghiên cứu: bản rà soát pháp lý ngày 18/12/2026.

Ký hiệu: **CHẶN** = không cho đi tiếp; **CẢNH BÁO** = cho đi tiếp, ghi lý do và gắn cờ; **GHI NHẬN** = bắt buộc lưu vết; **CẤU HÌNH** = giá trị đổi được trong *Quản trị → Cấu hình tài chính*, có ghi căn cứ và hiệu lực.

Văn bản áp dụng: Luật Kế toán 88/2015/QH13; chế độ kế toán **TT 99/2025/TT-BTC** (hoặc TT 133/2016/TT-BTC cho doanh nghiệp nhỏ và vừa, chọn trong cấu hình; TT 200/2014 đã hết hiệu lực từ 01/01/2026); hóa đơn theo **NĐ 254/2026/NĐ-CP** và **TT 91/2026/TT-BTC**; Luật Thuế GTGT 48/2024/QH15, NĐ 181/2025; NĐ 320/2025 (TNDN); NĐ 253/2026 (TNCN); Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và NĐ 356/2025.

## 1. Tiền và chứng từ

| Yêu cầu | Căn cứ | Hệ thống thực thi | Mã nguồn |
|---|---|---|---|
| Đơn vị tiền là đồng Việt Nam, số nguyên | Luật KT Điều 10 | CHẶN: cột `numeric(18,0)`, code dùng `bigint`/chuỗi, không dùng số thực; server tính lại mọi tổng | `money.lib.ts`; `requests.schema.ts` (check `request_items_*_formula`, `requests_totals_formula`) |
| Thuế GTGT tính theo từng dòng, thuế suất 0/5/8/10/KCT | Luật GTGT 48/2024 Điều 9 | CHẶN ở DB: `tax = round(amount × rate / 100)`, `total = amount + tax` | `requests.schema.ts`; `computeLine` |
| Mức 8% chỉ áp dụng đến 31/12/2026 | NQ 204/2025/QH15 | CHẶN khi nộp đơn có thuế suất ngoài hiệu lực; CẤU HÌNH bảng thuế suất có `validFrom/validTo` | `vatRateProblem`, `beforeSubmitValidate`, setting `vatRates` |
| Chứng từ chi ghi số tiền bằng số và bằng chữ | Luật KT Điều 16.1.e | GHI NHẬN: tự sinh "… đồng chẵn" khi in, không cho nhập tay | `readVndOnVoucher`, `finance.pdf.ts` |
| Chứng từ có đủ nội dung: số, ngày, người nhận, lý do, số tiền, người lập, người duyệt | Luật KT Điều 16.1 | CHẶN lập phiếu thiếu người nhận hoặc lý do; DB `payment_vouchers_transfer_details`, `_status_fields`, `_signature_fields` | `prepareVoucher`, `finance.schema.ts` |
| Mỗi nghiệp vụ chỉ lập chứng từ một lần | Luật KT Điều 18.1 | CHẶN: tổng phiếu chi (kể cả phiếu chưa chi) ≤ số phải chi; DB `paid ≤ payable`; khóa dòng đơn khi lập và khi chi | `committedAmount`, `confirmVoucher`, check `requests_paid_within_payable` |
| Không sửa, tẩy xóa chứng từ; sai thì hủy và lập mới hoặc ghi bút toán đảo | Luật KT Điều 13, 18.3, 27 | CHẶN ở DB bằng trigger: phiếu đã chi/đã hủy không UPDATE/DELETE; nội dung phiếu không sửa sau khi lập; chữ ký đã có không đổi; sổ ngân sách và lịch sử duyệt giảm chỉ ghi thêm; đơn đã gửi không xóa; số tiền đơn đã duyệt bị khóa. Sửa sai bằng "phiếu hủy chi" (bút toán đảo) có lý do | `finance.guards.ts`, `prepareReversal` |
| Chi tiền phải có chữ ký người duyệt chi **và** Kế toán trưởng (hoặc người được ủy quyền) trước khi chi | Luật KT Điều 19.3 | CHẶN xác nhận chi khi phiếu chưa đủ hai chữ ký; DB `payment_vouchers_status_fields` | `signVoucher`, `confirmVoucher` |
| Phiếu chi đủ ô ký: Giám đốc, KTT, thủ quỹ, người lập, người nhận | Mẫu 02-TT (Phụ lục I TT 99/2025 hoặc TT 133/2016) | GHI NHẬN 5 vai trò; vai trò chức năng `cashier` (Thủ quỹ); người nhận bấm "đã nhận đủ tiền" | `finance.pdf.ts`, `acknowledgeReceipt`, `role.constant.ts` |
| Ký thay phải có văn bản ủy quyền trong phạm vi, hạn mức, thời hạn | Luật KT Điều 19.2; BLDS Điều 138–143 | CHẶN ký khi không có ủy quyền còn hiệu lực hoặc vượt hạn mức; in "TUQ./KT." và số văn bản; thu hồi được, không xóa | `spending_authorizations`, `activeAuthorization`, `authorizationProblem` |
| Tách nhiệm vụ: người làm đơn, người duyệt, người lập phiếu, người ký, thủ quỹ khác nhau | Kiểm soát nội bộ (TT 99/2025) | CHẶN ở code và DB `payment_vouchers_segregation` | `segregationProblem`, `finance.schema.ts` |
| Ký và xác nhận chi là hành vi có chủ đích | Luật GDĐT 2023 Điều 22 | GHI NHẬN: ô ký Kế toán trưởng và Giám đốc trên phiếu chi dùng **cùng cơ chế PIN chứng thư số như ký văn bản** (mở khóa riêng bằng PIN, sai 5 lần khóa 15 phút). Người chưa có chứng thư số còn hiệu lực thì xác nhận bằng mật khẩu tài khoản, màn hình ghi rõ "chưa có chứng thư số". Cách xác nhận lưu ở `chief_sign_method`/`director_sign_method` (`PIN`/`PASSWORD`), không đổi được sau khi ký, in trên phiếu ("Đã ký bằng chứng thư số" hoặc "Đã ký (xác nhận mật khẩu)"). Xác nhận chi, lập phiếu hủy chi, xác nhận quyết toán vẫn nhập lại mật khẩu. Audit log có người, thời điểm, cách xác nhận, giá trị trước/sau, IP | `finance.action.ts` `confirmSigner`, `requirePassword`; `verifySignerPin`; `recordAudit` |
| Bản in từ chứng từ điện tử có dấu hiệu chuyển đổi | Luật GDĐT Điều 12.2 | GHI NHẬN chân trang "Bản chuyển đổi từ chứng từ điện tử …, người in, lúc …"; ghi căn cứ mẫu theo chế độ kế toán đã chốt trên phiếu | `finance.pdf.ts`, `voucherLegalBasis` |
| Mẫu tự thiết kế phải có quy chế hạch toán | TT 99/2025 Điều 9 | CẤU HÌNH `accountingRegime` (TT99/TT133) và số quy chế; mỗi phiếu lưu chế độ tại thời điểm lập | setting `accountingRegime`, `accountingPolicyRef` |
| Lưu chứng từ ghi sổ 10 năm, tài liệu nội bộ 5 năm; không tự hủy | Luật KT Điều 41; NĐ 174/2016 Điều 12–15 | CẤU HÌNH (tối thiểu 10 và 5 năm); không có chức năng xóa hay tự dọn; trigger chặn xóa | settings `retention*`, `finance.guards.ts` |
| Phiếu chi ghi định khoản Nợ/Có | Mẫu 02-TT (ô "Nợ … Có …"); Luật KT Điều 16 | GHI NHẬN: phiếu lưu định khoản (jsonb `postings`), in ở góc phải phiếu; CHẶN tài khoản ngoài danh mục của chế độ đã chốt trên phiếu, tổng Nợ ≠ tổng Có ≠ số tiền phiếu, bên Có không phải 111x (phiếu chi) hoặc 112x (ủy nhiệm chi). Kế toán lập phiếu sửa được đến trước chữ ký đầu tiên; sau đó trigger DB khóa. Xem mục 6 | `defaultPostings`, `postingProblem`, `updateVoucherPostings`, `finance_guard_voucher` |
| Chuyển khoản phải có chứng từ thanh toán | Luật GTGT Điều 14.2.b | CHẶN xác nhận chi chuyển khoản khi thiếu số UNC/mã giao dịch và tài khoản người thụ hưởng; DB check | `confirmVoucher`, `payment_vouchers_status_fields` |

## 2. Hóa đơn

| Yêu cầu | Căn cứ | Hệ thống thực thi | Mã nguồn |
|---|---|---|---|
| Ký hiệu mẫu số `1–9`, ký hiệu `[CK]YY[TDLMNBGHXF]XX`, số hóa đơn tối đa 8 chữ số | NĐ 254/2026 Điều 10; TT 91/2026 Điều 4 | CHẶN sai định dạng (code + DB check); CẢNH BÁO năm trong ký hiệu khác năm hóa đơn | `checkInvoice`, check `request_invoices_*` |
| MST 10 số, 10-3 số hoặc 12 số | TT 86/2024 → TT 90/2026 | CHẶN sai định dạng; CẢNH BÁO chữ số kiểm tra (thuật toán thông dụng, không phải quy định) | `isValidTaxCode`, `checkInvoice` |
| Ngày hóa đơn không sau ngày nhập/chi | NĐ 254/2026 | CHẶN | `checkInvoice` |
| Hóa đơn không ghi MST công ty thì không khấu trừ, không tính chi phí | NĐ 254/2026 Phụ lục | CẢNH BÁO, gắn cờ `vatNonDeductible`, `citNonDeductible` | `checkInvoice` |
| Không dùng một hóa đơn hai lần | Luật KT Điều 18.1 | CHẶN bằng chỉ mục duy nhất một phần (MST người bán, mẫu số, ký hiệu, số) trên hóa đơn chưa hủy; báo đơn nào đang dùng. Đơn bị từ chối/hủy thì hóa đơn được giải phóng | `request_invoices_unique_active`, `addInvoice`, `onClosed` |
| Hóa đơn thay thế/điều chỉnh liên kết hóa đơn gốc, không tính trùng | TT 91/2026 | CHẶN thiếu liên kết; CHẶN dùng cả hóa đơn gốc lẫn hóa đơn thay thế | `addInvoice` |
| Tổng hóa đơn khớp tổng đề nghị thanh toán | Nghiệp vụ v2 §6.2 | CHẶN nộp đơn thanh toán/hoàn ứng khi lệch | `invoiceTotalProblem`, `beforeSubmitValidate` |
| Tra cứu hóa đơn trên cổng của Tổng cục Thuế trước khi chi | hoadondientu.gdt.gov.vn | CHẶN lập phiếu chi khi còn hóa đơn chưa ghi kết quả "hợp lệ"; GHI NHẬN người tra, thời điểm, kết quả; kết quả không sửa được | `verifyInvoice`, `prepareVoucher` |

## 3. Thuế và thanh toán không dùng tiền mặt

| Yêu cầu | Căn cứ | Hệ thống thực thi | Mã nguồn |
|---|---|---|---|
| Hóa đơn mua vào từ 5.000.000 đ (gồm VAT) trả tiền mặt thì không được khấu trừ GTGT | Luật GTGT 48/2024 Điều 14.2.b; NĐ 181/2025 Điều 26 | CẢNH BÁO + gắn cờ; CẤU HÌNH ngưỡng; tùy chọn chặn hẳn (`blockCashInvoiceAtThreshold`) | `checkInvoice` |
| Khoản chi từ 5.000.000 đ trả tiền mặt không được tính chi phí được trừ TNDN | NĐ 320/2025 Điều 9.1.c | CẢNH BÁO + gắn cờ; CẤU HÌNH ngưỡng | `checkInvoice` |
| Chống chia nhỏ hóa đơn (cùng người bán, cùng ngày) | NĐ 181/2025; NĐ 320/2025 | CẢNH BÁO khi tổng hóa đơn tiền mặt cùng MST, cùng ngày đạt ngưỡng (xét trên mọi đơn) | `splitPurchaseWarning`, `addInvoice` |
| Chi cho nhà cung cấp/cá nhân ngoài từ ngưỡng phải chuyển khoản | như trên | CHẶN lập phiếu chi tiền mặt cho nhà cung cấp hoặc cá nhân vãng lai khi số tiền hoặc hóa đơn đạt ngưỡng | `voucherMethodProblem` |
| Khấu trừ 10% TNCN khi trả cá nhân vãng lai từ 5.000.000 đ/lần (từ 01/7/2026) | NĐ 253/2026 Điều 50.2 | CẢNH BÁO và tính sẵn số khấu trừ trên phiếu | `pitWithholding`, `prepareVoucher` |

## 4. Ngân sách, duyệt giảm, tạm ứng

| Yêu cầu | Căn cứ | Hệ thống thực thi | Mã nguồn |
|---|---|---|---|
| Sổ ngân sách bất biến; khả dụng = dự toán − giữ chỗ − đã chi | Nghiệp vụ v2 §6.4 | Sổ `budget_ledger` chỉ ghi thêm (PLAN/RESERVE/RELEASE/CONSUME/REFUND/REVERSAL), số dư trên `budgets` cập nhật cùng giao dịch, khóa dòng ngân sách; DB check dấu từng loại bút toán | `finance.ledger.ts`, `budget_ledger_shape` |
| Vượt ngân sách | Nghiệp vụ v2 §6.4 | CHẶN nộp hoặc yêu cầu thêm bước Tổng giám đốc (cấu hình theo loại đơn) | `computeOverBudget`, `beforeSubmitValidate` |
| Người duyệt chỉ được giảm, phải ghi lý do; giữ số đề nghị và số được duyệt | Nghiệp vụ v2 §6.5 | CHẶN tăng (code + DB `request_items_approved_not_above_proposed`); chỉ người đang giữ lượt duyệt (kể cả duyệt thay); phần chênh trả ngân sách | `reduceApprovedItems`, `item_reductions` |
| Tạm ứng kỳ trước phải hoàn xong mới tạm ứng kỳ sau | Hướng dẫn TK 141 (kế thừa trong TT 99/2025) | CHẶN tạm ứng mới khi còn khoản quá hạn hoặc vượt số khoản mở tối đa; hạn hoàn ứng tối đa cấu hình (mặc định 15 ngày) | `advanceEligibilityProblem`, `advanceDueDateProblem` |
| Quyết toán tạm ứng: chênh lệch chi bù hoặc nộp lại | Mẫu 04-TT | Tự tính chênh lệch; chi bù qua phiếu chi; nộp lại phải được kế toán xác nhận đúng số tiền (ghi REFUND vào sổ ngân sách) | `settle`, `onFinalApproved`, `confirmSettlement` |

## 4b. Nghiệm thu trước khi trả nhà cung cấp

| Yêu cầu | Căn cứ | Hệ thống thực thi | Mã nguồn |
|---|---|---|---|
| Khoản chi phải có chứng từ chứng minh nghiệp vụ đã phát sinh | Luật KT Điều 16–19 | CHẶN lập phiếu chi cho đề nghị thanh toán liên thông từ đơn mua sắm khi biên bản nghiệm thu chỉ là tệp do người đề nghị tự đánh dấu mà chưa được **kế toán (kế toán, kế toán trưởng) hoặc người duyệt đơn** xác nhận. GHI NHẬN người, thời điểm, tệp được xác nhận (`request_finance.acceptance_confirmed_*`); đánh dấu lại tệp khác thì mất xác nhận. Người làm đơn không tự xác nhận. Biên bản ký số đủ (hồ sơ trình ký `COMPLETED`) được coi là đã xác nhận | `confirmAcceptanceFile`, `acceptanceOf`, `prepareVoucher`; hàng chờ chi gắn nhãn "Chờ xác nhận biên bản nghiệm thu" |

## 5. Dữ liệu cá nhân

| Yêu cầu | Căn cứ | Hệ thống thực thi | Mã nguồn |
|---|---|---|---|
| Số tài khoản ngân hàng là dữ liệu nhạy cảm | NĐ 356/2025; Luật 91/2025 | Mã hóa AES-256-GCM khi lưu (khóa `DEFEAT_FIELD_ENCRYPTION_KEY` base64 32 byte; nếu chưa đặt thì dẫn xuất HKDF từ secret phiên — nên đặt riêng khi triển khai; có AAD); chỉ hiện 4 số cuối; chỉ kế toán, KTT, thủ quỹ xem đầy đủ, mỗi lần xem hoặc in đầy đủ đều ghi audit | `field-crypto.lib.ts`, `revealVoucherAccount`, route PDF `?full=1` |
| Đồng ý rõ ràng, kiểm chứng được, không mặc định | Luật 91/2025; NĐ 356/2025 | Ô đồng ý không tick sẵn; lưu phiên bản, băm SHA-256 nội dung thông báo, thời điểm; thu hồi được; phiếu chi chuyển khoản cho nhân viên chỉ dùng tài khoản đã đồng ý | `registerBankAccount`, `payee_bank_accounts`, `BankAccountForm` |

## 6. Định khoản mặc định trên phiếu chi

Chế độ: `TT99` trong cấu hình là **Thông tư 99/2025/TT-BTC** (thay TT 200/2014 từ 01/01/2026); `TT133` là Thông tư 133/2016/TT-BTC. Phiếu lưu chế độ tại thời điểm lập, định khoản kiểm theo danh mục của chế độ đó.

Danh mục dùng được (`CHART_OF_ACCOUNTS`, chỉ các tài khoản phát sinh khi chi tiền): 1111, 1121, 1331, 1332, 141, 152, 153, 156, 211, 242, 331, 334, 3335, 3388, 811; thêm 641, 642, 6421–6425, 6427, 6428 (TT99) hoặc 6421 "Chi phí bán hàng", 6422 "Chi phí quản lý doanh nghiệp" (TT133). Chỉ dùng tiền Việt Nam nên bên tiền chỉ có 1111 và 1121.

| Trường hợp | Nợ | Có | Ghi chú |
|---|---|---|---|
| Tạm ứng (`ADVANCE`) | 141 | 1111 (tiền mặt) / 1121 (UNC) | |
| Hoàn ứng, công ty chi bù phần chênh (`SETTLEMENT`) | 141 | 1111 / 1121 | Chi phí thực tế ghi Nợ 642…/Có 141 trên chứng từ quyết toán (Mẫu 04-TT), không trên phiếu chi |
| Trả nhà cung cấp (người nhận là nhà cung cấp) | 331 | 1111 / 1121 | Giả định hóa đơn đã ghi nhận công nợ (Nợ 152/153/156/211/642, Nợ 133 / Có 331) ở phần hành mua hàng; phiếu chi không tách thuế |
| Chi trực tiếp cho nhân viên, cá nhân (`PAYMENT`, `PURCHASE`) | TK chi phí của loại đơn (cấu hình), mặc định 642 (TT99) hoặc 6422 (TT133); 1331 phần thuế GTGT được khấu trừ | 1111 / 1121 | Chỉ tách 1331 khi đây là phiếu đầu tiên của đơn và số chi bằng đúng tổng hóa đơn; thuế = tổng tiền thuế các hóa đơn không gắn cờ không được khấu trừ. Các trường hợp khác ghi toàn bộ vào TK chi phí để kế toán tự chia |
| Phiếu hủy chi | Đảo bên của phiếu gốc | | Nợ 111x/112x, Có tài khoản đối ứng |

Quản trị đặt TK chi phí theo từng loại đơn ở *Quản trị → Cấu hình tài chính → Loại đơn* (cột `finance_type_settings.debit_account`, kiểm theo danh mục của chế độ đang chọn; nếu sau đó đổi chế độ mà tài khoản không còn trong danh mục thì dùng mặc định). Kế toán xem và sửa định khoản ngay trong hộp "Lập phiếu chi" và trên trang phiếu (nút "Sửa định khoản") cho tới khi có chữ ký đầu tiên. Mỗi lần sửa ghi audit `VOUCHER_POSTINGS_CHANGED`.

Định khoản trên phiếu là đề xuất của người lập phiếu, người ký duyệt chịu trách nhiệm theo chữ ký. Không tự chia chi tiết 642x theo nội dung chi vì không đủ căn cứ từ dữ liệu đơn. Khoản khấu trừ thuế TNCN cá nhân vãng lai (3335) chưa tự tách vì phiếu ghi số tiền chi thực tế; kế toán thêm dòng nếu cần.

## 6b. Sổ nhật ký chung / Sổ cái và dấu nội dung đã ký

*Tài chính → Sổ cái* (`/workspace/finance/ledger`, chỉ vai trò tài chính) đọc định khoản của phiếu chi **đã chi** (`CONFIRMED`), kể cả phiếu hủy chi (định khoản đã đảo Nợ/Có khi lập). Ngày ghi sổ là ngày xác nhận chi (giờ Việt Nam). Lọc theo kỳ (tháng) và tài khoản (khớp tiền tố, ví dụ `111` gồm 1111): số dư đầu kỳ = tổng Nợ − Có trước kỳ, cộng phát sinh Nợ/Có trong kỳ, số dư cuối kỳ = đầu kỳ + Nợ − Có. Không lọc tài khoản thì là sổ nhật ký chung (Nợ = Có). Xuất CSV: `/api/finance/ledger?period=YYYY-MM&account=111`. Sổ chỉ đọc, chỉ gồm bút toán chi tiền từ phiếu chi; không phải sổ kế toán đầy đủ của doanh nghiệp.

Khi Kế toán trưởng và Giám đốc ký ô của mình, hệ thống lưu SHA-256 của nội dung phiếu dạng chuẩn hóa (JSON theo thứ tự cố định: số phiếu, số tiền, người nhận, các dòng định khoản, mã đơn) vào `chief_content_hash` / `director_content_hash`. Trang phiếu và bản PDF hiện 16 ký tự đầu và kiểm "nội dung không đổi kể từ khi ký" bằng cách tính lại; PDF ghi mã băm hiện tại vào Subject và mã băm từng ô ký vào Keywords. Trigger `finance_guard_voucher` cấm sửa mã băm đã có. Đây là dấu toàn vẹn nội bộ, chưa phải chữ ký số PKI.

Cột thêm (không có migration drizzle; chạy tay trước khi deploy bản này):

```sql
ALTER TABLE payment_vouchers
  ADD COLUMN IF NOT EXISTS chief_content_hash varchar(64),
  ADD COLUMN IF NOT EXISTS director_content_hash varchar(64);
```

Sau đó chạy lại `scripts/db-guards.ts` (hoặc seed) để cập nhật trigger.

## 7. Chưa làm

- Chữ ký số PKI cho phiếu chi và UNC: đã lưu SHA-256 nội dung phiếu theo từng ô ký, nhưng chưa ký PAdES/CAdES lên bản PDF; chưa dùng chứng thư số công cộng.
- Định khoản cho phiếu thu (nộp lại tạm ứng thừa); sổ cái mới gồm bút toán phiếu chi, chưa có bút toán khấu hao, mua hàng, công nợ.
- QR/mã tra cứu trên bản in phiếu chi; mẫu in 03-TT, 04-TT, 05-TT (đã có tiêu đề và ô ký trong `VOUCHER_FORMS`, chưa có hàm in).
- Lưu tệp XML hóa đơn gốc; cảnh báo hóa đơn loại C thiếu mã cơ quan thuế.
- Ngoại tệ và tỷ giá; định mức công tác phí theo chức danh/vùng; ma trận nghị quyết HĐQT; điều chỉnh khi trả chậm bằng tiền mặt.
- Quy trình khóa sổ năm, hủy tài liệu hết hạn có hội đồng, xử lý sự cố lộ dữ liệu.

## 8. Cần xác nhận (hiện là cấu hình, màn hình cấu hình có nhãn "Cần xác nhận")

1. Nguyên văn TT 99/2025 Điều 9 và ô ký các mẫu 03/04/05-TT.
2. Nguyên văn NĐ 181/2025 Điều 26 (ngưỡng đã gồm VAT, quy tắc cùng người bán cùng ngày) và các nghị định sửa đổi.
3. NĐ 320/2025 Điều 9.1.c (TNDN 5 triệu): mới đọc qua nguồn thứ cấp.
4. NĐ 254/2026: số hóa đơn tối đa 8 chữ số, định nghĩa hóa đơn không hợp pháp.
5. Thuật toán chữ số kiểm tra MST không có trong văn bản hiện hành: chỉ CẢNH BÁO.
6. Gia hạn thuế suất 8% sang 2027: chưa có văn bản, **kiểm tra lại ngay sau 31/12/2026** (bảng thuế suất đang tự chặn 8% từ 01/01/2027).
7. Luật 91/2025 Điều 19 có miễn xin đồng ý khi trả tiền theo hợp đồng hay không: hệ thống vẫn xin đồng ý.
8. NĐ 253/2026 Điều 50.2 (TNCN vãng lai): nguồn thứ cấp.
9. Hệ thống tài khoản Phụ lục II TT 99/2025: danh mục trong `CHART_OF_ACCOUNTS` lấy theo số hiệu kế thừa từ TT 200/2014 (111, 112, 133, 141, 331, 641, 642 và tài khoản cấp 2 của 642); chưa đối chiếu nguyên văn tên và tài khoản cấp 2 của TT 99/2025.
10. Định khoản chi bù hoàn ứng qua 141 và trả nhà cung cấp qua 331 là cách hạch toán thông dụng, không phải quy định bắt buộc về cách lập phiếu; quy chế hạch toán của doanh nghiệp có thể khác.
11. Xác nhận ô ký phiếu chi bằng PIN chứng thư số do CA nội bộ cấp là chữ ký điện tử nội bộ (Luật GDĐT 2023), chưa phải chữ ký số công cộng.
