# OmniFlow — Rà soát nghiệp vụ hiện trạng (branch main, commit 8c91286)

Phạm vi: chỉ đọc. Mọi đường dẫn tính từ `b:\Development\Web\Next\omniflow`. Ký hiệu `file:line`.

---

## 1. Mô hình dữ liệu (Drizzle/Postgres)

| Bảng | File | Cột chính | Enum / ràng buộc |
|---|---|---|---|
| `departments` | src/modules/departments/departments.schema.ts:5-11 | code (unique), name, phone | — |
| `user` (better-auth) | src/modules/users/users.schema.ts:16-42 | email, role (text, CSV nhiều vai trò), banned, employeeCode, departmentId (NOT NULL), managerId (self-FK, set null) | role ∈ employee/approver/admin + functional accountant/hr/cfo/ceo (src/shared/constants/role.constant.ts:1-35) |
| `session`, `account`, `verification`, `rate_limit`, `sign_in_failures` | users.schema.ts:44-120 | auth | — |
| `request_types` | src/modules/request-types/request-types.schema.ts:13-30 | code, name, description, **slaHours** (1 giá trị cho cả loại), hasLineItems, formSchema (jsonb FormField[]), isActive | check slaHours>0 |
| `approval_steps` | request-types.schema.ts:34-57 | requestTypeId, stepOrder, name, approverType, approverRole | enum `approver_type` = MANAGER, ROLE (:32); unique(type, order); ROLE ⇔ approverRole not null |
| `requests` | src/modules/requests/requests.schema.ts:38-69 | code (REQ-YYYY-NNNN), requesterId, requestTypeId, departmentId, title, reason, formData jsonb, totalAmount, **snapshot** jsonb (formSchema+hasLineItems+slaHours+steps), status, submittedAt, completedAt | enum `request_status` = DRAFT, PENDING, NEEDS_INFO, APPROVED, REJECTED, CANCELLED (:22-29); check code/submittedAt sau khi gửi (:63-66); snapshot null ⇔ DRAFT (:67) |
| `request_items` | requests.schema.ts:71-93 | sortOrder, name, unit, quantity, unitPrice, amount (generated = qty*price) | qty>0, price>=0 |
| `attachments` | requests.schema.ts:95-117 | fileName, storageKey, mimeType, sizeBytes, uploadedById, removedAt/removedById (soft-delete) | size>0 |
| `request_revisions` | requests.schema.ts:122-139 | requestId, revision (int), title, reason, formData, totalAmount, items jsonb, attachments jsonb, createdAt | unique(requestId, revision) |
| `request_counters` | requests.schema.ts:141-144 | year PK, lastNumber | 1 bộ đếm toàn hệ thống / năm |
| `approvals` (lượt duyệt) | src/modules/approvals/approvals.schema.ts:16-56 | requestId, stepOrder, stepName, approverId XOR approverRole, actedById, onBehalfOfId, result, comment(500), dueAt, decidedAt, reassignedById/At, remindedAt | enum `approval_result` = WAITING, APPROVED, REJECTED, RETURNED, CANCELLED (:8-14); **unique partial index: tối đa 1 WAITING / đơn** (:40); REJECTED/RETURNED bắt buộc comment (:47-50) |
| `delegations` | src/modules/delegations/delegations.schema.ts:15-36 | delegatorId, delegateId, startsAt, endsAt, reason, status | enum ACTIVE/CANCELLED (:10-13) (EXPIRED/UPCOMING chỉ tính khi hiển thị: delegations.query.ts:68-72); EXCLUDE gist chống trùng khoảng thời gian (drizzle/0001_delegations_no_overlap.sql) |
| `notifications` | src/modules/notifications/notifications.schema.ts:23-37 | userId, type, title, href, readAt | enum APPROVAL_NEEDED, REQUEST_APPROVED, REQUEST_REJECTED, REQUEST_CANCELLED, REQUEST_RETURNED, APPROVAL_OVERDUE (:14-21) |
| `email_outbox` | notifications.schema.ts:39-53 | recipient, subject, body (text thuần), attempts, nextAttemptAt, sentAt | — |
| `audit_logs` | src/modules/audit/audit.schema.ts:5-20 | actor, action, targetType/Id, summary, changes jsonb, ip | action chỉ gồm thao tác **quản trị** (audit.constant.ts:1-20) — không có SUBMIT/APPROVE/REJECT |

Không có bảng nào cho: văn bản/công văn, sổ đăng ký văn bản, chữ ký/chứng thư, mẫu in, bình luận, người theo dõi/CC, ngân sách, số dư phép, điều kiện rẽ nhánh.

---

## 2. Workflow engine thực tế

### 2.1 Cấu hình
- Mỗi loại đơn có danh sách bước **tuyến tính** 1..N (≤10) (request-types.validation.ts:84-87). Mỗi bước: `MANAGER` (quản lý trực tiếp của người làm đơn) hoặc `ROLE` (bất kỳ ai giữ vai trò chức năng accountant/hr/cfo/ceo) (approvals.service.ts:27-32).
- Lưu bước = xóa hết và insert lại (request-types.action.ts:129-137); bị chặn nếu có đơn `PENDING` của loại đó (:118-123), dù đơn đã có snapshot.

### 2.2 Máy trạng thái ĐƠN (`requests.status`)
```
          createDraft / updateDraft
                 │
              [DRAFT] ──deleteDraft──> (xóa cứng)
                 │ submitRequest  (approvals.action.ts:156-227)
                 │  - snapshot quy trình, validate form, ≥1 hạng mục
                 │  - cấp mã REQ-YYYY-NNNN, mở lượt bước 1
                 v
   ┌────────> [PENDING] ──cancelRequest──> [CANCELLED]  (terminal)
   │             │  │  │
   │   approve   │  │  └─rejectRequest (bước bất kỳ)──> [REJECTED] (terminal, không làm lại được)
   │ (còn bước)  │  │
   │  mở lượt    │  └─approve ở bước cuối──> [APPROVED] (terminal)
   │  bước kế ───┘
   │             │ returnRequest ("Yêu cầu bổ sung", lưu revision)
   │             v
   │        [NEEDS_INFO] ──cancelRequest──> [CANCELLED]
   │             │ updateDraft / upload / xóa tệp (cho phép sửa)
   └─resubmitRequest── mở lại lượt **bước 1** (approvals.action.ts:420)
```

### 2.3 Máy trạng thái LƯỢT DUYỆT (`approvals.result`)
```
openRound (insert WAITING, dueAt = now + slaHours)   approvals.action.ts:90-115
   WAITING ──approve──> APPROVED   (:285-288)
   WAITING ──reject───> REJECTED   (:318-321)
   WAITING ──return───> RETURNED   (:367-370)
   WAITING ──cancel đơn─> CANCELLED (:453-457)
   WAITING ──admin reassign──> WAITING (đổi approverId, xóa approverRole, reset remindedAt) (:486-531)
```
Chỉ 1 WAITING mỗi đơn (unique index) ⇒ **không thể có bước song song**.

### 2.4 Phân giải người duyệt
- `assign()` (approvals.action.ts:46-77): MANAGER → `requester.managerId` tại thời điểm mở bước (không snapshot); lỗi nếu chưa có quản lý hoặc quản lý bị khóa. ROLE → lưu `approverRole`, người nhận = mọi user giữ vai trò, trừ người làm đơn, không bị khóa (approvals.notify.ts:19-31); lỗi nếu không còn ai.
- Quyền thao tác `decideAct` (approvals.service.ts:44-50): phải WAITING, không phải đơn của mình, được giao trực tiếp/theo vai trò, hoặc qua ủy quyền (ghi `onBehalfOfId`). Với ROLE: **ai bấm trước thì nhận** (không có “nhận việc”/claim, không đồng thuận).
- Thứ tự: `nextStep` lấy stepOrder nhỏ nhất > hiện tại (approvals.service.ts:34-36). Không điều kiện, không bỏ qua.

### 2.5 Từ chối / bổ sung / gửi lại / hủy
- Reject: kết thúc đơn ngay (REJECTED + completedAt), báo người làm đơn (approvals.action.ts:311-329). Không có đường “sửa và nộp lại” từ REJECTED, không có “sao chép thành đơn mới” (grep clone/duplicate/copy: không có).
- Return (“Yêu cầu bổ sung”): lưu ảnh chụp nội dung hiện tại vào `request_revisions` (saveRevision :331-359) → NEEDS_INFO. Luôn trả về **người làm đơn**, không trả về bước trước.
- Resubmit: validate lại theo snapshot rồi **mở lại từ bước 1** (:420) ⇒ mọi cấp đã duyệt phải duyệt lại. Không ghi thời điểm gửi lại (không có cột `resubmittedAt`; `submittedAt` giữ lần đầu). Bản nội dung được gửi lại không được lưu thành revision ngay — chỉ được lưu nếu bị trả về lần nữa.
- Cancel: người làm đơn hủy khi PENDING hoặc NEEDS_INFO (:449-451), kể cả khi đã qua nhiều cấp; báo người đang giữ lượt + người đã trả về.
- Ủy quyền: theo khoảng thời gian, toàn bộ quyền duyệt (mọi loại đơn, cả vai trò chức năng) của delegator (approvals.query.ts:29-52); không bắc cầu (A→B→C không có hiệu lực cho C); mỗi delegator chỉ 1 ủy quyền ACTIVE trùng thời gian; admin tạo/hủy thay (delegations.action.ts:89-126).
- SLA: `dueAt = now + slaHours` theo giờ đồng hồ, cùng 1 giá trị cho mọi bước (approvals.service.ts:52-54; snapshot.slaHours). `sendOverdueReminders` (approvals.notify.ts:74-125) nhắc **1 lần** mỗi lượt (remindedAt), chạy bằng systemd timer giờ hành chính (docs/DEPLOY.md:95). Không leo thang (escalate), không tự động chuyển, không tính ngày nghỉ.
- Reassign: chỉ admin, chỉ lượt WAITING của đơn PENDING, ghi audit (approvals.action.ts:486-531). Admin overview liệt kê lượt “treo” (approvals.query.ts:219-229, 347-364).

---

## 3. Chức năng theo vai trò (route)

**Nhân viên (mọi user)** — layout `src/app/(workspace)`
- `/workspace/dashboard` tổng quan
- `/workspace/requests` đơn của tôi (lọc q/status/type)
- `/workspace/requests/new` tạo đơn (form động + hạng mục + đính kèm, lưu nháp, gửi)
- `/workspace/requests/[id]` chi tiết + timeline + In đơn (không với DRAFT) + Hủy (PENDING/NEEDS_INFO)
- `/workspace/requests/[id]/edit` sửa nháp / “Bổ sung & gửi lại” (NEEDS_INFO, khóa loại đơn theo snapshot)
- `/workspace/notifications`, `/workspace/profile` (tự sửa họ tên)

**Người duyệt** (có vai trò duyệt, có cấp dưới, được ủy quyền, hoặc từng liên quan — approvals.query.ts:54-67)
- `/workspace/approvals` hàng chờ (scope mine/delegated, overdue, loại đơn)
- `/workspace/approvals/[id]` xem + Phê duyệt / Từ chối / Yêu cầu bổ sung + In
- `/workspace/approvals/history` lịch sử đã xử lý
- `/workspace/delegations` tạo/hủy ủy quyền

**Admin** — `src/app/(administrator)`
- `/administrator` tổng quan (đơn chờ, quá hạn, top người duyệt, theo vai trò, lượt treo)
- `/administrator/users`, `/administrator/departments`
- `/administrator/request-types` + `[typeId]` (chung) + `/form` (form builder 6 kiểu trường: text, textarea, number, date, dateRange, select — request-types.validation.ts:5) + `/steps` (danh sách kéo thả)
- `/administrator/delegations` ủy quyền thay
- `/administrator/requests` + `[id]` (xem, In, Giao lại người duyệt) + xuất CSV `/api/exports/requests`
- `/administrator/reports` (theo loại/trạng thái, 6 tháng, thời gian xử lý từng bước, tỉ lệ đúng hạn)
- `/administrator/audit-log`
- API: `/api/files/[fileId]` tải tệp có kiểm quyền.

---

## 4. “In đơn” hiện tại tạo ra gì

- `PrintButton` = `window.print()` (src/shared/components/ui/print-button.tsx:6-11). Không sinh PDF, không route in riêng, không template.
- CSS in (src/app/globals.css:9-24): ẩn sider/header/`[data-print-hidden]`, bỏ max-width, tránh ngắt Card. Không có `@page` (khổ A4, lề), không font Times New Roman.
- Nội dung in = đúng màn hình chi tiết: các Ant `Card` (Descriptions mã đơn/trạng thái-Tag/loại/người đề xuất/phòng ban/ngày gửi/tổng tiền; tiêu đề + lý do; bảng trường động; bảng hạng mục; danh sách tệp đính kèm; collapse phiên bản cũ) + Card “Tiến trình phê duyệt” (Timeline antd với icon/Tag màu) (request-detail.tsx:55-135, approval-timeline.tsx).
- **Không giống văn bản hành chính VN**: không Quốc hiệu–Tiêu ngữ, không tên cơ quan/đơn vị chủ quản, không số/ký hiệu văn bản, không địa danh–ngày tháng, không tên loại văn bản (“GIẤY ĐỀ NGHỊ THANH TOÁN”, “ĐƠN XIN NGHỈ PHÉP”, “PHIẾU ĐỀ XUẤT MUA SẮM”), không “Kính gửi”, không khối chữ ký (Người đề nghị / Trưởng bộ phận / Kế toán trưởng / Giám đốc) với họ tên + thời điểm ký, không số tiền bằng chữ, không nơi nhận, không QR/mã xác thực, không watermark trạng thái. Đơn PENDING/REJECTED/CANCELLED in ra giống hệt đơn APPROVED (chỉ khác Tag).

---

## 5. Khoảng trống (đã kiểm chứng là KHÔNG có)

### 5.1 Theo nhận xét giảng viên
1. **In ấn chính thức**: chỉ window.print màn hình (mục 4). Không xuất PDF/DOCX theo mẫu.
2. **Chữ ký số / ký điện tử**: không bảng, không cột, không thư viện; phê duyệt = 1 click + comment tùy chọn (approvals.validation.ts:3-11), không xác thực lại (mật khẩu/OTP/PIN), không hash nội dung tại thời điểm duyệt, không ảnh chữ ký, không chứng thư số/PKCS#7/PAdES, không QR xác minh.
3. **Công văn / văn bản**: không có khái niệm văn bản đến/đi, không sổ đăng ký văn bản, không số–ký hiệu theo Nghị định 30/2020/NĐ-CP, không phát hành văn bản kết quả (Quyết định, Phiếu chi, Giấy đi đường…) khi đơn APPROVED; mã đơn là `REQ-YYYY-NNNN` dùng 1 bộ đếm chung (requests.service.ts:20-22; request_counters) — không theo loại/đơn vị/sổ.
4. **“Chưa đạt thì viết lại, nộp lại đến khi được”**: chỉ có nhánh NEEDS_INFO. REJECTED là terminal; không “nộp lại/sao chép” từ đơn bị từ chối; không giới hạn/đếm số lần trả về; không hạn chót cho người làm đơn bổ sung.
5. **“Workflow đi đâu, đến đâu”**: không có sơ đồ quy trình (admin chỉ có danh sách kéo thả — steps-editor.tsx:61; người dùng chỉ thấy Timeline dọc). Timeline sau khi gửi lại hiển thị sai các bước sắp tới (mục 6.1). Không thông báo cho người làm đơn khi đơn qua từng cấp (chỉ báo khi APPROVED/REJECTED/RETURNED — enum notifications.schema.ts:14-21).

### 5.2 So với hệ thống e-office / BPM thực tế
6. **Không rẽ nhánh điều kiện**: totalAmount, phòng ban, trường form không tham gia định tuyến (approvals.action.ts không dùng totalAmount để chọn bước; approval_steps không có cột điều kiện).
7. **Không song song / đồng thuận / hội đồng**: unique 1 WAITING/đơn (approvals.schema.ts:40). Không “xin ý kiến”, “phối hợp”, “ký nháy”, “duyệt tất cả/đa số”.
8. **Không trả về bước cụ thể**: return luôn về người làm đơn, gửi lại luôn từ bước 1 (approvals.action.ts:420). Không “chuyển lại cấp trước”, không “tiếp tục từ bước đã trả”.
9. **Không người duyệt chỉ định cụ thể theo bước** (USER cụ thể), không theo trưởng phòng ban (department head), không theo cấp bậc (manager của manager). Chỉ MANAGER hoặc ROLE.
10. **Không tự bỏ qua bước trùng người** (manager = CEO ⇒ CEO duyệt 2 lần trong ASSET_BUY; xem seed scripts/seed.ts:186-187 với truongphong.it có manager = ceo) và không xử lý khi người làm đơn chính là người giữ vai trò duy nhất (CFO tự làm đơn EXPENSE ⇒ không gửi được — findRoleHolders loại trừ requester, approvals.action.ts:58-63).
11. **Versioning hạn chế**: có `request_revisions` (chỉ lưu bản trước khi bổ sung), nhưng không diff/so sánh, không lưu bản đã gửi lại, không version của mẫu biểu/quy trình (chỉ snapshot ngầm trên đơn).
12. **Không luồng thảo luận**: chỉ 1 comment ≤500 ký tự cho mỗi quyết định; người làm đơn không trả lời được ngoài việc sửa đơn; không @mention, không ghi chú nội bộ.
13. **Người duyệt không đính kèm được tệp** (upload chỉ khi là chủ đơn và DRAFT/NEEDS_INFO — requests.action.ts:166, 176).
14. **Không bước thực hiện sau duyệt** (kế toán chi tiền, IT cấp phát, HR trừ phép, đóng hồ sơ/lưu trữ); APPROVED là điểm cuối.
15. **Không nghiệp vụ theo loại đơn**: không số dư ngày phép, không ngân sách/hạn mức, không kiểm tra trùng ngày nghỉ, không tạm ứng–quyết toán liên kết.
16. **SLA sơ sài**: 1 SLA cho cả loại (không theo bước), tính giờ đồng hồ (không trừ cuối tuần/lễ), nhắc 1 lần, không leo thang lên cấp trên, không tự động xử lý khi quá hạn.
17. **Không thu hồi (recall)**: người làm đơn không rút đơn về nháp để sửa khi còn PENDING — chỉ hủy hẳn.
18. **Không CC/người theo dõi/nơi nhận**; không chia sẻ đơn cho người liên quan.
19. **Audit trail nghiệp vụ** chỉ nằm ở bảng approvals; audit_logs không ghi submit/resubmit/cancel/approve (audit.constant.ts:1-20). Không có lịch sử sự kiện (event log) của đơn.
20. **Form builder nghèo**: 6 kiểu trường, không tiền tệ, checkbox, chọn người/phòng ban, tệp bắt buộc theo trường, trường tính toán, điều kiện hiển thị.
21. **Không ủy quyền theo phạm vi** (theo loại đơn) và không bắc cầu; delegate không được báo khi ủy quyền bắt đầu sau khi lượt đã mở.

---

## 6. Điểm yếu / bug trong logic hiện có

1. **Timeline “bước sắp tới” sai sau khi gửi lại** — approvals.query.ts:264-273: `lastOrder = max(stepOrder của mọi lượt APPROVED|WAITING)` tính cả lượt APPROVED của vòng trước. Ví dụ EXPENSE 3 bước: bước 1,2 duyệt, bước 3 trả về → gửi lại mở bước 1 → lastOrder = 2 ⇒ upcoming chỉ còn bước 3, **bước 2 biến mất** khỏi timeline. Khi đang NEEDS_INFO, timeline cũng gợi ý đi tiếp bước 3 trong khi thực tế sẽ chạy lại từ bước 1.
2. **Gửi lại bắt duyệt lại từ đầu** (approvals.action.ts:420) — tốn công cấp đã duyệt; không tùy chọn tiếp tục tại bước đã trả về. Alert UI có báo (approval-actions.tsx:211) nhưng đây là lựa chọn nghiệp vụ yếu.
3. **Không ghi thời điểm gửi lại**; `submittedAt` là lần đầu; báo cáo thời gian xử lý tính theo `approvals.createdAt` nên ổn, nhưng danh sách/CSV không phân biệt.
4. **Chặn sửa bước khi có đơn PENDING** (request-types.action.ts:118-123; request-types.query.ts:90-95) là thừa vì đơn đã có snapshot; và không nhất quán (NEEDS_INFO không bị tính). Hệ quả: admin gần như không đổi được quy trình khi hệ thống đang chạy.
5. **Cùng một người duyệt nhiều bước liên tiếp** không bị gộp/bỏ qua (mục 5.2-10).
6. **Requester giữ vai trò duy nhất** ⇒ submit lỗi PRECONDITION_FAILED, không có cơ chế leo lên cấp trên.
7. **Duyệt ROLE kiểu “ai nhanh tay”**: không claim/lock trước; 2 kế toán cùng mở thì người thứ 2 nhận CONFLICT (có xử lý refresh — approval-actions.tsx:153) — chấp nhận được nhưng không có phân công.
8. **Hủy được cả khi đã qua nhiều cấp duyệt** (approvals.action.ts:449) — UC-04 trong docs.md:45 nói chỉ “Chờ duyệt”; hiện thực mở rộng cho NEEDS_INFO; không yêu cầu lý do hủy.
9. **SLA nhắc 1 lần**, không escalation; reassign reset remindedAt nhưng không báo người duyệt cũ.
10. **`getActiveDelegates` không lọc delegate bị khóa** (delegations.query.ts:30-43) ⇒ có thể tạo notification cho user bị khóa (mail thì đã lọc banned ở queueNotificationMails).
11. **Lượt treo vẫn bị coi “không ai duyệt”** dù người bị khóa có ủy quyền đang hiệu lực (hasNoActiveAssignee không xét delegations — approvals.query.ts:219-229) — ngược lại decideAct cũng không cho delegate của người bị khóa (getActiveDelegators lọc delegator banned, delegations.query.ts:24) ⇒ thực ra nhất quán, nhưng cần admin reassign thủ công.
12. **In ấn không khác theo trạng thái** và in cả card timeline có animation; không có bản in “sạch”.
13. **Người duyệt cũ mất quyền xem** sau khi bị admin giao lại (canViewRequest dựa approverId hiện tại hoặc actedById — approvals.query.ts:304-318).
14. **Không có lý do bắt buộc cho approve có điều kiện** / không có “duyệt có ý kiến” phân loại.

---

## 7. Gợi ý hướng nâng cấp (ưu tiên theo nhận xét giảng viên)
1. Mẫu in/xuất PDF theo thể thức Nghị định 30/2020 cho từng loại đơn (Quốc hiệu, số/ký hiệu, khối chữ ký điền từ lượt duyệt, số tiền bằng chữ, QR xác thực `/verify/[code]`).
2. Ký điện tử: xác nhận lại mật khẩu/OTP khi duyệt + lưu hash (SHA-256) nội dung đơn tại thời điểm ký + ảnh chữ ký mẫu của user; (nâng cao: PAdES qua USB token/remote signing — chỉ mô phỏng).
3. Sổ văn bản & số hiệu: `document_registers` (sổ theo loại/năm), cấp số khi phát hành; văn bản kết quả (Quyết định/Phiếu chi) sinh tự động khi APPROVED; tùy chọn module văn bản đến/đi.
4. Engine: điều kiện theo amount/department/field; bước song song (ALL/ANY); trả về bước bất kỳ hoặc người làm đơn; gửi lại tiếp tục từ bước đã trả; tự bỏ qua bước trùng người; leo thang SLA; bước “thực hiện” sau duyệt.
5. REJECTED → “Tạo lại từ đơn này” (clone, liên kết `parentRequestId`), đếm số lần nộp.
6. Sơ đồ quy trình (admin & trang chi tiết đơn) đánh dấu bước hiện tại; sửa bug timeline 6.1.
7. Luồng bình luận + đính kèm của người duyệt; event log đầy đủ cho đơn.
