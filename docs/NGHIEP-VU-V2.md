# OmniFlow v2: nghiệp vụ phê duyệt và văn thư điện tử

Tài liệu thiết kế cho đợt nâng cấp sau nhận xét của giảng viên. Nghiên cứu nền ở `docs/research/` (01 hiện trạng, 02 hệ thống mã nguồn mở, 03 nghiệp vụ văn thư Việt Nam, 04 ký số và PDF).

## 1. Nhận xét của giảng viên và cách trả lời

| Nhận xét | Trả lời trong v2 |
|---|---|
| "Giống tạo task rồi todo, thà làm thủ công" | Luồng duyệt có điều kiện, duyệt nhóm (song song, biểu quyết), xin ý kiến, trả lại đúng bước; đơn đã duyệt sinh ra **văn bản hành chính** có số, có chữ ký số, có sổ đăng ký |
| In ra | PDF A4 đúng thể thức NĐ 30/2020 sinh ở server (phiếu đề nghị, tờ trình, quyết định, giấy nghỉ phép, công văn), sổ văn bản đi/đến, phiếu giải quyết văn bản đến |
| Chữ ký số | Ký PAdES thật trên PDF bằng chứng thư do CA nội bộ cấp, nhiều chữ ký nối tiếp, ký số cơ quan (con dấu), trang xác minh `/verify/[code]` |
| Công văn | Phân hệ văn thư: văn bản đi (dự thảo → ký nháy → kiểm tra thể thức → ký → cấp số → phát hành → thu hồi) và văn bản đến (vào sổ → bút phê → giao chủ trì/phối hợp/để biết → hạn xử lý → văn bản trả lời) |
| Chưa đạt thì sửa, nộp lại đến khi được | Trả lại có đích (người làm đơn hoặc bước trước), mỗi vòng lưu phiên bản và lý do, xem diff, trình lại tiếp tục từ bước đã trả; đơn bị từ chối được nhân bản để làm lại; người làm đơn rút đơn về sửa khi chưa ai duyệt |
| Workflow đi đâu, đến đâu | Khi soạn đơn đã thấy trước lộ trình (bước nào áp dụng, bước nào bỏ qua và vì sao); trang chi tiết có sơ đồ luồng với trạng thái từng bước; admin có sơ đồ quy trình của mỗi loại đơn |

Đối chiếu Phụ lục VI NĐ 30/2020 (chức năng hệ thống quản lý văn bản điện tử) ở mục 8.

## 2. Phân hệ

1. **Phê duyệt đơn** (modules `requests`, `approvals`, `request-types`): động cơ luồng v2.
2. **Văn thư** (module mới `documents`): sổ văn bản, cấp số, văn bản đi, văn bản đến, sinh văn bản từ đơn đã duyệt, mẫu PDF.
3. **Ký số** (module mới `signatures`): CA nội bộ, chứng thư người dùng, ký PAdES, xác minh.
4. **Tài chính** (module mới `finance`): tiền số nguyên, thuế và hóa đơn, hạn mức phê duyệt, ngân sách, duyệt giảm, tạm ứng và hoàn ứng, phiếu chi, đối soát.

## 3. Động cơ luồng duyệt v2

### 3.1 Cấu hình bước (`approval_steps`)

| Thuộc tính | Ý nghĩa |
|---|---|
| `mode` | `ONE` một người cụ thể; `ANY` nhóm, ai duyệt trước thì nhận; `ALL` tất cả phải đồng ý; `QUORUM` đủ `quorum` người đồng ý |
| người duyệt (bảng `approval_step_assignees`) | nhiều dòng, mỗi dòng `MANAGER` (quản lý trực tiếp), `DEPARTMENT_HEAD` (trưởng phòng của người làm đơn), `ROLE` (vai trò chức năng), `USER` (người cụ thể); cờ `required` cho QUORUM |
| `condition` | jsonb `{ field, op, value }` hoặc `{ all: [...] }` / `{ any: [...] }`; `field` là `totalAmount`, `departmentCode`, `urgency` hoặc `form.<key>`; `op` trong `= != > >= < <= in` |
| `returnTarget` | khi trả lại: `REQUESTER` hoặc `PREVIOUS_STEP` |
| `resumeFrom` | sau khi trình lại: `RETURNING_STEP` (mặc định) hoặc `FIRST_STEP` |
| `requiresSignature` | bước này phải ký (xác nhận lại mật khẩu, lưu hash nội dung; nếu đơn sinh văn bản thì ký số lên PDF) |
| `signerTitle` | chức danh in ở khối chữ ký: "TRƯỞNG PHÒNG", "KẾ TOÁN TRƯỞNG", "GIÁM ĐỐC" |
| `slaHours`, `escalateAfterHours` | hạn xử lý riêng của bước; quá hạn leo thang lên quản lý của người đang giữ lượt |

Loại đơn (`request_types`) thêm: danh sách đính kèm bắt buộc, độ khẩn mặc định, văn bản sinh ra khi duyệt xong (`outputDocumentKind`, ví dụ `GNP`, `TTr`, `QĐ`, `GĐNTT`) và có cần ký số không.

### 3.2 Lộ trình (route)

`buildRoute(steps, requestFacts)` là hàm thuần: trả về từng bước kèm `applies: boolean` và `reason` ("Bỏ qua: tổng tiền 20.000.000 ≤ 50.000.000"). Gọi khi người dùng đang soạn đơn (xem trước) và khi nộp (chụp vào snapshot). Bỏ qua tự động: bước mà người duyệt duy nhất là chính người làm đơn (đẩy lên quản lý của họ), và bước liền kề có cùng người duyệt đã duyệt ở bước trước (ghi `SKIPPED` với lý do "đã duyệt ở bước trước").

### 3.3 Trạng thái đơn

```
DRAFT ─submit─▶ IN_REVIEW ─bước cuối đạt─▶ APPROVED ─(có văn bản đầu ra)─▶ COMPLETED khi văn bản đã ban hành
  ▲  ▲             │ │ │ │
  │  └─withdraw────┘ │ │ └─reject─▶ REJECTED ─clone─▶ (đơn mới DRAFT, clonedFromId)
  │   (chưa ai duyệt)│ └─return(REQUESTER)─▶ RETURNED ─resubmit (vòng +1)─▶ IN_REVIEW tại bước đã trả hoặc bước 1
  │                  └─return(PREVIOUS_STEP)─▶ IN_REVIEW, mở lại bước trước
  └─────────────── cancel (kèm lý do) ─▶ CANCELLED
```

Tên trạng thái cũ `PENDING`, `NEEDS_INFO` được đổi bằng migration (giữ dữ liệu).

### 3.4 Trạng thái bước và lượt

Mỗi bước trong một vòng là `step_instances` (`PENDING` → `ACTIVE` → `APPROVED | REJECTED | RETURNED | SKIPPED`). Mỗi người được giao trong bước là một lượt `approvals` (`WAITING` → `APPROVED | REJECTED | RETURNED | CANCELLED | ESCALATED`). `evaluateStep(mode, quorum, votes)` là hàm thuần quyết định bước đã xong chưa:
- `ONE`, `ANY`: 1 đồng ý thì đạt; 1 từ chối thì từ chối.
- `ALL`: tất cả đồng ý thì đạt; 1 từ chối thì từ chối.
- `QUORUM`: số đồng ý ≥ quorum và mọi người `required` đã đồng ý thì đạt; số còn lại không thể đủ quorum thì từ chối.
- Bất kỳ ai trả lại thì bước `RETURNED`.
Bước đã quyết định thì các lượt `WAITING` còn lại chuyển `CANCELLED`.

### 3.5 Xin ý kiến và trao đổi

- **Xin ý kiến** (consult): người đang giữ lượt gửi câu hỏi cho một hoặc nhiều người bất kỳ; họ trả lời; không chặn luồng; ý kiến hiện trong dòng thời gian.
- **Bình luận** theo đơn, có thể đính kèm tệp, mọi người liên quan đều thấy.
- **Người theo dõi (CC)**: người làm đơn chọn người nhận thông báo mỗi khi đơn chuyển bước.

### 3.6 Vòng và phiên bản

`requests.round` tăng mỗi lần trình lại. Mỗi lần nộp hoặc trình lại lưu `request_revisions` (nội dung đầy đủ, hash SHA-256, lý do trả lại của vòng trước). Trang chi tiết có tab "Lịch sử chỉnh sửa" với diff giữa hai vòng (trường form, hạng mục, tệp).

### 3.7 Sửa lỗi phải làm cùng đợt

Các lỗi ở `docs/research/01-hien-trang.md` mục 6: dòng thời gian sai sau khi trình lại; người giữ nhiều bước liền nhau phải duyệt nhiều lần; khóa sửa bước duyệt khi còn đơn chờ (không cần vì mỗi đơn đã chụp snapshot); người làm đơn là người duy nhất giữ vai trò; hủy không cần lý do; thông báo gửi cả người được ủy quyền đã bị khóa; người bị thay sau khi điều chuyển không được báo; lượt kẹt khi người duyệt bị khóa nhưng có ủy quyền. Audit log ghi cả nộp, duyệt, từ chối, trả lại, hủy, ký.

## 4. Văn thư

### 4.1 Sổ và cấp số

- `document_registers`: sổ theo năm và hướng (`OUT` đi, `IN` đến), mã sổ, tên.
- Cấp số trong transaction bằng `UPDATE ... SET last_number = last_number + 1 RETURNING`, ràng buộc unique `(register_id, number)`. Số chạy từ 01 mỗi năm, số nhỏ hơn 10 thêm 0.
- Ký hiệu theo Phụ lục III NĐ 30: văn bản có tên loại `05/TTr-OMF`, `12/QĐ-OMF`, `03/GNP-OMF`; công văn `27/OMF-KT` kèm dòng `V/v ...`. Viết tắt cơ quan `OMF` cấu hình được.
- **Số chỉ cấp sau khi người có thẩm quyền đã ký.** Mã đơn nội bộ (`DN-2026-000123`) là hệ khác, không dùng sổ văn bản.

### 4.2 Văn bản đi

```
DRAFT ─trình─▶ REVIEWING (lãnh đạo đơn vị ký nháy nội dung) ─▶ FORMAT_CHECK (văn thư kiểm tra thể thức, ký nháy)
  ▲               │ trả lại                                       │ trả lại
  └───────────────┴───────────────────────────────────────────────┘
FORMAT_CHECK ─▶ SIGNING (người có thẩm quyền ký số; KT./TL./TUQ.) ─▶ SIGNED ─văn thư cấp số + ký số cơ quan─▶ ISSUED
ISSUED ─▶ RECALLED (thu hồi, có lý do)  │  ISSUED ─▶ bị thay thế bởi văn bản đính chính (liên kết)
```

- Mỗi lần sửa dự thảo tạo `document_versions` mới (bất biến). Có xin ý kiến song song như đơn.
- Phát hành nội bộ: chọn phòng ban/người nhận; mỗi nơi nhận tự có một văn bản đến trong sổ đến của mình.
- Loại văn bản: Công văn, Tờ trình, Quyết định, Thông báo, Giấy nghỉ phép, Giấy đề nghị thanh toán.

### 4.3 Văn bản đến

```
RECEIVED (văn thư vào sổ đến, số đến, cơ quan gửi, số ký hiệu gốc, ngày, trích yếu, tệp)
  ─trình─▶ DIRECTING (lãnh đạo ghi ý kiến chỉ đạo, giao CHỦ TRÌ 1 người/phòng, PHỐI HỢP n, ĐỂ BIẾT n, hạn xử lý)
  ─▶ PROCESSING (chủ trì xử lý; phối hợp gửi ý kiến; chủ trì có thể trả lại lãnh đạo hoặc chuyển người khác)
  ─▶ DONE (kết thúc, có thể kèm văn bản đi trả lời, liên kết hai chiều)
```

Báo cáo tình hình giải quyết: đúng hạn, quá hạn, đang xử lý.

### 4.4 Sinh văn bản từ đơn đã duyệt

Khi đơn có `outputDocumentKind` được duyệt bước cuối: hệ thống tạo văn bản đi ở trạng thái `SIGNING` từ mẫu của loại đơn (nội dung lấy từ đơn), người ký là người duyệt bước cuối, các bước có `requiresSignature` của đơn đã ký số lên PDF phiếu đề nghị theo thứ tự. Khi văn bản ban hành, đơn chuyển `COMPLETED`.

### 4.5 Mẫu in và PDF

- PDF sinh ở server bằng `@cantoo/pdf-lib` + `@cantoo/fontkit`, font Tinos (tương thích Times New Roman, SIL OFL), A4, lề trên/dưới 20 mm, trái 30 mm, phải 15 mm.
- Thể thức theo NĐ 30 Phụ lục I (đặc tả chi tiết ở `docs/research/03-nghiep-vu-van-thu-viet-nam.md` mục 5.4): Quốc hiệu, tiêu ngữ, tên cơ quan, số ký hiệu, địa danh ngày tháng, tên loại và trích yếu, nội dung, nơi nhận, khối chữ ký (KT./TL./TUQ.), độ khẩn.
- Phiếu đề nghị (thanh toán, tạm ứng, mua sắm): bảng thông tin, số tiền bằng số và bằng chữ, chứng từ kèm theo, bảng chữ ký ngang theo từng bước duyệt.
- Chân trang mỗi bản in: "In từ OmniFlow lúc … bởi …" và QR dẫn đến `/verify/[code]`.
- In = mở PDF inline trong trình duyệt (route `GET /api/documents/[id]/pdf`), không dùng `window.print()` của trang web.

## 5. Ký số

- **CA nội bộ** "OmniFlow Root CA": khóa riêng nằm ngoài DB (file hoặc env), cấp chứng thư X.509 cho từng người dùng và một chứng thư tổ chức (vai trò con dấu).
- **Chứng thư người dùng**: người dùng tự kích hoạt bằng mã PIN (6–8 số); khóa riêng PKCS#8 mã hóa bằng PIN, lưu DB. Thu hồi được (admin). Ảnh chữ ký PNG người dùng tự tải lên trong hồ sơ.
- **Ký**: PAdES (`ETSI.CAdES.detached`), mỗi chữ ký là một lần cập nhật nối thêm (incremental), hình thể hiện chữ ký nằm trong widget appearance (không vẽ lên trang sau khi đã có chữ ký). Đặt chữ ký vào ô tương ứng của khối chữ ký đã chừa sẵn khi sinh PDF.
- **Ký mọi loại tệp thật**: PDF tải lên được ký giữ nguyên chữ ký có sẵn; Word (.doc, .docx, .odt, .rtf) được chuyển sang PDF bằng LibreOffice ở server rồi ký (văn bản điện tử ký số dùng định dạng PDF); ảnh được đặt vào trang A4. Tệp gốc và SHA-256 của nó được lưu, liên kết với bản PDF đã ký. Người ký chọn trang và kéo ô chữ ký trên bản xem trước.
- **Trình ký tài liệu**: bất kỳ ai tải tệp lên, chọn người ký theo thứ tự (có thể có nhóm ký song song), tùy chọn đóng dấu cơ quan ở cuối. Người ký từ chối thì phải ghi lý do và tài liệu quay về người gửi để sửa, tải phiên bản mới và trình lại. Ví dụ: đơn nghỉ phép do chính người làm đơn ký trước, rồi đến quản lý.
- **Người chịu trách nhiệm**: trước khi ký, người ký phải xem đúng bản PDF sẽ được ký và mã SHA-256 của nó, tích "Tôi đã đọc toàn bộ nội dung và chịu trách nhiệm trước pháp luật về văn bản này", rồi nhập PIN. Hệ thống lưu người ký, thời điểm, IP, trình duyệt, hash trước và sau khi ký, lời xác nhận, số serial chứng thư. Bản đã ký là bất biến; muốn sửa thì phải tạo phiên bản mới và ký lại.
- **Người đại diện theo pháp luật và ủy quyền**: chữ ký số của cơ quan (thay con dấu) chỉ người đại diện theo pháp luật (admin cấu hình, ví dụ Giám đốc) hoặc người có văn bản ủy quyền còn hiệu lực mới được dùng. Ký TUQ. phải dẫn chiếu một văn bản ủy quyền; ký KT. dành cho cấp phó theo chức vụ. Bảng ủy quyền ký ghi người ủy quyền, người được ủy quyền, phạm vi, thời hạn, số văn bản ủy quyền và tệp scan, thu hồi được. Trang xác minh và hình thể hiện chữ ký đều hiện các thông tin này.
- **Người làm đơn ký đơn của mình**: loại đơn có cờ "người làm đơn phải ký" (nghỉ phép, tạm ứng, đề nghị thanh toán). Khi nộp, người làm đơn cam đoan nội dung đúng sự thật, xác nhận lại mật khẩu và ký lên PDF của đơn.
- **Nhà cung cấp**: interface `SigningProvider { certificateChain(); signDigest(digest) }`. Bản demo dùng `InternalCaProvider`; VNPT SmartCA / Viettel MySign (ký hash từ xa) cắm vào sau.
- **Xác minh**: kiểm tra từng chữ ký (hash khớp, chuỗi chứng thư về Root CA, chứng thư chưa thu hồi) và chữ ký cuối phủ toàn bộ tệp. Trang công khai `/verify/[code]` hiện thông tin văn bản, danh sách chữ ký và kết quả; cho phép tải lên một PDF để kiểm tra.
- **Giới hạn pháp lý** (ghi rõ trong báo cáo đồ án): chữ ký từ CA nội bộ là chữ ký điện tử chuyên dùng theo Luật GDĐT 2023, dùng nội bộ; chưa tương đương chữ ký tay hay con dấu (cần CA công cộng được cấp phép). Bản demo không có HSM, OCSP, TSA.

Thư viện đã chạy thử thành công (PoC ở `docs/research/04-ky-so-va-pdf.md`): `@cantoo/pdf-lib@2.11.1`, `@cantoo/fontkit@2.0.12`, `@signpdf/signpdf@4.1.0`, `@signpdf/utils@4.1.0`, `pkijs@4.0.1`, `asn1js@4.1.0`, `node-forge@1.4.5`. Không dùng `@signpdf/placeholder-pdf-lib` (ghi đè tệp, phá chữ ký trước).

## 6. Tiền và tài chính

Mọi thứ đụng đến tiền phải đúng tuyệt đối, kiểm tra được và không sửa lén được.

### 6.1 Biểu diễn tiền

- Đơn vị duy nhất là **đồng Việt Nam, số nguyên**. DB dùng `numeric(18,0)`. Code dùng `bigint` hoặc chuỗi số, **không bao giờ dùng số thực JS** để cộng, nhân hay so sánh tiền. Một thư viện `money.lib.ts` duy nhất: parse, cộng, nhân với số lượng có phần thập phân (làm tròn nửa lên đến đồng), định dạng `12.500.000 đ`, **đọc số tiền bằng chữ** ("Mười hai triệu năm trăm nghìn đồng chẵn"), có test bảng.
- Trường kiểu tiền trong form động là kiểu riêng `money`, không phải `number`.
- Mọi tổng tiền đều tính lại ở server và lưu kèm; client chỉ hiển thị.

### 6.2 Hạng mục, thuế, hóa đơn

- Hạng mục: số lượng, đơn giá trước thuế, thuế suất (`0`, `5`, `8`, `10`, `KCT`), tiền trước thuế, tiền thuế (làm tròn theo từng dòng), tiền sau thuế. Tổng đơn = tổng tiền sau thuế. DB có ràng buộc `check` cho từng công thức.
- Hóa đơn GTGT gắn vào đơn: ký hiệu, số hóa đơn, ngày, MST và tên bên bán, tiền trước thuế, tiền thuế, tệp. **Chống trùng**: `unique (seller_tax_code, invoice_symbol, invoice_number)` trên các đơn chưa hủy hoặc bị từ chối; nộp trùng thì báo đơn nào đã dùng hóa đơn đó. Tổng hóa đơn phải khớp tổng đơn thanh toán (lệch thì chặn nộp).

### 6.3 Hạn mức phê duyệt

- Bảng hạn mức theo vai trò/chức danh: Trưởng phòng ≤ 20 triệu, CFO ≤ 200 triệu, CEO không giới hạn (cấu hình được).
- Lộ trình tự thêm cấp trên cho đến khi gặp người có hạn mức ≥ tổng tiền; bước nào bị thêm hiện lý do "vượt hạn mức của Trưởng phòng".
- Khi bấm duyệt bước cuối, server kiểm lại: người duyệt (kể cả duyệt thay theo ủy quyền, tính theo hạn mức **người ủy quyền**) phải có hạn mức đủ.

### 6.4 Ngân sách

- Ngân sách theo **phòng ban × năm × khoản mục chi** (công tác phí, mua sắm thiết bị, văn phòng phẩm, tiếp khách, đào tạo...). Loại đơn khai báo khoản mục.
- Dòng sổ ngân sách bất biến: `RESERVE` khi nộp đơn (giữ chỗ), `RELEASE` khi đơn bị từ chối, hủy hoặc duyệt giảm, `CONSUME` khi chi tiền. Số khả dụng = dự toán − giữ chỗ − đã chi. Ghi bằng khóa dòng ngân sách trong cùng transaction.
- Vượt ngân sách: chặn nộp, trừ khi loại đơn cho phép "vượt ngân sách cần CEO duyệt" (lộ trình tự thêm bước CEO, lý do "vượt ngân sách").
- Báo cáo: dự toán, đã giữ, đã chi, còn lại theo phòng ban và khoản mục.

### 6.5 Duyệt giảm

Người duyệt được **giảm** số lượng hoặc đơn giá từng dòng (không được tăng), bắt buộc ghi lý do. Lưu số đề nghị và số được duyệt riêng; các bước sau và việc chi tiền dùng số được duyệt; phần chênh được trả lại ngân sách.

### 6.6 Tạm ứng và hoàn ứng

- Đơn **tạm ứng**: số tiền, mục đích, hạn hoàn ứng. Một người không được có quá N khoản tạm ứng chưa quyết toán (cấu hình), quá hạn thì không được tạm ứng tiếp.
- Đơn **thanh toán hoàn ứng** liên kết khoản tạm ứng: kê chi phí thực tế và hóa đơn. Chênh lệch dương: công ty chi bù; âm: nhân viên nộp lại; bằng 0: tất toán. Kế toán xác nhận đã thu hoặc đã chi phần chênh.
- Báo cáo tạm ứng chưa quyết toán, quá hạn.

### 6.7 Chi tiền

- Sau khi đơn tiền được duyệt, đơn vào **hàng chờ chi** của Kế toán. Kế toán lập **phiếu chi** (tiền mặt) hoặc **ủy nhiệm chi** (chuyển khoản: ngân hàng, số tài khoản, tên người thụ hưởng), có số phiếu theo sổ riêng.
- Tổng đã chi của một đơn **không vượt** số được duyệt (DB check + khóa dòng). Hỗ trợ chi nhiều lần. Trạng thái chi: `UNPAID`, `PARTIALLY_PAID`, `PAID`.
- **Tách nhiệm vụ**: người làm đơn, người duyệt và người lập phiếu chi phải khác nhau; phiếu chi phải có Kế toán trưởng (hoặc CFO) duyệt trước khi xác nhận đã chi. Xác nhận chi yêu cầu nhập lại mật khẩu.
- Phiếu chi in theo mẫu 02-TT của chế độ kế toán đang áp dụng (cấu hình: Thông tư 99/2025/TT-BTC, hiệu lực từ 01/01/2026 thay Thông tư 200/2014; hoặc Thông tư 133/2016 cho doanh nghiệp nhỏ và vừa), có số tiền bằng chữ và đủ 5 ô ký: giám đốc hoặc người được ủy quyền, kế toán trưởng, người lập, thủ quỹ, người nhận tiền. Phiếu ghi định khoản Nợ/Có theo danh mục tài khoản của chế độ đó (mặc định theo nghiệp vụ, kế toán sửa được đến trước chữ ký đầu tiên). Kế toán trưởng và giám đốc ký bằng PIN chứng thư số như ký văn bản; người chưa có chứng thư số xác nhận bằng mật khẩu và phiếu ghi rõ cách xác nhận.
- Đơn đã duyệt bị khóa số tiền; muốn đổi phải làm đơn điều chỉnh (liên kết đơn gốc, đơn gốc bị thay thế, ngân sách điều chỉnh theo).

### 6.8 Kiểm soát và đối soát

- Mọi sự kiện tiền (giữ ngân sách, duyệt giảm, lập phiếu, xác nhận chi, hủy phiếu) ghi audit log kèm người, thời điểm, giá trị trước và sau.
- Phiếu chi đã xác nhận không xóa, không sửa; sai thì lập phiếu hủy (bút toán đảo) có lý do.
- Báo cáo đối soát: tổng đã duyệt, đã chi, còn phải chi theo kỳ; danh sách lệch.

### 6.9 Tuân thủ pháp luật

Nghiên cứu đầy đủ, bảng 38 yêu cầu và các điểm chưa xác nhận từ văn bản gốc: `docs/research/05-phap-ly-tai-chinh.md`. Bảng yêu cầu đã cài đặt (căn cứ → cách hệ thống thực thi → nơi trong code): `docs/PHAP-LY-TAI-CHINH.md`. Nguyên tắc:

- Văn bản đang hiệu lực (12/2026): Luật Kế toán 88/2015 (sửa bởi Luật 56/2024), Thông tư 99/2025/TT-BTC hoặc 133/2016, NĐ 174/2016 (lưu trữ), hóa đơn theo NĐ 254/2026 và TT 91/2026, Luật Thuế GTGT 48/2024 và NĐ 181/2025, NĐ 320/2025 (thuế TNDN), NĐ 253/2026 (thuế TNCN), Luật GDĐT 2023, Luật Bảo vệ dữ liệu cá nhân 91/2025 và NĐ 356/2025.
- Mọi ngưỡng và thuế suất là **cấu hình có căn cứ pháp lý và thời gian hiệu lực**, không viết cứng: chi từ 5.000.000 đ (gồm VAT) phải không dùng tiền mặt để được khấu trừ VAT và tính vào chi phí được trừ; thuế suất 8% chỉ đến 31/12/2026; khấu trừ 10% TNCN cá nhân vãng lai từ 5.000.000 đ/lần.
- Chứng từ đã ký không sửa, không xóa; sai thì hủy có lý do và lập chứng từ thay thế hoặc bút toán đảo (Luật Kế toán Điều 13, 18, 27). Lưu phiếu chi, hóa đơn 10 năm; không tự động xóa.
- Chỉ được chi khi đã có chữ ký người duyệt chi **và** kế toán trưởng (Luật Kế toán Điều 19.3). Ký thay phải có văn bản ủy quyền còn hiệu lực, đúng phạm vi và hạn mức.
- Số tài khoản ngân hàng, số định danh là dữ liệu cá nhân nhạy cảm: mã hóa khi lưu, che khi hiển thị, giới hạn vai trò được xem, ghi log truy cập, có ghi nhận đồng ý.
- Điểm nào chưa xác nhận được từ văn bản gốc thì để cấu hình và hiện nhãn "cần xác nhận" trong trang cài đặt.

## 7. Kịch bản demo

1. Nhân viên IT soạn đề nghị mua sắm 80 triệu: thấy trước lộ trình Trưởng phòng → Kế toán (nhóm) → CFO → CEO (vì > 50 triệu). Đơn 20 triệu: bước CEO hiện "Bỏ qua".
2. Kế toán trả lại "thiếu báo giá"; nhân viên sửa, trình lại vòng 2; kế toán thấy diff; luồng tiếp tục ngay tại bước Kế toán.
3. Tờ trình tuyển dụng duyệt biểu quyết 2/3 (Trưởng phòng IT, CFO, CEO).
4. Phó phòng duyệt thay Trưởng phòng nhờ ủy quyền; bản in ghi "TUQ. TRƯỞNG PHÒNG".
5. CEO ký số bước cuối → hệ thống sinh Quyết định, văn thư cấp số `01/QĐ-OMF`, ký số cơ quan, phát hành; PDF mở trong Adobe/Foxit hiện 2 chữ ký hợp lệ.
6. Quét QR → `/verify` báo toàn vẹn; sửa 1 byte trong tệp → báo đã bị thay đổi.
7. Văn thư vào sổ một công văn đến, giám đốc bút phê giao phòng Kế toán chủ trì, IT phối hợp, hạn 3 ngày; kế toán soạn công văn trả lời.
8. Quá hạn bước → leo thang lên cấp trên, có thông báo.
9. Đề nghị thanh toán 35 triệu vượt hạn mức Trưởng phòng (20 triệu) → lộ trình tự thêm CFO; CFO duyệt giảm một dòng còn 30 triệu, ghi lý do; ngân sách phòng IT trả lại 5 triệu giữ chỗ.
10. Nộp lại một hóa đơn đã dùng ở đơn khác → bị chặn, chỉ ra đơn đã dùng.
11. Tạm ứng 10 triệu đi công tác → hoàn ứng 12 triệu kèm hóa đơn → kế toán chi bù 2 triệu; khoản tạm ứng tất toán.
12. Kế toán lập phiếu chi, Kế toán trưởng duyệt, xác nhận đã chi → in phiếu chi mẫu 02-TT có số tiền bằng chữ; thử chi vượt số được duyệt → bị chặn.

## 8. Đối chiếu Phụ lục VI NĐ 30/2020

| Yêu cầu | Đáp ứng |
|---|---|
| Tự cấp số, ký hiệu theo sổ | 4.1 |
| Lưu các dự thảo, ý kiến | 3.6, 4.2 |
| Chuyển lại dự thảo để sửa | 3.3, 4.2 |
| Ký số, xác thực chữ ký | 5 |
| Đánh dấu bản in từ hệ thống | 4.5 |
| Văn bản đến: đăng ký, phân phối, theo dõi giải quyết | 4.3 |
| Thu hồi văn bản | 4.2 |
| Sổ đăng ký đi/đến, báo cáo tình hình giải quyết | 4.1, 4.3 |
