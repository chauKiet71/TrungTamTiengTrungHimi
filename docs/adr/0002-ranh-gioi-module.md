# ADR-0002: Ranh giới package và module nghiệp vụ

- Trạng thái: Đã duyệt (17/12/2026)
- Ngày: 17/12/2026
- Người soạn: ecc:architect
- Người duyệt: Chủ TT
- Liên quan: requirement 7, 9, 13; plan 1.2, 1.3, 1.4; ADR-0001, ADR-0003

## Bối cảnh
- 8 package, 3 app, 24 module nghiệp vụ, tối đa 3 người viết code song song (plan 3).
- Không có ranh giới mạng giữa module (ADR-0001). Thiếu luật kiểm bằng máy thì code sẽ thành một khối rối.
- Dữ liệu nhạy cảm (liên lạc HV, lương, tin nhắn) phải đi qua policy và view theo vai trò (mục 7, 9, 13).

## Quyết định

### 1. Chiều phụ thuộc giữa package
Tên import dùng scope `@ttt/*` (đã chốt ở G1-02).

| Package | Được import (nội bộ) | Cấm import |
|---|---|---|
| `apps/web` | `domain`, `shared`, `ui` | `db`, `policy`, `audit`, `crypto`, `contact-guard` |
| `apps/realtime` | `domain`, `shared` | `ui`, `db`, `policy`, `audit`, `crypto`, `contact-guard` |
| `apps/worker` | `domain`, `shared` | `ui`, `db`, `policy`, `audit`, `crypto`, `contact-guard` |
| `domain` | `policy`, `audit`, `crypto`, `contact-guard`, `shared`, `db` | `ui`, mọi `apps/*` |
| `policy` | `shared` | mọi package khác |
| `audit` | `db`, `shared` | mọi package khác |
| `crypto` | `shared` | mọi package khác |
| `db` | (không gì) | mọi package khác |
| `contact-guard` | (không gì) | mọi package khác |
| `shared` | (không gì) | mọi package khác |
| `ui` | `shared` | `domain`, `db`, `policy`, `audit`, `crypto`, `contact-guard` |
| `tooling/*` | (không gì) | mọi package khác. Công cụ dev, không chạy trong sản phẩm |

```
apps/web ─────────────────────────────┐
apps/realtime ──┐                     │
apps/worker ────┤                     ▼
                ▼                    ui
         packages/domain              │
   ┌──────┬─────┼───────┬──────────┐  │
   ▼      ▼     ▼       ▼          ▼  │
 policy audit crypto contact-guard db │
   │      │ └───────────────────►db   │
   ▼      ▼     ▼                     ▼
 ═════════════ shared ════════════════════
 Mũi tên chỉ đi xuống. db, contact-guard, shared không import gì nội bộ.
```

Luật thêm:
- `shared` chạy được ở cả trình duyệt và Node. Không có code chỉ chạy ở server, không có kiểu Prisma.
- `ui` không biết vai trò hay quyền. Nút nào được hiện là do view gửi xuống (trường `actions`), do server tính.
- `policy` là hàm thuần. Service nạp sẵn dữ liệu cần (ví dụ "GV có dạy lớp này không") rồi truyền vào `can()`. `policy` không đọc DB.
- `packages/domain/src/kernel/` giữ `ServiceContext`, unit of work, `emit()`, registry consumer, lỗi chung, `systemActor()`. Module được import kernel. Kernel không import module nào.

### 2. Gọi đồng bộ giữa module: theo tầng
Module chỉ được gọi service của module ở **tầng thấp hơn**. Muốn tầng thấp phản ứng với tầng cao thì dùng sự kiện (ADR-0003). Nhờ vậy đồ thị gọi không có vòng.

| Tầng | Module |
|---|---|
| 0 | `accounts`, `courses`, `holidays` |
| 1 | `students`, `teachers`, `schedule` |
| 2 | `classes` |
| 3 | `notifications`, `attendance`, `materials`, `grades`, `friendships` |
| 4 | `tuition`, `moderation`, `scans`, `payroll`, `calls`, `leads` |
| 5 | `payments`, `academic`, `invoicing`, `chat`, `imports` |
| 6 | `reports` |

Danh sách này nằm ở `packages/domain/module-tiers.json` và là nguồn duy nhất cho công cụ kiểm (mục 6).

### 3. Bảng module
"Gọi đồng bộ" là các module mà service này được gọi. Mọi module đều dùng `policy` và `audit`, nên bảng không ghi lại. Chi tiết sự kiện xem ADR-0003.

| Module | Sở hữu dữ liệu (bảng chính) | Gọi đồng bộ | Nghe sự kiện | Phát sự kiện | @req |
|---|---|---|---|---|---|
| `accounts` | `User`, `RoleGrant`, `AuthSession`, `TotpSecret`, `TermsAcceptance`, `ProfileMedia` (ảnh đại diện + trạng thái duyệt), tên hiển thị, bio (đã che). Bộ đếm sai mật khẩu (Redis) | — | — | `account.locked`, `account.deactivated` | 2, 3A, 6.1, 7, 9 |
| `students` | `Student` (họ tên, ngày sinh, liên lạc, trình độ, trạng thái + lịch sử trạng thái), `Guardian`, `ParentalConsent` (scan hoặc OTP) | accounts | — | — | 3A, 3B, 3M, 8.1, 8.2 |
| `teachers` | `Teacher`, `Qualification`, `TeacherContract` (khóa file MinIO), `PayRate` | accounts | — | — | 3C, 7, 8.1 |
| `courses` | `Course`, `Lesson` (bài số n, dùng để tìm buổi học bù cùng bài) | — | — | — | 3D, R |
| `holidays` | `Holiday` (cố định, âm lịch chờ xác nhận, ngày nghỉ riêng). Hàm `isHoliday`, `nextWorkingDay` | — | — | `holiday.confirmed` | S |
| `schedule` | `Room`, `ClassSession` (giờ, phòng, GV dạy, bài số, trạng thái), `SessionSeries` (thứ và giờ học của lớp), `RescheduleProposal` (đề xuất dời do nghỉ lễ). Kiểm trùng GV/phòng | holidays, courses | `holiday.confirmed` | `session.rescheduled`, `session.cancelled` | 3E, S, 5 |
| `classes` | `Class` (Đang tuyển / Đang học / Đã kết thúc, sĩ số min/max, `branchId`), `TeacherAssignment`, `Enrollment` (active / reserved / transferred / removed, `origin`, `importBatchId`), `WaitlistEntry` (`leadId` hoặc `studentId`) | students, teachers, courses, schedule | — | `class.created`, `class.opened`, `class.ended`, `class.teacherAssigned`, `class.teacherUnassigned`, `class.seatFreed`, `enrollment.added`, `enrollment.removed`, `enrollment.transferred`, `enrollment.reserved`, `enrollment.resumed` | 3D, Q, R, 5, 7 |
| `attendance` | `AttendanceRecord`, `RosterGuest` (HV học bù ở buổi lớp khác), `SessionConfirmation` (Giáo vụ xác nhận), `CallAttendanceSuggestion` | classes, schedule | `call.ended` | — | 3F, R, 5, 7 |
| `academic` | `MakeupBooking`, `ClassTransfer`, `Reservation`, `AcademicPolicy` (N buổi bù, hạn bảo lưu, phí hủy %, cách xử lý khi hết hạn). Công thức gợi ý hoàn phí (không giữ tiền) | classes, schedule, attendance, courses, students, tuition, notifications | `session.rescheduled`, `session.cancelled` | `reservation.expired` | R, 5, 7, 14.1 |
| `grades` | `Grade` (giữa kỳ, cuối kỳ, thi thử HSK), `TeacherComment` | classes | — | — | 3G, 7, 8.1 |
| `materials` | `Material` (khóa MinIO, tên và mô tả đã che). Cấp link tạm 5 phút | classes | — | — | 3H, 5, 6.1, 9 |
| `tuition` | `TuitionSettings` (bảng giá, giá riêng lớp, quy tắc và mức giảm tối đa, chia đợt, ngày/giờ nhắc, phương thức, lùi hạn ngày nghỉ), `Charge` (đúng 1 cho mỗi enrollment), `Installment`, `Discount`, `ApprovalRequest` (giảm vượt mức, hoàn tiền, xóa khoản thu), `TuitionPayment` + `Receipt`, `Refund`, `BalanceLedger`, `ReminderLog` | classes, courses, students, accounts, holidays, notifications | `enrollment.added`, `class.opened`, `enrollment.transferred`, `enrollment.reserved`, `enrollment.resumed`, `reservation.expired`, `payment.matched`, `payment.overpaid`, `holiday.confirmed` | `tuitionPayment.recorded`, `refund.paid` | I.1–I.4, R, S, 7, 8.1 |
| `payments` | `BankAccountSetting` (sửa phải xác nhận 2FA), `PaymentCode` (theo đợt), `BankTransaction` (dữ liệu thô, unique theo mã giao dịch SePay), `PaymentException` ("Giao dịch chưa khớp", "Cần xử lý"), mốc webhook cuối. Adapter SePay | tuition, notifications | `refund.paid` | `payment.matched`, `payment.overpaid` | I.1, I.5, 7, 9, 9.1 |
| `invoicing` | `InvoiceProviderSetting` (2FA), `Invoice` (nháp / đã phát hành / lỗi phát hành, unique theo `tuitionPaymentId`), `InvoiceBuyer` (HV, phụ huynh, hoặc công ty + MST + địa chỉ), hóa đơn điều chỉnh/thay thế. Adapter nhà cung cấp | tuition, students | `tuitionPayment.recorded`, `refund.paid` | — | U, 7, 8.1, 9.1 |
| `leads` | `Lead` (liên lạc, nguồn, nhu cầu, trạng thái, lý do, người phụ trách), `LeadConsent`, `Appointment`, `PlacementTest`, `TrialBooking` + nhận xét của GV | students, classes, courses, schedule, notifications | — | — | Q, 7, 8.1 |
| `imports` | `ImportBatch` (mã lô, loại mẫu, người nhập, hạn hủy 7 ngày), `ImportRowResult`, file gốc (MinIO, xóa sau 30 ngày) | accounts, students, teachers, courses, classes, tuition, leads | — | — | T, 3M, 8.1 |
| `payroll` | `PayrollPeriod`, `PayrollLine` (số buổi × đơn giá, chụp lại lúc chốt) | attendance, teachers | — | — | 3J, 7, 8.1 |
| `notifications` | `Notification` (người nhận, loại, tham chiếu, đã đọc), `Announcement`, `PushSubscription`. Mỗi kênh là một adapter | accounts, classes, schedule | `session.rescheduled`, `session.cancelled`, `class.seatFreed`, `account.deactivated` | — | 3K, I.4, 4O, S, Q, 5 |
| `reports` | Không sở hữu bảng nghiệp vụ. Chỉ đọc qua service. Xuất Excel (ghi audit) | students, teachers, classes, attendance, tuition, payments, leads, payroll | — | — | 3L, 3M, Q, 7 |
| `friendships` | `FriendRequest`, `Friendship`, `Block`, cài đặt ngưỡng tuổi (mặc định 16) | classes, students, accounts | — | — | 4N, 5, 7 |
| `chat` | `Conversation` (1-1, nhóm lớp, hộp thư Trung tâm, chat trong phòng gọi), `ConversationMember`, `Message` (bản đã che + bản gốc mã hóa, cờ, thu hồi), `MessageAttachment`, `ReadReceipt`. Bộ đệm ghép tin (Redis) | friendships, classes, accounts, moderation, notifications, scans | `class.created`, `class.ended`, `class.teacherAssigned`, `class.teacherUnassigned`, `enrollment.added`, `enrollment.removed`, `enrollment.transferred`, `enrollment.resumed`, `account.deactivated`, `scan.completed` | `message.flagged` | 4O, 4P, 5, 6.1, 6.3, 6.5, 8.1 |
| `calls` | `CallRoom` (tách khỏi `ClassSession`), `CallParticipantLog`, quyền trong phòng (mic, chia sẻ màn hình). Cấp token LiveKit | schedule, classes, holidays, attendance | — | `call.ended` | 4P, 3F, S, R, 5 |
| `moderation` | `ChatViolation` (mỗi tin vi phạm một dòng, đếm 3 lần trong 7 ngày, `alertedAt` báo Chủ TT một lần), `ChatSuspension` (tạm khóa chat). Trang "Tin bị gắn cờ" do chat dựng từ cờ trên `Message` kèm số vi phạm từ moderation (G3-12) | accounts, notifications | `message.flagged` | — | 6.3.4, 6.5, 7 |
| `scans` | `ScanRequest` (cổng quét ảnh/file dùng chung, G5): yêu cầu quét, kết quả, loại phát hiện | accounts (`applyPhotoScan`, `photoScanSource`) | `profilePhoto.submitted` | `scan.completed` | 6.1, 6.3.6 |

Ghi chú:
- Chỉ module sở hữu aggregate mới phát sự kiện của aggregate đó. `academic` làm chuyển lớp và bảo lưu bằng cách gọi `classes`, và `classes` phát `enrollment.*` trong cùng transaction.
- Một màn hình cần dữ liệu từ nhiều module thì ghép ở apps (server component hoặc server action). Ví dụ: hồ sơ HV + lịch sử lớp, lịch của HV có cả buổi bù, trang tin bị gắn cờ. Không cho module tầng dưới gọi lên để ghép.
- Bản ghi tạo từ file nhập đều có `importBatchId`. Module nào nhận dữ liệu nhập thì có `revertImportBatch(ctx, batchId)`, hàm này từ chối nếu đã có dữ liệu phát sinh (T).
- Module nào có dữ liệu thuộc bảng 8.1 thì có `purgeExpired(ctx, now)`. Worker gọi lần lượt từng module.
- Cập nhật G2-05 (19/12/2026): `schedule` giữ `ClassSession` (buổi học cụ thể). Thứ và giờ học của lớp nằm ở `ClassSlot` của `classes` (làm từ G2-03), nên không có bảng `SessionSeries`; `classes` gọi `schedule.syncClassSessions` trong transaction của mình mỗi khi tạo/sửa/mở lớp, đổi GV, kết thúc hoặc hủy lớp. Chưa có bảng `Room`: phòng vẫn là chữ, so trùng bằng `roomKey` (bỏ dấu, chữ thường); bảng phòng làm sau khi cần quản lý phòng. Thời khóa biểu theo vai trò cần tên lớp, GV, ghi danh nên được ghép ở `classes/schedule-service.ts` (tầng trên `schedule`), không ở `schedule`.
- Cập nhật G2-06 (19/12/2026): `attendance` giữ `AttendanceRecord` và `AttendanceSheet`. `SessionConfirmation` gộp vào `AttendanceSheet` (một dòng mỗi buổi: GV điểm danh lúc nào, Giáo vụ xác nhận lúc nào, GV được chép để tính lương), vì xác nhận chỉ có khi đã có phiếu điểm danh. `RosterGuest` làm ở G2-20, `CallAttendanceSuggestion` ở G4-04. `classes` mở cổng `roster-service.ts` (danh sách HV vào ngày học, tên lớp, lớp của HV/GV) cho tầng trên; `schedule` thêm `sessionsByIds`.

### 4. Hợp đồng file của module
Đường dẫn: `packages/domain/src/<module>/`.

| File | Nội dung | Ai được import |
|---|---|---|
| `index.ts` | API công khai: hàm service, kiểu view, mã lỗi, `register()` (đăng ký policy, consumer, job) | apps; module ở tầng cao hơn |
| `schema.ts` | Zod cho dữ liệu vào và ra | Trong module. Kiểu cần dùng thì re-export qua `index.ts` |
| `service.ts` | Use case | `index.ts`, `events.ts`, `jobs.ts` |
| `repo.ts` | Truy cập Prisma qua `ModuleDb<'<module>'>` | Chỉ `service.ts` |
| `policy.ts` | Luật quyền của module, đăng ký vào `packages/policy` | `index.ts` |
| `views.ts` | Chiếu dữ liệu theo vai trò, ví dụ `StudentViewForTeacher` | `service.ts` |
| `events.ts` | Hàm phát (bọc `ctx.emit`, hợp đồng lấy từ `@ttt/shared/events`) và consumer handler (chỉ gọi service) | `index.ts` |
| `jobs.ts` | Tác vụ định kỳ mà worker gọi (nếu có) | `index.ts` |
| `*.test.ts` | Test | — |

Cách viết service:
```ts
export async function addEnrollment(ctx: ServiceContext, input: AddEnrollmentInput): Promise<EnrollmentView>
// ctx = { actor, tx?, now, correlationId, emit }
```
- Dòng đầu tiên kiểm quyền: `policy.assert(ctx.actor, 'classes.enrollment.add', resource)`.
- Parse `input` bằng `schema.ts`. Service là ranh giới cho mọi app.
- Có `ctx.tx` thì dùng chung transaction đó. Không có thì tự mở. Chỉ service điều phối mở transaction, service được gọi thì tham gia vào.
- Kết quả trả về luôn là view, không bao giờ là model Prisma.
- Consumer và job chạy bằng `systemActor('<tên consumer>')`. Actor này có quyền liệt kê rõ trong policy, không bao giờ mượn quyền Chủ TT.

### 5. Luật cứng
1. **Module không đụng dữ liệu của module khác.** Không gọi repo, không truy cập model Prisma, không viết SQL vào bảng của module khác, không import file nào ngoài `index.ts`. Cần dữ liệu thì gọi service. Cần phản ứng thì nghe sự kiện.
2. **Phản ứng chéo module đi qua outbox** (ADR-0003). Gọi đồng bộ chỉ dùng để đọc, hoặc khi một use case cần nhiều module trong cùng transaction. Gọi đồng bộ phải theo tầng ở mục 2.
3. **API chỉ trả view theo vai trò.** Không trả model Prisma. View cho GV không có trường liên lạc (13).

### 6. Kiểm bằng máy
Chọn **dependency-cruiser** làm công cụ chính. Script `pnpm check:deps` chạy trong CI và pre-commit. Lý do chọn: một công cụ kiểm được cả chiều package, ranh giới module, tầng và vòng phụ thuộc. Nó còn vẽ được sơ đồ cho tài liệu. ESLint `no-restricted-imports` chỉ so theo mẫu chuỗi, không diễn tả được "cùng module" hay "không có vòng".

Bốn lớp kiểm:
1. **`package.json`:** mỗi package chỉ khai báo dependency nội bộ có trong bảng mục 1. pnpm cài kiểu cô lập nên import package không khai báo sẽ lỗi ngay.
2. **dependency-cruiser** (`.dependency-cruiser.cjs`, đọc `module-tiers.json` để sinh luật tầng):
```js
// Rút gọn. Bản đầy đủ ở .dependency-cruiser.cjs (G1-02).
forbidden: [
  { name: 'no-circular', from: {}, to: { circular: true } },
  { name: 'module-public-api-only',
    from: { path: '^packages/domain/src/([^/]+)/' },
    to: { path: '^packages/domain/src/[^/]+/',
          pathNot: ['^packages/domain/src/$1/', '^packages/domain/src/[^/]+/index\\.ts$', '^packages/domain/src/kernel/'] } },
  { name: 'repo-only-from-service',
    from: { path: '^packages/domain/src/', pathNot: '/(service|repo)\\.ts$|\\.test\\.ts$' },
    to: { path: '^packages/domain/src/[^/]+/repo\\.ts$' } },
  { name: 'db-only-in-repo-kernel-audit',
    from: { pathNot: '^packages/(db|audit)/|^packages/domain/src/(kernel/|[^/]+/repo\\.ts$)' },
    to: { path: '^packages/db/' } },
  // + mỗi package theo bảng mục 1, + mỗi tầng theo module-tiers.json
]
```
3. **Kiểu TypeScript:** `packages/db` có bảng `modelOwner` (model → module) và kiểu `ModuleDb<M>` = `Pick<Prisma.TransactionClient, ModelsOf<M>>`. `repo.ts` của `tuition` nhận `ModuleDb<'tuition'>`. Gọi `db.bankTransaction` trong đó là lỗi biên dịch. `$queryRaw` không có trong `ModuleDb`.
4. **Test:** mỗi model trong Prisma DMMF có đúng một chủ trong `modelOwner`. Mỗi module trong `module-tiers.json` có thư mục và `index.ts`.

## Phương án đã cân nhắc
- **ESLint `eslint-plugin-boundaries` hoặc `no-restricted-imports`:** báo lỗi ngay trong editor, nhưng không bắt được vòng phụ thuộc và luật tầng. Có thể thêm sau để báo sớm, nhưng dependency-cruiser vẫn là nguồn duy nhất.
- **Nx module boundaries:** mạnh, nhưng phải đổi từ Turborepo sang Nx. Loại.
- **Mỗi module một package riêng:** pnpm tự chặn import trái phép, nhưng phải có 23 `package.json` và build chậm hơn. Loại. Nếu sau này cần tách module ra thì xem lại.
- **Mỗi module một schema Postgres riêng:** ranh giới chặt hơn, nhưng Prisma xử lý quan hệ khóa ngoại giữa nhiều schema khá phiền. Dùng `ModuleDb<M>` là đủ.

## Hệ quả
- Tốt: 3 người viết code chạy song song theo module mà không đụng nhau. Chuyển một module thành service sau này chỉ cần thay `index.ts` bằng client.
- Phải chịu: một số màn hình phải ghép dữ liệu ở apps. Một số phản ứng phải đi qua sự kiện, nên có trễ vài giây (ADR-0003).
- Đổi tầng hoặc thêm module là đổi ADR này và `module-tiers.json`, do `ecc:architect` duyệt.
