# Rà soát 2 — Nghiệp vụ phê duyệt/văn bản trong các hệ thống OSS & đề xuất nâng cấp OmniFlow

Ngày: 18/12/2026. Phạm vi: nghiên cứu web (không sửa code). Mục tiêu: cho OmniFlow một mô hình nghiệp vụ "luồng trình duyệt & ban hành văn bản" thật, không phải "tạo task rồi tick done".

---

## 0. OmniFlow hiện có gì (đọc từ `src/modules/*/*.schema.ts`)

| Có rồi | Thiếu (so với OSS & quy định VN) |
|---|---|
| `request_types` + `approval_steps` (thứ tự tuyến tính, người duyệt = `MANAGER` hoặc `ROLE`) | Không có **điều kiện rẽ nhánh** (theo số tiền, phòng ban), không **song song / đồng thuận N/M** |
| `requests.status`: DRAFT, PENDING, NEEDS_INFO, APPROVED, REJECTED, CANCELLED | Không có **trả về bước trước**, không phân biệt "yêu cầu bổ sung" vs "trả lại để soạn lại" theo bước |
| `request_revisions` (snapshot mỗi lần nộp lại) | Không có **so sánh phiên bản (diff)** hiển thị cho người duyệt, không **khóa nội dung đã duyệt** |
| `approvals` (1 dòng WAITING/đơn), `delegations` (ủy quyền), SLA `dueAt`, `remindedAt` | Không **leo thang (escalation)** tự động khi quá hạn, chỉ nhắc |
| Mã đơn `code` theo năm (`request_counters`) | Không có **sổ đăng ký văn bản / số–ký hiệu** theo loại văn bản (kiểu "15/2026/QĐ-OF") |
| `audit` log, notifications | Không có **in ấn / xuất PDF theo mẫu**, không **chữ ký (ảnh/số)**, không **hash toàn vẹn**, không **chứng nhận hoàn tất (audit certificate)** |
| — | Không có **sơ đồ luồng** hiển thị "đơn đang ở đâu, sẽ đi đâu" |

→ Đúng như nhận xét của giảng viên: hiện tại là "một hàng đợi task tuần tự". Thứ thiếu là **định nghĩa luồng có điều kiện**, **vòng đời văn bản** (soạn → duyệt → ký → cấp số → ban hành → lưu), và **bằng chứng pháp lý** (bản in, chữ ký, hash, nhật ký).

---

## 1. ERPNext / Frappe — Workflow, DocStatus, Amend, Print Format

Nguồn: https://docs.frappe.io/erpnext/user/manual/en/workflows · schema thực tế: https://raw.githubusercontent.com/frappe/frappe/develop/frappe/workflow/doctype/workflow_transition/workflow_transition.json , https://raw.githubusercontent.com/frappe/frappe/develop/frappe/workflow/doctype/workflow_document_state/workflow_document_state.json · Docstatus: https://docs.frappe.io/framework/doctypes/docstatus · Amend: https://docs.frappe.io/erpnext/cancel-delete-or-change-sales-documents · Authorization Rule: https://docs.frappe.io/erpnext/user/manual/en/authorization-rule · Print: https://docs.frappe.io/framework/user/en/printing/print-settings , https://docs.frappe.io/erpnext/user/manual/en/print-format

**Mô hình định nghĩa luồng = máy trạng thái (state machine) khai báo:**
- `Workflow Document State`: `state`, `doc_status` (0 = Nháp, 1 = Đã trình/khóa, 2 = Hủy), `update_field/update_value` (khi vào state thì set field), `allow_edit` ("Only Allow Edit For" — **chỉ role này được sửa tài liệu ở state này**), `message`, `next_action_email_template`, `is_optional_state` (Rejected/Cancelled — không sinh action), `send_email`.
- `Workflow Transition`: `state` → `action` → `next_state`, `allowed` (role được bấm), `allow_self_approval` (cấm người tạo tự duyệt), `condition` (biểu thức trên `doc`, vd `doc.grand_total <= 100000`), `send_email_to_creator`.
- Rẽ nhánh theo số tiền = **2 transition cùng state + action, khác condition** (vd ≤100tr → "Approved", >100tr → "Chờ CEO").
- `Authorization Rule`: chặn submit nếu `grand_total` > ngưỡng của role — cách đơn giản để làm **hạn mức phê duyệt** theo role.

**Trả lại / sửa đổi / phiên bản:**
- Trả lại = 1 transition bình thường về state trước (vd "Pending CFO" --Reject--> "Draft"). Không có khái niệm đặc biệt; *được trả về đâu là do người thiết kế luồng chọn*.
- Tài liệu đã submit (docstatus=1) **bất biến**. Muốn sửa: **Cancel** (docstatus=2) → **Amend** tạo bản mới `amended_from` = bản cũ, tên `SINV-00003-1`, `-2`… → chuỗi phiên bản có truy vết. Đây là ý tưởng "viết lại, nộp lại đến khi được" theo kiểu chuẩn mực kế toán.

**In ấn:** Print Format (builder kéo thả hoặc HTML/Jinja), Letter Head (tiêu đề/chân trang công ty), PDF qua wkhtmltopdf/Chrome. Cấu hình `Allow Print for Draft`, `Allow Print for Cancelled` — bản nháp/hủy in kèm watermark "DRAFT"/"CANCELLED".

**Bài học cho OmniFlow:** transition có `condition` + `allowed role` + cấm tự duyệt; state có "ai được sửa"; bản đã duyệt bất biến, sửa = tạo phiên bản mới có liên kết; in theo mẫu kèm watermark trạng thái.

---

## 2. Odoo — Approvals & Sign

Nguồn: https://www.odoo.com/documentation/18.0/applications/hr/approvals.html · forum về Minimum Approval: https://www.odoo.com/forum/help-1/odoo-approval-request-all-approvers-to-approve-190818 · Sign: https://www.odoo.com/documentation/18.0/applications/productivity/sign.html , https://www.odoo.com/documentation/16.0/applications/productivity/sign.html

**Approvals (approval.category):**
- Mỗi **loại phê duyệt** cấu hình trường nào *Required / Optional / None* (Document, Contact, Date, Period, Quantity, Amount, Reference, Location, Products…). OmniFlow đã có `formSchema` tương đương.
- **Approvers list**: nhiều người, mỗi người có cờ `Required`; **Minimum Approval** = số phiếu tối thiểu (quorum N/M); tùy chọn **"Approver sequence"** (duyệt lần lượt theo thứ tự) hoặc song song; **Employee's Manager**: không / là approver / là approver bắt buộc.
- Trạng thái đơn: To Submit → Submitted → Approved / Refused / Cancelled. Trạng thái người duyệt: New → To Approve → Approved/Refused. **Withdraw** đưa đơn đã quyết về Submitted.
- Ghi chú: các module bên thứ 3 (vd `xf_approval_route_base`, https://apps.odoo.com/apps/modules/18.0/xf_approval_route_base/) bổ sung "route" nhiều bước có điều kiện — chứng tỏ bản core chỉ là "1 bước nhiều người + quorum".

**Sign:**
- **Role** cho từng trường ký (Customer, Employee, Manager…), mỗi trường gán vào vị trí trên PDF.
- **Signing order**: bật "Specify signing order"; người sau chỉ nhận thông báo khi người trước xong.
- **Hash mỗi lần ký** ("unique digital signature of the operation") để bảo đảm toàn vẹn & không chối bỏ; lưu metadata IP; khung bảo mật hiển thị đầu chuỗi hash trên chữ ký.

**Bài học:** mỗi bước có thể là **nhóm người duyệt với quorum** (all / any / N); "Required approver" (phiếu của người đó bắt buộc). Chữ ký = trường có vị trí + role + thứ tự + hash từng lần ký.

---

## 3. BPMN engines — Camunda / Flowable / Alfresco (Activiti)

Nguồn: Flowable multi-instance: https://documentation.flowable.com/latest/model/expert/multi-instance · https://forum.flowable.org/t/parallel-tasks-finished-by-minimal-approval-count/295 · Camunda task markers: https://docs.camunda.org/manual/reference/bpmn20/tasks/task-markers/ · Timer nhắc + leo thang: https://forum.camunda.io/t/email-reminders-using-two-boundary-event-timers/8430 · Alfresco review types: https://connect.hyland.com/t5/alfresco-archive/what-s-the-difference-between-alfresco-5-pre-defined-processes/m-p/302033 , https://connect.hyland.com/t5/alfresco-archive/solved-parallel-workflow-required-percentage-parameter/td-p/231293

Khái niệm đáng lấy (bỏ phần engine):
- **User Task** có `assignee` (1 người) hoặc `candidateUsers/candidateGroups` (pool — ai **claim** trước thì làm; Alfresco gọi là *Pooled Review*). OmniFlow đang có dạng pool qua `approverRole` = "ai duyệt trước thì nhận".
- **Exclusive gateway** (XOR): chọn 1 nhánh theo điều kiện → rẽ theo số tiền/phòng ban.
- **Parallel gateway** (AND): tách nhánh chạy đồng thời rồi hợp lại (vd Kế toán và IT cùng xem xét).
- **Multi-instance user task**: tạo N task cho N người; `isSequential` (lần lượt) hoặc song song; `completionCondition` dùng `nrOfInstances`, `nrOfCompletedInstances`, `nrOfActiveInstances` — ví dụ:
  - Tất cả đồng ý: `nrOfCompletedInstances == nrOfInstances`
  - Bất kỳ ai: `nrOfCompletedInstances >= 1`
  - Đa số / tỷ lệ: `nrOfCompletedInstances/nrOfInstances >= 0.6` (Alfresco: `requiredApprovePercent`)
  - Từ chối nhanh: `status=='reject' || nrOfCompletedInstances==nrOfInstances`
- **Boundary timer event** trên user task: timer *non-interrupting* lặp (`R3/PT10M`) để **nhắc**, timer *interrupting* để **leo thang** (chuyển cho cấp trên / tự hủy). `dueDate` của task.
- **Mô hình hóa trực quan**: luồng là đồ thị, khi chạy tô màu node đang active → "đơn đang ở đâu, đi đâu tiếp".

**Bài học:** không cần nhúng engine BPMN. Chỉ cần 4 khái niệm: (1) bước có *chế độ duyệt* `SEQUENTIAL | ALL | ANY | QUORUM(n)`; (2) *điều kiện bỏ qua/áp dụng bước* (thay cho XOR gateway); (3) *timer nhắc + leo thang*; (4) *sơ đồ luồng có tô trạng thái*.

---

## 4. Ký số mã nguồn mở — Documenso / DocuSeal / OpenSign

Nguồn: https://docs.documenso.com/docs/concepts/signing-workflow · https://mintlify.com/documenso/documenso/concepts/signing-certificates · https://documenso.com/changelog · https://github.com/docusealco/docuseal · https://www.docuseal.com/faq/what-is-the-certificate-of-signature-audit-log · https://www.docuseal.com/resources/set-signing-order · OpenSign: https://alternativeto.net/software/opensign/about

- **Documenso**: vòng đời Draft → Pending → Completed. Vai trò người nhận: **Signer, Approver (duyệt, chữ ký tùy chọn), Viewer (xác nhận đã xem), Assistant (điền sẵn), CC (nhận bản sau cùng)**. **Signing order**: Parallel (mặc định) hoặc Sequential (vị trí 1,2,3…; nhiều người cùng vị trí ký song song — "recipient groups" v2.20). Khi hoàn tất: tạo **signing certificate** + **audit log** nối vào PDF, rồi **seal** PDF bằng chứng thư X.509 → mọi sửa đổi sau đó bị phát hiện.
- **DocuSeal**: nhiều submitter / tài liệu, 12 loại field (Signature, Date, File, Checkbox…), builder kéo thả vị trí trường trên PDF, "Automatic PDF eSignature", **"PDF signature verification"**. **Certificate of Signature (Audit Log)**: ID envelope, email các bên, timestamp các sự kiện *sent, opened, clicked, viewed, started, signed, declined, delegated, completed*, IP, session, user agent, timezone, kết quả xác thực.
- **OpenSign**: tương tự — audit trail có IP, completion certificate tạo khi tất cả đã ký.

**Bài học:** "chữ ký" trong hệ thống nội bộ tối thiểu gồm: (a) vị trí ký trên bản in theo thứ tự; (b) ảnh chữ ký tay đã đăng ký của người dùng hoặc khối "Đã ký điện tử bởi … lúc … mã xác thực …"; (c) **SHA-256 của nội dung tại thời điểm ký**; (d) **trang chứng nhận hoàn tất** liệt kê toàn bộ sự kiện; (e) tùy chọn: ký PAdES bằng chứng thư (Documenso dùng `@signpdf`/X.509) — để mức "nâng cao".

---

## 5. Nghiệp vụ văn thư Việt Nam — Nghị định 30/2020/NĐ-CP (bắt buộc tham khảo cho "công văn")

Nguồn: https://caselaw.vn/van-ban-phap-luat/351088-nghi-dinh-so-30-2020-nd-cp-ngay-05-03-2020-cua-chinh-phu-ve-cong-tac-van-thu · https://thuvienphapluat.vn/van-ban/bo-may-hanh-chinh/Nghi-dinh-30-2020-ND-CP-cong-tac-van-thu-436532.aspx · Chữ ký điện tử: Nghị định 23/2025/NĐ-CP (hiệu lực 10/4/2025) https://thuvienphapluat.vn/van-ban/thue-phi-le-phi/decree-23-2025-nd-cp-digital-signatures-and-trust-services-649650.aspx , Luật Giao dịch điện tử 2023 (Điều 22).

Không tìm thấy e-office tiếng Việt mã nguồn mở đáng kể trên GitHub (các sản phẩm VNPT iOffice, BeOffice… đều đóng; Odumi dựa trên Odoo; một sandbox Drupal https://drupal.org/sandbox/nam999/2064769). Nhưng **quy trình của chúng đều chuẩn theo NĐ 30/2020** — đây là "nghiệp vụ doanh nghiệp/chính phủ" giảng viên muốn thấy:

**Văn bản đi (Điều 10–19):**
1. **Soạn thảo** (Đ10): người đứng đầu giao đơn vị/cá nhân chủ trì; xác định *tên loại, nội dung, độ mật, độ khẩn*; bản thảo đưa lên Hệ thống; cần sửa thì người có thẩm quyền **ghi ý kiến và chuyển lại** qua lãnh đạo đơn vị.
2. **Duyệt bản thảo** (Đ11): người có thẩm quyền ký duyệt; đã duyệt mà sửa thì **phải trình lại**.
3. **Kiểm tra** (Đ12): trưởng đơn vị soạn chịu trách nhiệm nội dung; người được giao (văn thư/pháp chế) **kiểm tra thể thức** → đây chính là "bước kiểm tra" trước ký.
4. **Ký ban hành** (Đ13): ký trực tiếp, **KT. (ký thay)**, **TL. (thừa lệnh)**, **TUQ. (thừa ủy quyền — bằng văn bản, có thời hạn, không ủy quyền lại)**. Văn bản điện tử **ký số**, vị trí & hình ảnh chữ ký số theo Phụ lục I.
5. **Cấp số, thời gian ban hành** (Đ15): số liên tiếp **01/01 → 31/12, duy nhất trong năm**; văn bản giấy cấp số **sau khi có chữ ký**; điện tử do Hệ thống cấp.
6. **Đăng ký văn bản đi** (Đ16): sổ đăng ký (Phụ lục IV) hoặc trên Hệ thống — **in ra theo mẫu sổ**.
7. **Ký số/đóng dấu của cơ quan** (Đ17), **phát hành trong ngày**, **thu hồi/đính chính/thay thế** (Đ18), **lưu bản gốc** (Đ19).

**Văn bản đến (Đ20–24):** tiếp nhận (kiểm tra xác thực, toàn vẹn) → **đăng ký số đến** (liên tiếp trong năm) → **trình** lãnh đạo trong ngày → lãnh đạo **ghi ý kiến chỉ đạo/bút phê** ("Chuyển …") → **giao đơn vị chủ trì + phối hợp + hạn xử lý** → giải quyết, theo dõi, đôn đốc.

**Thể thức (Đ8):** quốc hiệu–tiêu ngữ; tên cơ quan; **số, ký hiệu**; địa danh, ngày; **tên loại + trích yếu**; nội dung; **chức vụ, họ tên, chữ ký**; dấu/chữ ký số cơ quan; **nơi nhận**. Bổ sung: độ mật, độ khẩn, ký hiệu người soạn & số bản.

**Bài học (quan trọng nhất cho bài thuyết trình):** một đơn sau khi duyệt xong **phải ra một văn bản có số–ký hiệu, có thể in theo thể thức, có chữ ký (KT./TUQ.), có sổ đăng ký** — đó là thứ phân biệt hệ thống trình duyệt với todo app.

---

## 6. Thư viện JS/TS liên quan

- Không có thư viện "approval engine" TS trưởng thành. Ứng viên: XState (state machine), `flowyd` (https://github.com/zihung20/flowyd, máy trạng thái typed + Zod), TanStack Workflow (durable), `react-workflow-template` (https://github.com/cevheri/react-workflow-template — Next.js, chỉ 1 cấp). Go: `theopenlane/core` có sequential + quorum.
- **Khuyến nghị: không thêm dependency engine.** Định nghĩa luồng lưu trong DB (bảng `approval_steps` mở rộng) + 1 hàm thuần `advance(request, decision)` có unit test. Đủ cho đồ án, dễ giải thích.
- In/PDF: dùng **trang HTML in được + CSS `@media print`** (`window.print()` → "Lưu PDF") là rẻ nhất; nếu cần file PDF server-side thì `pdf-lib` (ghép trang, chèn ảnh chữ ký, metadata) hoặc `@react-pdf/renderer`. Hash: `node:crypto` `createHash('sha256')`. Ký PAdES thật (nâng cao): `@signpdf/signpdf` + chứng thư P12 tự ký.

---

## 7. Bảng so sánh tổng hợp

| Khía cạnh | Frappe | Odoo | BPMN (Flowable/Camunda/Alfresco) | Documenso/DocuSeal | NĐ 30/2020 | **OmniFlow nên có** |
|---|---|---|---|---|---|---|
| Định nghĩa luồng | State + Transition (role, condition) | Category + approvers list | Đồ thị BPMN | Recipients + order | Soạn→duyệt→kiểm tra→ký→số→phát hành→lưu | Bước có thứ tự + điều kiện + chế độ duyệt |
| Tuần tự / song song | Theo state | Sequence on/off | Sequential/parallel MI, AND gateway | Sequential/parallel, nhóm cùng vị trí | Chủ trì + phối hợp | `mode`: SEQUENTIAL/ALL/ANY/QUORUM |
| Quorum | — (tự thiết kế) | Minimum Approval, Required | completionCondition, % | — | — | `quorum` + `required` |
| Điều kiện | `condition` theo doc | — | XOR gateway | — | Thẩm quyền theo lĩnh vực | `condition` JSON (amount, department, field) |
| Trả lại | Transition về state bất kỳ | Withdraw/Refuse | Flow về task trước | Decline | "Ghi ý kiến, chuyển lại" | `RETURN_TO_REQUESTER` / `RETURN_TO_PREVIOUS` |
| Phiên bản | Cancel+Amend `-1,-2`, bất biến sau submit | — | — | Seal → bất biến | Duyệt xong sửa phải trình lại | Revision + diff + khóa sau duyệt + "Điều chỉnh" tạo bản mới |
| Ủy quyền / leo thang | Assign | — | Timer boundary | Delegated event | KT./TL./TUQ. | Ủy quyền (có) + leo thang khi quá hạn + hiển thị KT./TUQ. |
| Đánh số | Naming series | Sequence | — | — | Số/ký hiệu theo năm, sổ đăng ký | Sổ văn bản + số–ký hiệu |
| In ấn | Print Format + letterhead + watermark | QWeb reports | — | PDF | Thể thức Phụ lục I | Trang in theo thể thức + watermark |
| Chữ ký | — | Sign: role, order, hash | — | Field, order, certificate, seal | Ký số, vị trí ký | Chữ ký ảnh + hash SHA-256 + trang chứng nhận |
| Nhật ký | Version/Comment | Chatter | History | Audit log đủ sự kiện | Theo dõi, đôn đốc | Audit (có) → in kèm |
| Trực quan | Workflow builder | — | Diagram + highlight | Trạng thái người ký | — | Timeline/sơ đồ bước tô màu |

---

## 8. Đề xuất: tập khái niệm tối thiểu OmniFlow nên áp dụng

Ưu tiên theo "đáng tiền khi demo / dễ làm". P0 = bắt buộc để thoát nhận xét "todo app".

### P0 — Luồng có điều kiện + duyệt nhóm
1. **Điều kiện áp dụng bước** (`approval_steps.condition`): JSON đơn giản `{ field: "totalAmount", op: ">", value: 50000000 }` hoặc `{ field: "departmentCode", op: "in", value: ["IT"] }`. Khi nộp, hệ thống tính sẵn **lộ trình (route)** và chụp vào `snapshot` → người làm đơn thấy trước "đơn sẽ đi qua: Trưởng phòng → Kế toán → CFO → (CEO vì >50tr)". Đây là "workflow đi đâu, đến đâu".
2. **Chế độ duyệt mỗi bước** (`approval_steps.mode`): `ONE` (1 người, như hiện tại), `ANY` (pool – ai trước nhận, đã có), `ALL` (tất cả phải đồng ý), `QUORUM` (`quorum = n`). Thêm danh sách người/role của bước (`approval_step_assignees`). Một phiếu REJECT ở bước ALL → bước thất bại.
3. **Cấm tự duyệt** (Frappe `allow_self_approval`): nếu approver = requester → tự bỏ qua lên cấp trên hoặc chặn.

### P0 — Vòng đời văn bản (soạn → duyệt → ký → cấp số → ban hành)
4. **Trả lại có đích**: quyết định `RETURN` có `returnTo: REQUESTER | PREVIOUS_STEP`. Trả cho người làm đơn → `NEEDS_INFO` (đã có) → sửa → nộp lại tạo **revision mới** (đã có) và **quay lại đúng bước đã trả** (không bắt duyệt lại từ đầu — hoặc cấu hình `restartFrom: RETURNING_STEP | FIRST_STEP`).
5. **Diff giữa các revision** cho người duyệt ("Đã sửa: Số tiền 12.000.000 → 9.500.000; thêm file báo giá"). Dữ liệu đã có trong `request_revisions`, chỉ cần so sánh JSON.
6. **Khóa sau phê duyệt + Điều chỉnh (Amend)**: đơn APPROVED/ISSUED bất biến. Muốn sửa → "Điều chỉnh" tạo đơn mới `amendedFromId`, mã `…-01`, đơn cũ chuyển `SUPERSEDED`. Đúng tinh thần Frappe Amend & NĐ30 "sửa đổi/thay thế bằng văn bản".
7. **Cấp số & sổ đăng ký văn bản**: khi duyệt bước cuối → cấp **số–ký hiệu** theo loại: `{seq}/{year}/{typeCode}-{orgCode}` (vd `015/2026/QĐ-OF`), liên tục theo năm & theo **sổ** (`document_registers`). Trang "Sổ đăng ký văn bản đi" in được theo mẫu (Phụ lục IV NĐ30).

### P0 — In ấn & chữ ký
8. **Trang in theo thể thức** (`/requests/[id]/print`): quốc hiệu–tiêu ngữ, tên cơ quan, số–ký hiệu, địa danh–ngày, tên loại + trích yếu, nội dung (render từ `formData`/line items), **khối chữ ký theo thứ tự các bước** (chức vụ, họ tên, ảnh chữ ký, "KT. GIÁM ĐỐC / PHÓ GIÁM ĐỐC" hoặc "TUQ." khi duyệt thay qua delegation), nơi nhận, **watermark "BẢN NHÁP"/"ĐÃ HỦY"** nếu chưa ban hành, **QR mã xác thực**. Dùng HTML + `@media print` → Lưu PDF.
9. **Chữ ký điện tử nội bộ**: người dùng đăng ký ảnh chữ ký (`user_signatures`); khi APPROVE ở bước có `requiresSignature` → xác nhận lại mật khẩu/OTP (step-up), lưu `signatures` gồm `contentHash` (SHA-256 của nội dung chuẩn hóa: title, formData, items, hash các file), `signedAt`, `ip`, `userAgent`, `signerTitle`, `signMode` (DIRECT/KT/TL/TUQ).
10. **Trang chứng nhận hoàn tất + xác minh**: trang cuối bản in liệt kê toàn bộ sự kiện (từ `audit`) + hash; trang công khai `/verify/[code]` cho nhập mã/QR → so hash hiện tại với hash đã ký → "Văn bản toàn vẹn / đã bị thay đổi".

### P1 — Vận hành
11. **Leo thang khi quá hạn** (Camunda interrupting timer): `approval_steps.escalateAfterHours` + `escalateTo: MANAGER_OF_APPROVER | ROLE`; cron/route handler định kỳ (đã có reminder) → tạo assignment mới, ghi `ESCALATED`.
12. **Sơ đồ luồng/timeline** trên trang đơn: các bước dọc, tô màu (xong/đang chờ/bỏ qua do điều kiện/sắp tới), hiển thị người, hạn, chữ ký.
13. **Ý kiến/bút phê theo bước** (comment có thể đính kèm vào bản in như "Ý kiến của Trưởng phòng").
14. **Độ khẩn** (`urgency`: NORMAL/URGENT/FLASH → SLA rút ngắn) và **nơi nhận/CC** (người nhận bản sau cùng — Documenso CC role).

### P2 — Nâng cao (chỉ nếu còn thời gian)
15. **Văn bản đến** (đăng ký số đến → lãnh đạo bút phê → giao chủ trì/phối hợp + hạn) — dùng lại engine bước với mode `ALL` cho đơn vị phối hợp.
16. **Ký số PAdES thật** bằng `@signpdf` + chứng thư tự ký, hoặc xuất PDF server-side với `pdf-lib`.
17. Trình soạn luồng kéo thả (không cần — form danh sách bước có điều kiện là đủ).

> Bỏ qua: nhúng engine BPMN (Camunda/Flowable) — quá nặng cho monolith Next.js, khó giải thích; khái niệm đã được chắt lọc ở trên.

---

## 9. Phác thảo mô hình dữ liệu (Drizzle/Postgres)

Giữ bảng hiện tại, **mở rộng** chứ không viết lại.

```ts
// request_types — thêm
documentKind: varchar(30)          // "QĐ", "TTr", "CV", "PĐX" (tên loại văn bản → ký hiệu)
registerId: text → document_registers.id   // sổ đăng ký dùng để cấp số
printTemplate: varchar(30)         // "DECISION" | "PROPOSAL" | "LETTER"
requiresSignatureOnFinal: boolean

// approval_steps — thêm
mode: pgEnum("step_mode", ["ONE","ANY","ALL","QUORUM"])
quorum: integer                    // check: mode='QUORUM' ⇒ quorum >= 1
condition: jsonb<{ field: string; op: "<"|"<="|">"|">="|"="|"in"; value: unknown } | null>
onReturn: pgEnum("return_target", ["REQUESTER","PREVIOUS_STEP"])
restartFrom: pgEnum("restart_from", ["RETURNING_STEP","FIRST_STEP"])
requiresSignature: boolean
signerTitle: varchar(100)          // "TRƯỞNG PHÒNG", "GIÁM ĐỐC"
escalateAfterHours: integer null
allowSelfApproval: boolean default false

// approval_step_assignees (mới) — người/role của bước khi mode ≠ ONE
id, stepId → approval_steps, approverType ("USER"|"ROLE"|"MANAGER"), userId?, role?, required boolean

// requests — thêm / đổi
status enum += "IN_REVIEW" (đổi tên PENDING nếu muốn), "ISSUED", "SUPERSEDED"
urgency: pgEnum(["NORMAL","URGENT","FLASH"])
currentStepOrder: integer null
revision: integer default 1
amendedFromId: text → requests.id null
documentNumber: varchar(50) unique null   // "015/2026/QĐ-OF" — chỉ khi ISSUED
issuedAt: timestamptz null
contentHash: char(64) null                // hash bản đã ban hành
snapshot.route: { stepOrder, name, mode, quorum, assignees[], skipped: boolean, reason }[]

// approvals — giữ, nới ràng buộc
bỏ uniqueIndex "one_waiting_per_request" → thay bằng unique(requestId, stepOrder, approverId) where WAITING
thêm: revision integer, returnTo enum null, escalatedFromId → approvals.id null
result enum += "SKIPPED", "ESCALATED"

// signatures (mới)
id, requestId, approvalId?, revision, signerId, onBehalfOfId?, signMode ("DIRECT"|"KT"|"TL"|"TUQ"),
signerTitle, imageKey (ảnh chữ ký), contentHash char(64), ip, userAgent, signedAt
unique(requestId, revision, approvalId)

// user_signatures (mới)
userId PK, imageKey, updatedAt

// document_registers + register_counters (mới; thay request_counters)
document_registers: id, code ("VBDI"), name ("Sổ văn bản đi"), direction ("OUT"|"IN"), orgCode ("OF")
register_counters: (registerId, year) PK, lastNumber   // cấp số bằng UPDATE … RETURNING trong transaction

// request_recipients (P1): requestId, userId|departmentId, kind ("CC"|"COORDINATE"|"LEAD")
```

**Chuẩn hóa nội dung để hash:** `sha256(JSON.stringify({ title, reason, formData, items, attachments: [{name, sha256}] , revision }))` với key đã sort. Lưu `sha256` cho từng file khi upload (`attachments.sha256`).

---

## 10. Máy trạng thái đề xuất

### Đơn (request)
```
DRAFT ──submit──▶ IN_REVIEW ──(bước cuối đạt)──▶ APPROVED ──issue (cấp số + hash + ký cuối)──▶ ISSUED
  ▲                  │  │  │                                                         │
  │                  │  │  └─reject(any step)──▶ REJECTED (kết thúc)                 └─amend──▶ (đơn mới DRAFT, amendedFrom) ; đơn cũ ▶ SUPERSEDED
  │                  │  └─return(REQUESTER)──▶ NEEDS_INFO ──resubmit (revision+1)──▶ IN_REVIEW (về bước đã trả hoặc bước 1)
  └──────────────────┴─withdraw (chưa ai duyệt / người làm đơn) ──▶ CANCELLED
IN_REVIEW ──return(PREVIOUS_STEP)──▶ IN_REVIEW (bước trước mở lại)
```
(APPROVED và ISSUED có thể gộp: cấp số tự động ngay khi bước cuối duyệt → đơn giản hơn, vẫn đúng NĐ30 "cấp số sau khi ký".)

### Bước (step instance) — hàm thuần `evaluateStep(mode, quorum, votes)`
```
PENDING ─(đến lượt; condition=false)─▶ SKIPPED
PENDING ─(đến lượt)─▶ ACTIVE ── votes ─▶ APPROVED  khi: ONE/ANY: 1 approve; ALL: tất cả approve; QUORUM: approve ≥ quorum và mọi `required` đã approve
                             └────────▶ REJECTED  khi: có reject ở ONE/ANY/ALL; QUORUM: số còn lại không thể đạt quorum
                             └────────▶ RETURNED  khi: bất kỳ ai return
ACTIVE ─(quá escalateAfterHours)─▶ ACTIVE (+ assignment mới cho cấp trên, assignment cũ ESCALATED)
```
Khi bước APPROVED → tìm bước kế có condition=true → ACTIVE; không còn bước → request APPROVED/ISSUED. Các phiếu WAITING còn lại của bước (ALL/ANY/QUORUM đã đủ) → `CANCELLED`.

Hàm `evaluateStep` + `buildRoute(steps, request)` là logic thuần → mỗi cái 1 file test nhỏ (bảng case: ALL 3/3, QUORUM 2/3, reject sớm, skip theo amount).

---

## 11. Kịch bản demo gợi ý (cho nhóm thuyết trình)

1. **Đề nghị mua sắm 80tr** (IT): route tự tính = TP IT → Kế toán (ANY: ketoan/ketoan2) → CFO → **CEO (vì >50tr)**. Đơn 20tr → bước CEO hiện "Bỏ qua: ≤ 50tr".
2. Kế toán **trả lại cho người làm đơn** "thiếu báo giá" → nhân viên sửa, nộp lại revision 2 → Kế toán thấy **diff** → luồng quay lại **đúng bước Kế toán** (không bắt TP duyệt lại).
3. **Hội đồng duyệt ALL/QUORUM 2/3** (vd tờ trình tuyển dụng: TP IT, CFO, CEO cần 2/3).
4. Phó phòng duyệt **thay** TP (delegation) → bản in ghi **"TUQ. TRƯỞNG PHÒNG"**.
5. Bước cuối CEO ký (xác nhận mật khẩu) → hệ thống **cấp số 015/2026/QĐ-OF**, ghi **Sổ văn bản đi** → **In** quyết định đúng thể thức, có ảnh chữ ký, QR.
6. Quét QR → `/verify` "Toàn vẹn". Admin sửa DB 1 ký tự → verify báo "Đã bị thay đổi" (minh họa hash).
7. Cần sửa sau ban hành → **Điều chỉnh** → bản `015/2026/QĐ-OF` → SUPERSEDED, bản mới qua lại luồng.
8. Quá hạn SLA → **leo thang** sang cấp trên, thông báo.

---

## 12. Nguồn tham khảo

- Frappe Workflow: https://docs.frappe.io/erpnext/user/manual/en/workflows
- Frappe Workflow Transition JSON: https://raw.githubusercontent.com/frappe/frappe/develop/frappe/workflow/doctype/workflow_transition/workflow_transition.json
- Frappe Workflow Document State JSON: https://raw.githubusercontent.com/frappe/frappe/develop/frappe/workflow/doctype/workflow_document_state/workflow_document_state.json
- Frappe DocStatus: https://docs.frappe.io/framework/doctypes/docstatus
- ERPNext Cancel/Amend: https://docs.frappe.io/erpnext/cancel-delete-or-change-sales-documents , https://docs.frappe.io/erpnext/user/manual/en/edit-submitted-document , https://discuss.frappe.io/t/change-naming-series-for-amended-document/16068
- ERPNext Authorization Rule: https://docs.frappe.io/erpnext/user/manual/en/authorization-rule
- Frappe Print: https://docs.frappe.io/framework/user/en/printing/print-settings , https://docs.frappe.io/framework/user/en/printing/print-format-editor , https://docs.frappe.io/erpnext/user/manual/en/print-format
- Odoo Approvals: https://www.odoo.com/documentation/18.0/applications/hr/approvals.html ; forum quorum: https://www.odoo.com/forum/help-1/odoo-approval-request-all-approvers-to-approve-190818 ; route module: https://apps.odoo.com/apps/modules/18.0/xf_approval_route_base/
- Odoo Sign: https://www.odoo.com/documentation/18.0/applications/productivity/sign.html , https://www.odoo.com/documentation/16.0/applications/productivity/sign.html
- Flowable multi-instance: https://documentation.flowable.com/latest/model/expert/multi-instance , https://forum.flowable.org/t/parallel-tasks-finished-by-minimal-approval-count/295
- Camunda: https://docs.camunda.org/manual/reference/bpmn20/tasks/task-markers/ , https://forum.camunda.io/t/email-reminders-using-two-boundary-event-timers/8430
- Alfresco review types: https://connect.hyland.com/t5/alfresco-archive/what-s-the-difference-between-alfresco-5-pre-defined-processes/m-p/302033 , https://connect.hyland.com/t5/alfresco-archive/solved-parallel-workflow-required-percentage-parameter/td-p/231293
- Documenso: https://docs.documenso.com/docs/concepts/signing-workflow , https://mintlify.com/documenso/documenso/concepts/signing-certificates , https://documenso.com/changelog
- DocuSeal: https://github.com/docusealco/docuseal , https://www.docuseal.com/faq/what-is-the-certificate-of-signature-audit-log , https://www.docuseal.com/resources/set-signing-order
- OpenSign: https://alternativeto.net/software/opensign/about
- NĐ 30/2020/NĐ-CP: https://caselaw.vn/van-ban-phap-luat/351088-nghi-dinh-so-30-2020-nd-cp-ngay-05-03-2020-cua-chinh-phu-ve-cong-tac-van-thu , https://thuvienphapluat.vn/van-ban/bo-may-hanh-chinh/Nghi-dinh-30-2020-ND-CP-cong-tac-van-thu-436532.aspx
- NĐ 23/2025/NĐ-CP chữ ký điện tử: https://thuvienphapluat.vn/van-ban/thue-phi-le-phi/decree-23-2025-nd-cp-digital-signatures-and-trust-services-649650.aspx , https://hatinh.gov.vn/vi/bai-viet/quy-định-mới-về-chữ-ky-điện-tử-va-dịch-vụ-tin-cậy
- Tham chiếu e-office VN (đóng): https://dti.angiang.gov.vn/sites/default/files/2025-02/TLHN/TL/Tham%20luan-trien%20khai%20he%20thong%20QLVB-iOffice%205.0-VNPT.pdf ; sandbox Drupal: https://drupal.org/sandbox/nam999/2064769
- TS libs: https://github.com/zihung20/flowyd , https://github.com/TanStack/workflow , https://github.com/cevheri/react-workflow-template

**Giới hạn của nghiên cứu:** không đọc được trực tiếp Phụ lục I/IV NĐ30 (vị trí chữ ký số, mẫu sổ) — cần mở bản PDF gốc khi làm trang in. Odoo core "approver sequence" và OpenSign signing order chỉ xác nhận qua forum/trang thứ 3. Không tìm thấy e-office tiếng Việt mã nguồn mở có giá trị trên GitHub.
