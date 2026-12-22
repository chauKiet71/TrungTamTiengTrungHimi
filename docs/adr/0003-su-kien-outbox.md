# ADR-0003: Sự kiện qua outbox và danh mục sự kiện

- Trạng thái: Đã duyệt (17/12/2026)
- Ngày: 17/12/2026
- Người soạn: ecc:architect
- Người duyệt: Chủ TT
- Liên quan: requirement 3D, 5, I.4, I.5, R, S, U, 8.1, 9.1, 13; plan 1.3 (luật 2), G2-04; ADR-0002

## Bối cảnh
- Nhiều phản ứng chéo module: xếp lớp thì vào nhóm chat và sinh học phí, tiền về thì ghi khoản đóng rồi tạo hóa đơn nháp (3D, I.5, U).
- Phản ứng không được mất khi worker hoặc server khởi động lại (G2-04). Không được làm hai lần: hóa đơn không trùng (U), khoản đóng không trùng (I.5).
- Webhook SePay phải lưu dữ liệu thô dù phần ghi học phí có lỗi (I.5).
- Dữ liệu cá nhân có hạn lưu 12 tháng và phải ẩn danh hóa (8.1). Bảng kỹ thuật không được giữ dữ liệu cá nhân sót lại.

## Quyết định

### 1. Ghi outbox trong cùng transaction
- Service gọi `ctx.emit(event)` bên trong unit of work. Dòng outbox được ghi trong cùng transaction với thay đổi nghiệp vụ. Rollback thì không có sự kiện.
- Chỉ module sở hữu aggregate được phát sự kiện của aggregate đó. Apps không bao giờ phát sự kiện.
- Bảng `Outbox`: `seq` (bigserial, dùng để sắp thứ tự), `eventId` (UUIDv7), `type`, `version`, `aggregateId`, `payload` (jsonb), `actorKind`, `actorId`, `correlationId`, `occurredAt`, `dispatchedAt`.

Phong bì sự kiện:
```ts
type EventEnvelope<T extends string, V extends number, P> = {
  eventId: string; type: T; version: V; aggregateId: string;
  occurredAt: string;                       // ISO, UTC
  actor: { kind: 'user' | 'system'; id: string };
  correlationId: string;                    // id request gốc
  payload: P;
};
```
- Hợp đồng (Zod) của mọi sự kiện nằm ở `packages/shared/src/events/`. Consumer chỉ import hợp đồng, không import module phát. Nếu không như vậy sẽ có vòng: `calls` gọi `attendance`, còn `attendance` nghe `call.ended`.

### 2. Phát: ít nhất một lần (at-least-once)
Dispatcher chạy trong `apps/worker`:
1. Thức dậy khi có `NOTIFY outbox_new`. Nếu không có thì vẫn tự hỏi lại DB mỗi 1 giây.
2. `SELECT ... WHERE dispatchedAt IS NULL ORDER BY seq LIMIT 100 FOR UPDATE SKIP LOCKED`.
3. Với mỗi consumer đã đăng ký cho đúng (`type`, `version`): thêm job vào hàng BullMQ của consumer đó với `jobId = <eventId>__<consumer>`. BullMQ không cho dấu `:` trong jobId. jobId cố định giúp BullMQ bỏ job trùng.
4. Đặt `dispatchedAt = now()` rồi commit. Sự kiện không có consumer nào thì vẫn đánh dấu đã phát.
- Nếu worker chết giữa bước 3 và 4 thì sự kiện được phát lại. Việc này chấp nhận được vì consumer idempotent.
- Dispatcher ghi nhịp chạy vào `JobHeartbeat` (G1-15). Cách làm (G2-04): vòng phát liên tục lo độ trễ; tác vụ lịch `event-dispatch` chạy mỗi phút, gọi cùng hàm phát và ghi nhịp. Hơn 10 phút không có nhịp thì ô "Tình trạng hệ thống" báo.

### 3. Nhận: consumer idempotent
- Tên consumer: `<module>.<việc>`, ví dụ `tuition.createCharge`. Một consumer xử lý một loại sự kiện.
- **Khóa idempotent = `eventId` + tên consumer**, lưu ở bảng `ConsumedEvent` (khóa chính kép).
- Consumer chạy trong một transaction: `INSERT ConsumedEvent ... ON CONFLICT DO NOTHING`. Không chèn được thì dừng. Chèn được thì gọi service của chính module, rồi commit.
- Lớp chặn thứ hai là ràng buộc unique nghiệp vụ: `Charge.enrollmentId`, `TuitionPayment.bankTransactionId`, `Invoice.tuitionPaymentId`, `ReminderLog(installmentId, dueDate)`, `BankTransaction.sepayId`.
- Gọi dịch vụ bên ngoài (phát hành hóa đơn, gửi push, LiveKit) **không** làm trong consumer. Consumer chỉ ghi DB và đặt trạng thái chờ (ví dụ hóa đơn "nháp"). Một job BullMQ riêng gọi ra ngoài, có `jobId` cố định, có trạng thái nghiệp vụ ("Lỗi phát hành"), và có job quét bù những bản ghi còn treo.

### 4. Thứ tự
- Không có thứ tự toàn cục. Mỗi consumer có một hàng đợi, chạy `concurrency 1`, nên gần như đúng thứ tự `seq`. Nhưng khi thử lại thì thứ tự bị đảo. **Không được dựa vào thứ tự.**
- Consumer kiểu đồng bộ thành viên (nhóm chat) thì đối chiếu với trạng thái hiện tại qua service của module chủ, không làm theo payload. Kết quả đúng dù sự kiện đến theo thứ tự nào.
- Consumer về tiền: mỗi sự kiện là một sự việc riêng có khóa unique. Thiếu dữ liệu tiền đề thì ném `RetryableError` để thử lại sau, không đoán. Ví dụ: `enrollment.transferred` đến trước khi đã có khoản thu của enrollment cũ.
- Payload không phải toàn bộ trạng thái. Cần trạng thái mới nhất thì gọi service.

### 5. Thử lại và dead-letter
- `RetryableError` và lỗi không rõ loại: thử lại 8 lần, cách nhau 30 giây, 2 phút, 10 phút, 30 phút, 1 giờ, 3 giờ, 6 giờ, 12 giờ. Tổng khoảng 23 giờ.
- `PermanentError` (payload sai schema, vi phạm bất biến): chuyển thẳng sang dead-letter.
- Bảng `DeadLetter`: `eventId`, `consumer`, `attempts`, `errorCode`, `errorMessage` (đã lọc, không có payload, không có dữ liệu cá nhân, theo 9.1), `firstFailedAt`, `lastFailedAt`, `resolvedAt`.
- Ô "Tình trạng hệ thống" (9.1): có từ 1 dead-letter chưa xử lý thì vàng, có cái tồn quá 24 giờ thì đỏ.
- Phát lại bằng `pnpm events:replay --event <id> --consumer <name>`. Lệnh chạy trong container worker và ghi audit. Không có giao diện, không có API.
- Cách làm (G2-04): lệnh phát lại gọi consumer trực tiếp, không qua hàng đợi, nên có kết quả ngay. Consumer đã xử lý rồi thì không làm lại. Thành công thì đóng dead-letter; vẫn lỗi thì tăng `attempts`. Mỗi lần chạy ghi audit `event.replayed` (tác vụ hệ thống `worker.events-replay`). Trong container: `node dist/cli-replay.js --event <id> --consumer <name>`.

### 6. Quy tắc payload
- **Chỉ được chứa:** ID (UUID), giá trị enum, số tiền (`amountVnd`, số nguyên đồng), số buổi, ngày (`YYYY-MM-DD` theo giờ Việt Nam), thời điểm (ISO, UTC).
- **Cấm:** họ tên, tên hiển thị, SĐT, email, địa chỉ, ngày sinh, thông tin phụ huynh, tên công ty hoặc MST, nội dung tin nhắn, tên file, nội dung chuyển khoản, mọi chữ do người dùng tự gõ (kể cả lý do), token, khóa.
- Lý do cấm: `Outbox`, `ConsumedEvent`, `DeadLetter` và log lỗi không nằm trong job ẩn danh hóa của 8.1. Nếu có tên trong payload thì 12 tháng sau tên đó vẫn còn sót lại. Consumer cần thêm dữ liệu thì gọi service của module chủ bằng system actor, qua policy.
- Kiểm bằng máy: mọi schema sự kiện dùng `.strict()`. Có test duyệt mọi schema: mỗi trường chuỗi phải là `uuid`, `date`, `datetime` hoặc `enum`.

### 7. Đặt tên và version
- Tên: `<aggregate>.<động từ quá khứ>`, cả hai phần viết camelCase, aggregate ở số ít. Ví dụ `enrollment.added`, `class.teacherAssigned`, `tuitionPayment.recorded`.
- Có `type` và `version` (số nguyên, bắt đầu từ 1). Thêm trường tùy chọn thì giữ version. Bỏ trường, đổi tên trường hoặc đổi nghĩa thì tăng version.
- Khi tăng version: chỉ phát version mới. Giữ schema cũ đến khi outbox không còn dòng cũ chưa phát và không còn dead-letter của version cũ, rồi mới xóa.
- Thêm hoặc đổi sự kiện thì sửa danh mục dưới đây trong cùng PR, do `ecc:architect` duyệt.

### 8. Khi nào dùng outbox, khi nào dùng BullMQ trực tiếp
- **Outbox:** sự việc nghiệp vụ đã xảy ra và module khác cần phản ứng.
- **BullMQ trực tiếp:** việc kỹ thuật không đổi dữ liệu của module khác. Gồm quét OCR, gửi push, gọi API hóa đơn, đối soát SePay, nhắc học phí, dọn theo hạn. Job gắn với một thay đổi DB thì thêm vào hàng sau khi commit, dùng `jobId` cố định, và phải có job quét bù.

### 9. Lưu và dọn
- `Outbox` đã phát và `ConsumedEvent`: xóa sau 30 ngày (cùng hạn với nhật ký ứng dụng ở 8.1).
- `DeadLetter`: giữ đến khi xử lý xong, sau đó giữ thêm 30 ngày.
- Việc dọn do job retention (G6-06) làm. Riêng phần sự kiện thì worker tự dọn từ G2-04: tác vụ `event-cleanup` chạy 03:30 mỗi ngày, xóa outbox đã phát, `ConsumedEvent` và dead-letter đã xử lý quá 30 ngày.

### 10. Ngân sách độ trễ
Từ webhook đến lúc trang HV đổi trạng thái phải ≤ 5 giây (13). Đường đi qua 2 bước outbox: `payment.matched` → `tuitionPayment.recorded` → realtime. Nhờ `NOTIFY`, mỗi bước dưới 1 giây. G2-16 phải có test đo độ trễ này. **G2-16 (chốt tạm):** `payments` gọi `tuition.recordBankPayment` đồng bộ ngay trong transaction lưu giao dịch (đúng chiều tầng payments → tuition), nên khoản đóng có ngay khi webhook trả 200, không còn khoảng hở giữa "khớp" và "ghi nhận". `payment.matched` vẫn phát cho các consumer sau này. Trang thanh toán của HV hỏi lại mỗi 3 giây (G2-15) cho tới khi có realtime (G3), test e2e đo từ webhook tới lúc trang đổi trạng thái.

## Phương án đã cân nhắc
- **EventEmitter trong tiến trình, phát sau khi commit:** mất sự kiện khi tiến trình chết. Loại.
- **Thêm job BullMQ ngay trong transaction:** Redis không chung transaction với Postgres. Có thể thêm job rồi rollback, hoặc commit mà chưa kịp thêm job. Loại.
- **Postgres LISTEN/NOTIFY làm kênh chính:** không lưu lại, không có ai nghe là mất. Chỉ dùng để đánh thức dispatcher.
- **Debezium/CDC hoặc Kafka:** quá nặng cho 1 VPS 8 GB. Loại.
- **Exactly-once:** không có cách nào làm được thật sự. Chọn at-least-once kèm consumer idempotent.

## Hệ quả
- Tốt: không mất phản ứng khi restart. Thêm tính năng chỉ cần thêm consumer, không sửa module phát (plan 1.3).
- Phải chịu: dữ liệu khớp nhau sau vài giây. Ví dụ khoản thu hiện ra 1–3 giây sau khi xếp lớp, nên giao diện phải có trạng thái "đang tạo khoản thu". Thêm 3 bảng kỹ thuật. Viết consumer tốn công hơn gọi hàm trực tiếp.

## Danh mục sự kiện (v1)
Mọi payload có thêm phong bì ở mục 1. `?` là trường tùy chọn.

| Sự kiện | v | Phát bởi | Khi nào | Payload | Consumer → làm gì | @req |
|---|---|---|---|---|---|---|
| `class.created` | 1 | classes | Admin tạo lớp xong | `classId`, `courseId`, `branchId` | `chat.createClassGroup` → tạo nhóm chat lớp (tên lớp lấy qua service `classes`) | 3D |
| `class.opened` | 1 | classes | Lớp chuyển từ "Đang tuyển" sang "Đang học" | `classId`, `openedOn` | `tuition.billOpenedClass` → tạo khoản thu và các đợt cho mọi enrollment `billing=auto` chưa có khoản thu | Q, I.2 |
| `class.ended` | 1 | classes | Lớp chuyển sang "Đã kết thúc" | `classId`, `endedOn` | `chat.freezeClassGroup` → nhóm chỉ đọc | 3D, 5 |
| `class.cancelled` | 1 | classes | Hủy lớp "Đang tuyển" chưa có HV nào (thêm ở G2-03) | `classId`, `cancelledOn` | `chat.freezeClassGroup` → nhóm chỉ đọc (lớp chưa có HV nên không có khoản thu nào cần xử lý) | 3D |
| `class.teacherAssigned` | 1 | classes | Gán GV cho lớp, kể cả gán GV thay người nghỉ việc | `classId`, `teacherId`, `userId` | `chat.syncClassMembers` → GV vào nhóm | 3D, 5 |
| `class.teacherUnassigned` | 1 | classes | Bỏ gán GV | `classId`, `teacherId`, `userId` | `chat.syncClassMembers` → GV rời nhóm | 3D, 5 |
| `class.seatFreed` | 1 | classes | Lớp đã đủ sĩ số có chỗ trống, và danh sách chờ không rỗng | `classId`, `freeSeats`, `waitlistCount` | `notifications.notifyStaff` → báo Giáo vụ | Q |
| `enrollment.added` | 1 | classes | Thêm HV vào lớp (tay, từ lead, từ file nhập). **Không** phát khi chuyển lớp hay quay lại sau bảo lưu | `enrollmentId`, `classId`, `studentId`, `userId`, `origin` (`manual`/`lead`/`import`), `billing` (`auto`/`none`), `importBatchId?` | `chat.syncClassMembers` → vào nhóm, xem được lịch sử. `tuition.createCharge` → nếu `billing=auto` và lớp "Đang học": tạo khoản thu và đợt theo bảng giá. Đã qua ngày nhắc thì nhắc ngay | 3D, I.2, I.4, Q, T, 5 |
| `enrollment.removed` | 1 | classes | Rút HV khỏi lớp | `enrollmentId`, `classId`, `studentId`, `userId`, `reason` (`withdrawn`/`removedByAdmin`/`reservationExpired`) | `chat.syncClassMembers` → rời nhóm | 5 |
| `enrollment.transferred` | 1 | classes (do academic gọi) | Chuyển lớp giữa khóa xong (G2-21) | `transferId`, `studentId`, `userId`, `fromEnrollmentId`, `fromClassId`, `toEnrollmentId`, `toClassId`, `sessionsRemaining`, `toSessionsPlanned`, `effectiveOn` | `chat.syncClassMembers` (G3) → rời nhóm cũ, vào nhóm mới. **Tiền đã tính đồng bộ** trong cùng transaction của academic (G2-21, chốt tạm): quy số buổi còn lại × đơn giá buổi lớp cũ ra tiền, trả trước cho lớp mới; đắt hơn thì sinh khoản đóng thêm, rẻ hơn thì ghi vào sổ số dư | R, 5 |
| `enrollment.reserved` | 1 | classes (do academic gọi) | Bắt đầu bảo lưu (G2-21) | `reservationId`, `enrollmentId`, `studentId`, `userId`, `classId`, `sessionsRemaining`, `startsOn`, `expiresOn` | `chat.syncClassMembers` (G3) → rời nhóm lớp. Tiền đã giữ đồng bộ (G2-21): tiền chưa học vào sổ số dư; HV không còn lớp nào thì thành "Bảo lưu" nên nhắc học phí tự dừng | R, I.4, 5 |
| `enrollment.resumed` | 1 | classes (do academic gọi) | HV quay lại sau bảo lưu (G2-21) | `reservationId`, `studentId`, `userId`, `previousEnrollmentId`, `enrollmentId`, `classId`, `sessionsPlanned` | `chat.syncClassMembers` (G3) → vào nhóm lớp mới. Tiền đã tính đồng bộ (G2-21): trừ số dư vào khoản thu mới, thiếu thì đóng thêm, nhắc như thường | R, 5 |
| `reservation.expired` | 1 | academic | Hết hạn bảo lưu mà HV chưa quay lại (job `academic-sweep` hằng ngày, G2-21) | `reservationId`, `enrollmentId`, `studentId`, `outcome` (`keepBalance`/`partialRefund`/`cancel`) | Chưa có consumer: job đã xử lý đồng bộ (`keepBalance`: bút toán ghi chú 0đ; `partialRefund`: đề xuất hoàn chờ Chủ TT duyệt; `cancel`: bút toán hủy số dư) và báo Chủ TT, Giáo vụ | R, 14.1 |
| `session.rescheduled` | 1 | schedule | Giáo vụ xác nhận dời buổi (do nghỉ lễ hoặc dời tay) | `sessionId`, `classId`, `fromStartsAt`, `toStartsAt`, `toEndsAt`, `cause` (`holiday`/`manual`), `holidayId?` | `notifications.notifyClass` → báo HV và GV của lớp. `academic.reviewMovedMakeups` (G2-20) → buổi bù đã xếp vào buổi này được đánh dấu "cần Giáo vụ xem lại" và báo HV học bù giờ mới | S, 3E, 5 |
| `session.cancelled` | 1 | schedule | Admin báo nghỉ một buổi | `sessionId`, `classId`, `startsAt`, `cause` (`holiday`/`manual`) | `notifications.notifyClass` → báo lớp. `academic.recheckMakeups` (G2-20) → hủy buổi bù xếp vào buổi này, bỏ HV khỏi buổi, báo HV; quyền học bù tự trả lại | 3E, R |
| `holiday.confirmed` | 1 | holidays | Ngày nghỉ có hiệu lực: ngày cố định và ngày nghỉ riêng khi lưu, ngày âm lịch khi Giáo vụ xác nhận | `holidayId`, `startDate`, `endDate` | `notifications.holidayAdded` → báo Chủ TT và Giáo vụ (trừ người thêm) kèm số buổi rơi vào ngày nghỉ. `tuition.shiftDueDates` → nếu quy tắc đang bật: lùi hạn sang ngày làm việc kế tiếp, tính lại ngày nhắc. (G2-19: schedule không cần consumer: danh sách buổi bị ảnh hưởng và đề xuất nối cuối khóa không trùng GV/phòng tính trực tiếp từ ngày nghỉ đã chốt, nên lớp tạo sau cũng hiện) | S, I.4 |
| `payment.matched` | 1 | payments | Một giao dịch tiền vào khớp một đợt (qua webhook, đối soát, hoặc Giáo vụ gán tay) | `bankTransactionId`, `installmentId`, `amountVnd` (phần ghi vào đợt), `matchedBy` (`webhook`/`reconcile`/`manual`), `receivedAt` | `tuition.recordBankPayment` (gọi đồng bộ trong transaction của payments từ G2-16, sự kiện phát sau khi đã ghi) → tạo khoản đóng (unique `bankTransactionId`), cập nhật đợt. Đóng đủ thì nhắc của đợt tự hủy | I.5, I.2 |
| `payment.overpaid` | 1 | payments | Chuyển thừa, hoặc chuyển vào đợt đã đóng đủ hay khoản thu đã hủy | `bankTransactionId`, `studentId`, `installmentId`, `excessAmountVnd`, `kind` (`excess`/`closedInstallment`/`cancelledCharge`) | `tuition.creditOverpayment` (chưa có consumer đến khi có sổ số dư G2-21; G2-16 chỉ phát sự kiện và đưa vào "Cần xử lý") → ghi có vào sổ số dư, lý do "tiền thừa SePay". Giáo vụ xử lý tiếp ở trang "Cần xử lý" | I.5, R |
| `tuitionPayment.recorded` | 1 | tuition | Ghi nhận một khoản đóng: tiền mặt, chuyển khoản đã khớp, hoặc trừ từ số dư. Thông báo kèm biên nhận cho HV gửi đồng bộ ngay trong use case này | `tuitionPaymentId`, `receiptId`, `chargeId`, `installmentId`, `studentId`, `userId`, `amountVnd`, `method` (`cash`/`bankTransfer`/`balance`), `installmentStatus` (`paid`/`partial`) | `invoicing.createDraft` → tạo đúng 1 hóa đơn nháp (unique `tuitionPaymentId`), tự phát hành nếu Chủ TT bật. Với `method=balance`: chờ kế toán chốt. `realtime.pushPaymentStatus` → trang thanh toán của HV đổi trạng thái | I.2, I.3, I.5, U |
| `refund.paid` | 1 | tuition | Giáo vụ ghi nhận đã chi tiền hoàn, sau khi Chủ TT duyệt | `refundId`, `studentId`, `chargeId?`, `amountVnd`, `source` (`withdrawal`/`overpayment`/`reservationExpiry`), `bankTransactionId?` | `invoicing.createAdjustment` → khoản thu đã có hóa đơn phát hành thì lập hóa đơn điều chỉnh hoặc thay thế. `payments.resolveOverpayment` → nếu `source=overpayment` thì đóng mục "Cần xử lý" | R, U, I.5 |
| `bankAccount.changed` | 1 | tuition | Chủ TT đổi tài khoản ngân hàng nhận học phí (đã xác nhận lại 2FA, G2-12) | `changedById` (không mang số tài khoản) | `notifications.notifyOwners` → báo mọi tài khoản Chủ TT (G2-13) | I.1 |
| `profilePhoto.reviewed` | 1 | accounts | Chủ TT/Giáo vụ duyệt hoặc từ chối ảnh đại diện (G2-09) | `photoId`, `userId`, `decision` (`approved`/`rejected`; lý do từ chối không đi theo sự kiện) | `notifications.photoReviewed` → báo người gửi ảnh (G2-13) | 6.1 |
| `profilePhoto.submitted` | 1 | accounts | HV/GV gửi ảnh đại diện mới (G5-04; ảnh của Chủ TT/Giáo vụ tự duyệt nên không phát) | `photoId`, `userId` | `scans.scanProfilePhoto` → tạo yêu cầu quét OCR/QR (lấy khóa file qua service `accounts`, bỏ qua nếu ảnh đã bị thay) | 6.1, 6.3.6 |
| `scan.completed` | 1 | scans | Worker quét xong một ảnh/file trong hàng đợi quét (G5-01), hoặc hết lượt thử mà vẫn lỗi | `scanId`, `subjectType` (`profilePhoto`, `chatMessage`), `subjectId`, `verdict` (`clean`/`hit`/`failed`), `findings[]` (loại phát hiện, không có chữ trích ra) | Không có consumer cho ảnh đại diện: `scans` gọi `accounts.applyPhotoScan` đồng bộ trong cùng transaction ghi kết quả (accounts ở tầng thấp hơn), `clean` thì tự duyệt (phát `profilePhoto.reviewed`), `hit`/`failed` thì ảnh vẫn ẩn và vào hàng duyệt. `chat.applyFileScan` (G5-04) → tệp chat sạch thì hiện; trúng thì giữ ẩn, thêm cờ OCR_HIT và phát `message.flagged` (`ocrHit`); lỗi thì giữ ẩn chờ Chủ TT (`chat` ở tầng cao hơn `scans` nên nghe sự kiện) | 6.1, 6.3.6 |
| `account.locked` | 1 | accounts | Admin khóa tài khoản. Phiên web bị hủy ngay trong transaction này | `userId` | `realtime.disconnectUser` → ngắt mọi socket | 3A |
| `account.deactivated` | 1 | accounts | Tài khoản bị vô hiệu: HV nghỉ hoặc hoàn thành, GV nghỉ việc, rút lại đồng ý | `userId`, `role` (`student`/`teacher`/`staff`), `reason` (`withdrawn`/`completed`/`resigned`/`consentWithdrawn`) | `chat.applyDeactivation` → rời mọi nhóm lớp, mọi chat 1-1 chuyển chỉ đọc. `realtime.disconnectUser`. `notifications.notifyStaff` → nếu là GV: báo Giáo vụ các lớp đang học cần gán GV mới | 5, 8.2 |
| `message.flagged` | 1 | chat | Tin bị gắn cờ: che SĐT hoặc liên lạc, SUSPICIOUS, OCR_HIT, hoặc bị che lại khi ghép tin | `messageId`, `conversationId`, `senderUserId`, `phoneMasked`, `contactMasked`, `suspicious`, `ocrHit`, `joined` (boolean, vì payload không chứa mảng), `flaggedAt` | `moderation.recordFlag` → che SĐT/liên lạc hoặc OCR trúng thì ghi một lần vi phạm (SUSPICIOUS chỉ hiện ở trang "Tin bị gắn cờ", không tính vi phạm). Đủ 3 lần trong 7 ngày thì báo Chủ TT một lần (G3-12) | 6.3.4, 6.3.7, 6.5 |
| `call.ended` | 1 | calls | Phòng gọi của buổi học đóng (hết khung giờ hoặc mọi người đã rời) | `callRoomId`, `sessionId`, `classId`, `endedAt`, `participants[]` {`userId`, `firstJoinedAt`, `lastLeftAt`, `totalSeconds`} | `attendance.storeCallSuggestion` → lưu gợi ý điểm danh để Giáo vụ đối chiếu khi xác nhận buổi | 3F, 4P |

Consumer `realtime.*` thực chất chạy trong worker và publish sang Redis. `apps/realtime` subscribe kênh đó. Mất tin pub/sub thì giao diện vẫn tự tải lại khi người dùng thao tác tiếp.

## Đã cân nhắc nhưng không phát

| Tên gợi ý | Quyết định | Lý do và cách thay thế |
|---|---|---|
| `cash.recorded` | Gộp vào `tuitionPayment.recorded` (`method=cash`) | Hóa đơn cần một nguồn duy nhất cho "khoản đóng" để không phát hành trùng (U) |
| `refund.approved` | Đổi thành `refund.paid` | Sổ số dư và hóa đơn điều chỉnh chỉ thay đổi khi tiền đã chi (R). Bước duyệt nằm trong `tuition` |
| `teacher.assigned` | Đổi thành `class.teacherAssigned` / `class.teacherUnassigned` | Việc gán GV thuộc aggregate `Class` |
| `student.deactivated` | Đổi thành `account.deactivated` | GV nghỉ việc cũng cần sự kiện này (5) |
| `attendance.confirmed` | Không phát | `payroll` đọc đồng bộ các buổi đã xác nhận lúc tính lương (3J). Đọc lúc tính thì vẫn đúng khi Giáo vụ sửa xác nhận |
| `makeup.scheduled` | Không phát | `academic` gọi `schedule.addSessionGuest` trong cùng transaction (Chốt tạm G2-20: khách của buổi nằm ở schedule, tầng thấp, để classes và attendance cùng đọc được). Lịch của HV và danh sách điểm danh đọc từ đó (R) |
| `installment.overdue` | Không phát | Quá hạn chỉ đổi trạng thái và không nhắc thêm (I.4). Danh sách công nợ đọc thẳng từ `tuition` |
| `payment.unmatched` | Không phát | Chỉ cần vào danh sách "Giao dịch chưa khớp" của `payments` (I.5) |
| `lead.converted` | Không phát | Chuyển lead là use case đồng bộ trong `leads`. `enrollment.added` đã đủ cho `tuition` và `chat` (Q) |
| `invoice.issued` / `invoice.failed` | Không phát | HV xem hóa đơn trong tài khoản. "Lỗi phát hành" là trạng thái trong `invoicing`, ô tình trạng đọc thẳng (U, 9.1) |
| `message.sent` | Không qua outbox | Tin đi qua Socket.IO ngay. Push là việc best-effort mà `chat` thêm vào hàng sau khi commit |
