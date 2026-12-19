# Kế hoạch triển khai: Hệ thống quản lý nội bộ trung tâm tiếng Trung

> Phiên bản 1.6, ngày 17/12/2026. Bản 1.6 ghi kết quả G1-01 (ADR) và G1-02 (monorepo), sửa theo ADR: ai phát sự kiện nào, hợp đồng sự kiện ở `packages/shared`, đề xuất dời buổi nghỉ lễ ở `schedule`, hóa đơn chỉ nghe `tuitionPayment.recorded`. Chi tiết ở [docs/adr](adr/README.md).
> Bản 1.5 thêm mục 2A (giao diện và trải nghiệm cho cả 4 vai trò), task G1-00 chọn hướng giao diện, G2-23 chấm điểm UX, và tiêu chí UX trong cổng chất lượng.
> Bản 1.4 lấp 8 chỗ hở khi so lại với requirement v1.6: xóa audit log sau 12 tháng mà vẫn "chỉ ghi thêm", cuộc gọi trong ngày nghỉ và buổi học bù, lớp "Đang tuyển" chưa sinh học phí, nhịp chạy cho ô tình trạng, hạn lưu file Excel và nhật ký ứng dụng, nhập lead, thông tin người mua trên hóa đơn, báo cáo tuyển sinh của Giáo vụ.
> Bản 1.3: Dựa trên [requirements.md](requirements.md) v1.6: học phí và SePay (v1.4); tuyển sinh, học bù/chuyển lớp/bảo lưu/hoàn phí, lịch nghỉ lễ, nhập dữ liệu, bảo vệ HV dưới 16 tuổi, giám sát (v1.5); các quyết định đã chốt ở mục 14.1 (v1.6): hóa đơn điện tử bắt buộc, lưu dữ liệu 12 tháng, không tài khoản phụ huynh, không gửi cảnh báo ra ngoài.
> Mã task dạng `G1-03` = giai đoạn 1, task 3. Cột "Mục YC" trỏ về mục trong tài liệu yêu cầu.

## 1. Kiến trúc chọn: modular monolith trong monorepo

**Lý do:** dưới 200 HV và 1 VPS thì microservice là quá sức. Nhưng chat realtime, video và quét file có tải khác hẳn web, nên tách thành **tiến trình riêng** dùng chung code qua package. Sau này cần mở rộng (thêm cơ sở, thêm cổng thanh toán, tách LiveKit sang máy khác) thì chỉ thêm module hoặc dời một container, không phải viết lại.

### 1.1 Sơ đồ

```
   SePay ──webhook (API key)──┐
                              ▼
                 ┌──────────── Caddy (HTTPS, noindex, robots) ────────────┐
                 │                                                         │
          apps/web (Next.js)        apps/realtime (Socket.IO)     LiveKit + TURN
          UI + API + Server Actions  chat, đã xem, đang gõ         (video tự host)
          /api/webhooks/sepay              ▲
                 │                         │ Redis pub/sub (trạng thái thanh toán,
                 │                         │ ngắt kết nối khi khóa tài khoản)
                 └──────┬──────────────────┘
                        │  dùng chung packages/*
        ┌───────────────┼──────────────────┬──────────────┐
   PostgreSQL        Redis               Kho file S3  apps/worker (BullMQ)
   (Prisma)    (pub/sub, hàng đợi,     (file, ảnh)    quét OCR/QR, push, outbox,
               rate limit, presence)                   xóa theo hạn lưu,
                                                       nhắc học phí, đối soát SePay ──API──▶ SePay
```

`/api/webhooks/sepay` là đường dẫn duy nhất không cần đăng nhập (requirement mục 9 và I.5).

Thêm GlitchTip (theo dõi lỗi tự host, mục 9.1) chạy chung VPS. Chi tiết quyết định ở [ADR-0001](adr/0001-modular-monolith.md).

Redis là thành phần thêm so với mục 11 của tài liệu yêu cầu: cần cho Socket.IO adapter, hàng đợi BullMQ, rate limit đăng nhập và trạng thái online. Nhẹ, chạy chung VPS.

### 1.2 Cấu trúc thư mục

```
apps/
  web/            Next.js App Router: trang + route handler + server action
  realtime/       Socket.IO, xác thực bằng phiên của web, Redis adapter
  worker/         BullMQ: scan (G5), push, retention (8.1), outbox dispatcher,
                  nhắc học phí (I.4), đối soát SePay (I.5). Tác vụ định kỳ chạy theo giờ Asia/Ho_Chi_Minh
packages/
  db/             Prisma schema, migration, seed, trigger chặn sửa audit log
  policy/         Lớp phân quyền dùng chung: can(actor, action, resource)
  contact-guard/  Bộ che liên lạc, thuần TypeScript, không phụ thuộc DB
  audit/          Ghi audit log (chỉ insert)
  crypto/         AES-256-GCM cho bản gốc tin nhắn, quản lý khóa
  domain/         Các module nghiệp vụ (xem 1.3)
  shared/         Zod schema, kiểu dữ liệu, hằng số, mã lỗi
  ui/             Component shadcn/ui dùng chung
infra/
  docker-compose.yml, Caddyfile, livekit.yaml, backup/
tests/
  policy-matrix/  Ca test cho từng ô mục 7
  contact-guard/  Ca lách 6.2 + bộ 300 câu không che nhầm 6.4
  e2e/            Playwright
```

### 1.3 Quy tắc module (để dễ mở rộng)

Mỗi module nghiệp vụ trong `packages/domain/src/<module>/` có cùng hình dạng (đầy đủ ở [ADR-0002](adr/0002-ranh-gioi-module.md) mục 4, gồm thêm `index.ts`, `views.ts`, `jobs.ts`):

```
<module>/
  schema.ts     Zod: dữ liệu vào/ra
  service.ts    Nghiệp vụ. Mọi hàm nhận `actor` và gọi policy trước tiên
  repo.ts       Truy cập Prisma. Chỉ service được gọi repo
  policy.ts     Luật phân quyền của module, đăng ký vào packages/policy
  events.ts     Hàm phát sự kiện và consumer. Hợp đồng (Zod) của sự kiện nằm ở packages/shared/src/events
  *.test.ts
```

Module: `accounts`, `students`, `teachers`, `courses`, `classes`, `schedule`, `holidays`, `attendance`, `academic` (học bù, chuyển lớp, bảo lưu, hoàn phí), `grades`, `materials`, `tuition`, `payments`, `invoicing` (hóa đơn điện tử, bắt buộc), `leads`, `imports`, `payroll`, `notifications`, `reports`, `friendships`, `chat`, `calls`, `moderation`.

`tuition` giữ thêm **sổ số dư học phí** của HV (số buổi và số tiền còn lại). Không module nào khác sửa số dư: `tuition` ghi sổ khi nghe sự kiện `enrollment.transferred`, `enrollment.reserved`, `enrollment.resumed` (do `classes` phát khi `academic` gọi), `reservation.expired` (do `academic` phát), `payment.overpaid` (do `payments` phát). Duyệt và chi hoàn tiền nằm trong `tuition`, phát `refund.paid`. Danh mục đầy đủ ở [ADR-0003](adr/0003-su-kien-outbox.md).

`tuition` giữ khoản thu, đợt, giảm giá, công nợ, nhắc học phí. `payments` giữ giao dịch ngân hàng, mã chuyển khoản, đối chiếu SePay. Hai module nói chuyện qua sự kiện: `payments` phát `payment.matched`, thì `tuition` ghi nhận khoản đóng và hủy nhắc. Sau này thêm cổng thanh toán khác chỉ cần thêm adapter trong `payments`.

Module chia **tầng** (ADR-0002 mục 2, file `packages/domain/module-tiers.json`): chỉ gọi đồng bộ xuống tầng thấp hơn. `pnpm check:deps` (dependency-cruiser) kiểm chiều phụ thuộc gói, tầng, API công khai và vòng phụ thuộc.

Ba luật cứng:
1. **Module không gọi repo của module khác.** Cần dữ liệu thì gọi service, cần phản ứng thì nghe sự kiện.
2. **Sự kiện đi qua bảng outbox** (ghi cùng transaction), worker phát lại. Ví dụ: `classes` phát `enrollment.added`, thì `chat` thêm vào nhóm lớp, `tuition` tạo khoản thu. Thêm tính năng mới chỉ cần nghe sự kiện, không sửa module cũ.
3. **Mọi API trả dữ liệu qua "view" theo vai trò** (ví dụ `StudentViewForTeacher` không có trường liên lạc). Không bao giờ trả thẳng model Prisma.

**Audit log vừa "chỉ ghi thêm" vừa xóa sau 12 tháng** (mục M và 8.1 thoạt nhìn mâu thuẫn): bảng `AuditLog` chia partition theo ngày (Chủ TT chốt 17/12/2026, để xóa đúng 12 tháng). Tài khoản DB của app chỉ có `INSERT` và `SELECT`, trigger chặn `UPDATE`/`DELETE`. Việc dọn chỉ chạy bằng một tài khoản DB riêng `retention_owner`, và chỉ được `DROP` nguyên partition cũ hơn 12 tháng, qua một hàm SQL không nhận tham số. Không có API nào gọi được tài khoản này, và mỗi lần dọn tự ghi một dòng audit mới.

### 1.4 Điểm mở rộng đã chừa sẵn

| Nhu cầu sau này | Đã chừa gì |
|---|---|
| Vai trò mới (ví dụ phụ huynh, hiện đã chốt **không làm**) | Policy đọc theo quyền, không theo tên vai trò. Bảng `Guardian` chỉ lưu thông tin phụ huynh và đồng ý cho HV dưới 18, không có tài khoản đăng nhập |
| Cách thu học phí khác | `tuition` dùng `FeePlan` kiểu chiến lược: theo khóa / tháng / buổi, Chủ TT chọn trong cài đặt. `payments` dùng adapter: SePay là adapter đầu tiên, thêm VNPay/MoMo không sửa `tuition` |
| Kênh nhắc học phí khác (email, SMS) | Nhắc đi qua `notifications` với kênh là adapter. Bản đầu chỉ có kênh "trong tài khoản" và push |
| Thêm cơ sở | Cột `branchId` có sẵn trên lớp, phòng, nhân sự. Hiện chỉ một giá trị |
| Tách LiveKit hoặc worker sang máy khác | Đã là container riêng, chỉ đổi biến môi trường |
| Bộ lọc mạnh hơn (AI, OCR) | `contact-guard` là pipeline các bước (`normalize → extract → detect → mask`), thêm bước không sửa bước cũ |
| Gọi 1-1, ghi hình (đã hoãn) | `calls` tách `CallRoom` khỏi `ClassSession`, phòng 1-1 chỉ là một loại phòng mới |

## 2. Quy ước chú thích song ngữ (bắt buộc)

Mỗi tính năng có chú thích **tiếng Việt trước, tiếng Anh sau**, và trỏ về mục yêu cầu bằng `@req`.

**Đầu mỗi file module:**
```ts
/**
 * [VI] Kết bạn: chỉ gửi lời mời khi hai người đang chung ít nhất một lớp. GV↔GV bị cấm.
 * [EN] Friendships: an invite is allowed only when both users share an active class. Teacher↔teacher is forbidden.
 * @req 4N, 7
 */
```

**Mỗi hàm export và mỗi luật nghiệp vụ không hiển nhiên:**
```ts
/**
 * [VI] Che số điện thoại: giữ 3 số đầu, 8 sao cố định, 2 số cuối.
 * [EN] Mask a phone number: keep the first 3 digits, 8 fixed stars, the last 2 digits.
 * @req 6.1
 */
export function maskPhone(digits: string): string { ... }

// [VI] Số sao cố định để không lộ độ dài số. / [EN] Fixed star count so the length is not leaked.
```

**Kiểm tự động:** script `pnpm check:comments` (chạy trong CI và pre-commit, mã ở `tooling/check-comments`) báo lỗi khi một file `.ts`/`.tsx` trong `apps/<tên>/src`, `packages/<tên>/src` hoặc `tooling/<tên>/src` (trừ test, `.d.ts`, thư mục sinh tự động) thiếu khối `[VI]` + `[EN]` ở đầu file, hoặc khi một hàm, lớp, hằng số hàm, component được export thiếu JSDoc `[VI]` + `[EN]` riêng. Khối đầu file không được tính thay JSDoc của hàm. Ca test đặt tên tiếng Anh, `describe` ghi song ngữ.

## 2A. Giao diện và trải nghiệm (cả 4 vai trò)

Mục tiêu: mỗi người mở app ra là thấy ngay **việc của mình hôm nay** và làm xong việc thường gặp trong vài chạm, không cần hướng dẫn.

### 2A.1 Nguyên tắc chung
- **Trang chủ là danh sách việc cần làm**, không phải menu. Mỗi thẻ trên trang chủ có sẵn nút hành động.
- **Theo thiết bị của từng vai trò:** GV và HV chủ yếu dùng điện thoại, nên thiết kế cho màn 360px trước, có thanh điều hướng dưới đáy. Chủ TT và Giáo vụ chủ yếu dùng máy tính, nên ưu tiên bảng dữ liệu, lọc và thao tác hàng loạt, nhưng vẫn dùng được trên điện thoại.
- **Chữ tiếng Việt dễ hiểu**, không dùng từ kỹ thuật. Thông báo lỗi nói cách sửa ("Số điện thoại thiếu 1 số"), không nói mã lỗi.
- **Luôn có phản hồi:** khung tải (skeleton) thay cho màn trắng, toast sau mỗi thao tác. Chat hiện tin ngay khi bấm gửi, không chờ server. Trạng thái trống có hướng dẫn bước tiếp theo.
- **An toàn khi bấm nhầm:** việc không đảo ngược được (hoàn tiền, hủy lô nhập, phát hành hóa đơn) phải xác nhận và ghi rõ hậu quả. Việc nhỏ cho hoàn tác ngay trong toast.
- **Font và chữ Hán:** theo bộ nhận diện Himi (đổi 19/12/2026): Nunito cho tiêu đề, Inter cho nội dung, Noto Sans SC cho chữ Hán, để dấu tiếng Việt và chữ Hán hiển thị đẹp, cùng cỡ. (Trước đó: Be Vietnam Pro.)
- **Truy cập:** WCAG 2.2 mức AA, vùng chạm ≥ 44px, dùng được bằng bàn phím, có chế độ tối.

### 2A.2 Trang chủ và việc chính của từng vai trò

| Vai trò | Trang chủ hiện gì | Việc chính phải nhanh |
|---|---|---|
| **Chủ trung tâm** | Ô tình trạng hệ thống; doanh thu và công nợ tháng; **việc chờ duyệt** (giảm giá vượt mức, hoàn tiền, xóa khoản thu); tin bị gắn cờ; sĩ số và chuyên cần các lớp | Duyệt một yêu cầu trong 2 chạm, có đủ thông tin ngay trên thẻ. Xem báo cáo bằng biểu đồ, lọc theo tháng |
| **Giáo vụ** | **Hôm nay:** buổi dạy chờ xác nhận, giao dịch chưa khớp, công nợ quá hạn, lịch hẹn lead, buổi bị dời do nghỉ lễ | Ô tìm kiếm chung (`Ctrl+K`) tìm HV, lớp, lead. Tạo lớp theo từng bước có xem trước. Thao tác hàng loạt trên bảng. Gán giao dịch chưa khớp bằng gợi ý khoản thu khớp nhất |
| **Giáo viên** | Buổi dạy hôm nay với nút **"Vào lớp"** và **"Điểm danh"**; tin mới trong nhóm lớp; HV học bù/học thử của buổi | Điểm danh cả lớp: mặc định "có mặt", chỉ chạm người vắng. Gửi tài liệu cho lớp bằng kéo thả |
| **Học viên** | Buổi học tới với nút **"Vào lớp"**; dòng nhắc học phí với nút **"Đóng học phí"**; tỷ lệ chuyên cần; tài liệu mới | Đóng học phí: 2 chạm tới mã QR, tự chuyển "Đã thanh toán" khi tiền về. Vào lớp online: 1 chạm từ trang chủ |

### 2A.3 Hệ thống thiết kế
- `packages/ui`: shadcn/ui + Tailwind, với **design token** (màu, chữ, khoảng cách, bo góc, đổ bóng) đặt ở một chỗ. Đổi giao diện chỉ cần sửa token.
- Component dùng chung cho mọi module: bảng dữ liệu (lọc, sắp xếp, phân trang, thao tác hàng loạt, tự chuyển thành thẻ trên điện thoại), form theo bước, thẻ việc cần làm, lịch tuần/tháng, huy hiệu trạng thái (Đã thanh toán, Quá hạn, Đang tuyển...), khung trò chuyện, trạng thái trống, skeleton.
- Trang `/dev/ui` liệt kê mọi component với dữ liệu mẫu, chỉ bật ở môi trường phát triển.
- Icon dùng `lucide`, ảnh minh họa cho trạng thái trống. Không dùng emoji làm icon.

### 2A.4 Chỉ tiêu đo được

| Chỉ tiêu | Mức đạt |
|---|---|
| GV điểm danh lớp 20 HV | ≤ 30 giây |
| HV từ trang chủ tới mã QR đóng học phí | ≤ 2 chạm |
| HV, GV vào phòng học online từ trang chủ | 1 chạm |
| Giáo vụ tạo lớp, gán GV, thêm 15 HV | ≤ 3 phút |
| Chủ TT duyệt một yêu cầu hoàn tiền | ≤ 2 chạm, không phải mở trang khác |
| Tải trang chủ trên điện thoại tầm trung, mạng 4G | LCP ≤ 2,5 giây |
| Lighthouse (hiệu năng, truy cập) | ≥ 90 |
| Thử với người thật (mục 2A.5) | Mỗi vai trò làm được 5 việc chính không cần hỏi |

### 2A.5 Quy trình thiết kế
1. **Chọn hướng giao diện (G1-00):** làm 2 hướng (bảng màu, kiểu chữ, mật độ) bằng code chạy được cho trang chủ của cả 4 vai trò. Chủ TT bấm qua lại giữa hai hướng rồi chọn. Hướng được chọn thành design token. **Đã chọn hướng A "Mực & Son"** (17/12/2026): nền giấy ấm, tiêu đề Noto Serif, nút màu mực, điểm nhấn đỏ son, bo góc 18px. Token nằm ở `prototypes/g1-00-giao-dien/src/app/globals.css`, khối `[data-dir="a"]`. **Đổi ngày 19/12/2026:** trung tâm dùng bộ nhận diện Himi Chinese v2.0 (đỏ `#FF4C3B`, cam `#FF8E2D`, đen `#222222`, trắng; tiêu đề Nunito, nội dung Inter). Đã dựng 4 phiên bản trang chủ Chủ TT theo bộ này ([prototypes/g2-trang-chu-chu-tt](../prototypes/g2-trang-chu-chu-tt/README.md)); **Chủ TT chọn bản 2 "Bảng điều hành"**: thanh bên đen `#222`, nền xám nhạt `#F6F6F7`, thẻ trắng bo góc 12px, dày số liệu, bảng thay cho thẻ khi đủ rộng, chỉ số kèm đường xu hướng. Nút có chữ dùng đỏ đậm `#D93A2B` (chữ trắng trên `#FF4C3B` chỉ đạt 3,3:1). Token ở `prototypes/g2-trang-chu-chu-tt/src/app/globals.css`. Hướng này thay "Mực & Son" cho mọi màn hình; `packages/ui` cần đổi token và khung giao diện theo.
2. **Mỗi task giao diện:** người viết code dùng skill `ui-ux-pro-max` khi dựng màn hình. Mỗi màn hình phải có đủ trạng thái đang tải, trống, lỗi, có dữ liệu.
3. **Chụp màn hình tự động:** `ecc:e2e-runner` chụp mọi màn hình chính ở 3 cỡ (360, 768, 1280px) cho cả 4 vai trò. Ảnh được gom thành một trang để duyệt nhanh.
4. **Chấm điểm UX:** cuối mỗi giai đoạn, `ecc:gan-evaluator` mở app thật, đóng vai từng vai trò, làm các việc chính và chấm theo bảng 2A.4. Dưới mức đạt thì sửa trước khi qua giai đoạn.
5. **Thử với người thật:** cuối G2, G3, G4, mỗi vai trò mời 1 người thật làm 5 việc chính trên máy của họ. Ghi lại chỗ họ bị vấp, sửa trong giai đoạn kế tiếp.

## 3. Đội sub-agent

| Sub-agent | Vai trò trong dự án |
|---|---|
| `ecc:architect` | Chốt ranh giới module, sự kiện, ADR. Duyệt mọi thay đổi chạm 2 module trở lên |
| `ecc:planner` | Tách task lớn thành bước nhỏ trước khi code mỗi giai đoạn |
| `general-purpose` | **Người viết code chính** cho từng task (backend, frontend, infra) |
| `ecc:tdd-guide` | Viết test trước cho logic có luật: policy, contact-guard, học phí, lương |
| `ecc:database-reviewer` | Duyệt schema Prisma, index, migration, trigger audit log |
| `ecc:security-reviewer` | Duyệt mọi task chạm đăng nhập, phân quyền, file, mã hóa, dữ liệu cá nhân |
| `ecc:typescript-reviewer` | Duyệt mọi thay đổi TypeScript |
| `ecc:react-reviewer` | Duyệt mọi thay đổi có `.tsx` |
| `ecc:a11y-architect` | Duyệt giao diện: màn 360px, tương phản, bàn phím |
| `general-purpose` + skill `ui-ux-pro-max` | Dựng màn hình và design system theo mục 2A |
| `ecc:gan-evaluator` | Chấm điểm UX trên app thật theo bảng 2A.4, đóng vai từng vai trò, cuối mỗi giai đoạn |
| `ecc:e2e-runner` | Viết và chạy Playwright cho luồng chính mỗi giai đoạn |
| `ecc:performance-optimizer` | Đo tải chat, video, hàng đợi quét (G4, G5) |
| `ecc:build-error-resolver` | Gọi khi build hoặc type check đỏ |
| `ecc:silent-failure-hunter` | Soát lỗi bị nuốt ở outbox, worker, realtime |
| `ecc:doc-updater` | Cập nhật README, sơ đồ, hướng dẫn vận hành cuối mỗi giai đoạn |

**Quy trình mỗi task:** `planner` (nếu task lớn) → `tdd-guide` viết test → `general-purpose` viết code có chú thích song ngữ → reviewer theo loại (TS / React / DB / Security) → sửa → `e2e-runner` ở cuối giai đoạn.
Chạy song song tối đa 3 người viết code, mỗi người một module, không chạm chung file.

## 4. Task theo giai đoạn

Cột "Làm / Duyệt": người viết code / người duyệt. `gp` = `general-purpose`, `tdd` = `ecc:tdd-guide`, `sec` = `ecc:security-reviewer`, `db` = `ecc:database-reviewer`, `ts` = `ecc:typescript-reviewer`, `react` = `ecc:react-reviewer`, `a11y` = `ecc:a11y-architect`, `arch` = `ecc:architect`, `perf` = `ecc:performance-optimizer`, `sfh` = `ecc:silent-failure-hunter`, `e2e` = `ecc:e2e-runner`.

### Giai đoạn 1: Nền tảng

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G1-00 | Hai hướng giao diện chạy được cho trang chủ 4 vai trò, Chủ TT chọn một (mục 2A.5) | 2A, 10 | gp + `ui-ux-pro-max` / react, a11y | — | Chủ TT đã chọn hướng, ghi thành design token. **Xong 17/12/2026: Chủ TT chọn hướng A "Mực & Son".** Bản mẫu: [prototypes/g1-00-giao-dien](../prototypes/g1-00-giao-dien/README.md) |
| G1-01 | Ghi ADR kiến trúc, ranh giới module, danh sách sự kiện | 11 | arch / — | — | ADR được duyệt. **Xong 17/12/2026:** Chủ TT duyệt 4 ADR ở [docs/adr](adr/README.md). 4 câu hỏi còn mở ghi ở đó |
| G1-02 | Monorepo pnpm + Turborepo, TS strict, ESLint, Prettier, Vitest, script `check:comments` | 11 | gp / ts | G1-01 | `pnpm build test lint` xanh. **Xong 17/12/2026:** thêm `check:deps` (dependency-cruiser) theo ADR-0002, `pnpm verify` chạy toàn bộ cổng, CI ở `.github/workflows/ci.yml` |
| G1-03 | Docker Compose: Postgres, Redis, MinIO, Caddy (`X-Robots-Tag`, robots.txt) | 9, 10 | gp / sec | G1-02 | `docker compose up` chạy, có header noindex **Xong 17/12/2026:** `compose.yaml` + `infra/caddy/Caddyfile`, mọi phản hồi qua Caddy (cả lỗi 502) có `X-Robots-Tag: noindex`, bucket riêng tư (truy cập ẩn danh bị 403), giới hạn CPU/RAM từng container. MinIO ngừng phát hành image nên dùng RustFS (ghi ở ADR-0001) |
| G1-04 | Schema Prisma lõi: User, Role, Student, Teacher, Guardian, Consent, AuditLog, Outbox, `branchId` | 2, 3A, 3M | gp / db | G1-02 | Migration chạy, seed có 4 vai trò **Xong 17/12/2026:** Prisma 7.10, 12 bảng, migration `init` kèm CHECK và trigger `NOTIFY outbox_new` viết tay, seed 5 tài khoản (1 HV dưới 18 tuổi chờ đồng ý), `ModuleDb<M>` chặn module gọi bảng của module khác lúc biên dịch, `pnpm test:int` + job CI `integration` |
| G1-05 | Audit log chỉ insert: partition theo ngày, trigger chặn UPDATE/DELETE, REVOKE quyền, tài khoản DB `retention_owner` riêng chỉ để drop partition (mục 1.3), package `audit` | 3M, 8.1 | gp / db, sec | G1-04 | Test: không sửa/xóa được, kể cả bằng tài khoản DB của app **Xong 17/12/2026:** migration `audit_log_append_only` (partition theo ngày, tạo sẵn 60 ngày, trigger chặn UPDATE/DELETE/TRUNCATE kể cả chủ schema), tài khoản `ttt_app` và `retention_owner` (`pnpm db:roles`), gói `audit` (`recordAudit`, tạo/dọn partition). 9 test tích hợp; thử cấp nhầm quyền DELETE thì test bắt được |
| G1-06 | Lớp policy `can(actor, action, resource)` + khung test ma trận mục 7 (ô chưa có module để `todo`) | 7, 9 | tdd → gp / sec | G1-04 | Mỗi ô có ca được phép và bị cấm **Xong 17/12/2026:** gói `policy` (`can`, `authorize`), 57 hành động phủ đủ 44 dòng ma trận, mỗi ô test cả hai chiều (242 test), 57 `todo` chờ kiểm ở API theo task ghi trong `RULES`. Chủ TT chốt: GV xem lương của mình |
| G1-07 | Đăng nhập: phiên phía máy chủ (ADR-0005, thay Auth.js, chờ duyệt), argon2id, khóa 5 lần/15 phút (Redis), hết phiên 30/15 phút | 3A | gp / sec | G1-04 | Test khóa tài khoản và hết phiên. **Xong 17/12/2026**: bảng `AuthSession` (token chỉ lưu SHA-256), module `accounts` (signIn, resolveSession, signOut, revokeAllSessions), trang `/dang-nhap`, trang chủ tạm, proxy chặn trang khi chưa đăng nhập, hộp "Bạn còn ở đây không?" trước khi tự đăng xuất. Theo review bảo mật: giữ chỗ trước khi kiểm mật khẩu (gửi cùng lúc cũng chỉ 5 lần được kiểm), giới hạn 30 lần sai/15 phút theo IP, `/dang-nhap` không gia hạn phiên, đăng nhập mới thu hồi phiên cũ. 19 test tích hợp (DB + Redis) + 37 test đơn vị. Sửa kèm: `SEED_PASSWORD` có `#` phải để trong ngoặc kép |
| G1-08 | Lần đầu đăng nhập: bắt đổi mật khẩu, đồng ý điều khoản | 3A | gp / sec, react | G1-07 | Không vào được app khi chưa xong 2 bước. **Xong 17/12/2026**: trang `/bat-dau` 2 bước (mọi trang khác chuyển về đây khi chưa xong), trang công khai `/dieu-khoan`. Mật khẩu mới: tối thiểu 10 ký tự, không chứa tên đăng nhập, không thuộc danh sách phổ biến, không bắt trộn ký hiệu (theo NIST SP 800-63B; yêu cầu không nêu luật). Nhập sai mật khẩu tạm bị đếm chung bộ khóa 5 lần/15 phút. Đổi xong thì các phiên khác kết thúc. Bảng `TermsAcceptance` chỉ ghi thêm (trigger chặn sửa), theo phiên bản điều khoản; đổi nội dung thì mọi người đồng ý lại. Cả hai việc ghi audit log trong cùng transaction. **Lời văn điều khoản là bản nháp, Chủ TT cần duyệt** (`packages/domain/src/accounts/terms.ts`) |
| G1-09 | 2FA TOTP bắt buộc cho Chủ TT và Giáo vụ | 3A | gp / sec | G1-07 | Admin không vào được khi chưa bật 2FA. **Xong 17/12/2026**: tài khoản Chủ TT/Giáo vụ có bước 3 "Bật xác thực hai lớp" ở `/bat-dau` (QR vẽ ở máy chủ, khóa nhập tay chia nhóm 4, mã 6 số gõ đủ là tự gửi). Bật xong hiện 10 mã dự phòng đúng một lần (chép, tải .txt, phải đánh dấu "đã lưu"); DB chỉ giữ hash. Mỗi lần đăng nhập sau phải nhập mã trước mọi bước khác. Mỗi mã 6 số dùng một lần (chặn cả hai yêu cầu gửi cùng lúc), lệch giờ ±30 giây. Sai 5 lần khóa 15 phút, bộ đếm riêng với mật khẩu. Bí mật TOTP mã hóa AES-256-GCM bằng `TWO_FACTOR_ENCRYPTION_KEY` (mất khóa này thì mọi admin phải bật lại 2FA; cần sao lưu cùng `.env`). Audit: `account.twoFactorEnabled`, `account.recoveryCodeUsed`. `toActor()` cho policy: `recentTwoFactor` đúng trong 10 phút sau khi nhập mã (G2-12 dùng để hỏi lại mã) |
| G1-10 | Đồng ý phụ huynh: tải scan hoặc OTP SMS (adapter, bản đầu dùng nhà cung cấp giả lập) | 3A | gp / sec | G1-07, G1-03 | HV dưới 18 chưa có đồng ý thì không đăng nhập được. **Xong 17/12/2026**: trang `/quan-tri/dong-y-phu-huynh` (chỉ Chủ TT/Giáo vụ; ô có số HV đang chờ ở trang chủ). Mỗi HV dưới 18 chưa có đồng ý là một thẻ: chọn phụ huynh, rồi "Phiếu giấy" (ngày ký trong 1 năm, file PDF/JPG/PNG/WebP ≤10 MB, kiểm tra bằng nội dung file, lưu kho S3 riêng tư) hoặc "Mã SMS". Chốt 17/12/2026: Giáo vụ bấm gửi mã, phụ huynh đọc mã qua điện thoại, Giáo vụ nhập (không có trang công khai cho phụ huynh). SMS không dấu, ≤160 ký tự, có link điều khoản; mã 6 số sống 10 phút, gửi lại sau 60 giây, tối đa 5 tin/ngày/phụ huynh, sai 5 lần thì hủy mã; mã chỉ lưu SHA-256 trong Redis. Ghi nhận và mở tài khoản (`PENDING_CONSENT` → `ACTIVE`) trong cùng một transaction, ghi audit. Xem phiếu qua link tạm 5 phút, mỗi lần mở ghi audit. SMS dùng adapter: dev gửi vào hộp thư giả `/dev/sms`; production chưa có nhà cung cấp thì nút gửi báo lỗi và gợi ý dùng phiếu giấy. Để sau: rút lại đồng ý (8.2), tự xử lý khi HV tròn 18 tuổi, nhà cung cấp SMS thật (câu hỏi mục 14) |
| G1-11 | Admin tạo, khóa, mở tài khoản, reset mật khẩu | 3A | gp / sec, react | G1-06 | Ô "Tạo/khóa tài khoản" mục 7 xanh. Thêm (review G1-07): nút mở khóa sớm khi bị khóa do sai mật khẩu (xóa `auth:lock:<tên>`), và báo cho Chủ TT khi tài khoản admin bị khóa kiểu này. Thêm (G1-09): Chủ TT đặt lại 2FA cho Giáo vụ mất điện thoại và mã dự phòng (xóa `TotpSecret`, mã dự phòng, thu hồi phiên, ghi audit); người dùng tự tạo lại bộ mã dự phòng; lệnh CLI trên máy chủ để đặt lại 2FA cho Chủ TT khi không còn Chủ TT nào khác vào được. Thêm (G1-10): tạo tài khoản HV dưới 18 tuổi chưa có đồng ý phụ huynh thì để trạng thái `PENDING_CONSENT`; đã có đồng ý thì `ACTIVE`. **Xong 18/12/2026**: trang `/quan-tri/tai-khoan` (tìm theo tên, lọc vai trò và trạng thái, phân trang; bảng trên máy tính, thẻ trên điện thoại) và `/quan-tri/tai-khoan/tao-moi`. Chốt 17/12/2026: Giáo vụ chỉ quản lý tài khoản GV và HV; chỉ Chủ TT tạo, khóa, đặt lại tài khoản Giáo vụ/Chủ TT và đặt lại 2FA (`account.manageAdmin`, `account.resetTwoFactor` trong ma trận). Tạo tài khoản: tên đăng nhập gợi ý từ họ tên (`hv.an`, `gv.lan`, `giaovu.…`, `chu.…`, trùng thì thêm số); mật khẩu tạm dạng `xxxx-xxxx-xxxx` hiện một lần kèm nút chép, lần đầu đăng nhập bắt đổi (G1-08). HV cần ngày sinh, mã HV tự tăng (`HV0001`…; sửa lỗi so chuỗi khi qua `HV10000`); dưới 18 tuổi bắt buộc nhập phụ huynh và tạo ở `PENDING_CONSENT`, có nút "Ghi nhận đồng ý ngay". Hộp thao tác mỗi dòng: khóa (ghi lý do), mở khóa (về đúng trạng thái trước khi khóa, đồng ý đến lúc đang khóa thì về `ACTIVE`), đặt lại mật khẩu, mở khóa sớm khi bị khóa do sai mật khẩu, đặt lại 2FA; mỗi việc thu hồi phiên liên quan và ghi audit. Admin bị khóa do sai mật khẩu thì Chủ TT thấy cảnh báo ở trang chủ và trang Tài khoản. Trang `/tai-khoan/bao-mat` (nút khiên trên thanh đầu trang): tình trạng 2FA, số mã dự phòng còn lại (≤3 thì nhắc), tạo bộ mã mới bằng mã 6 số. Lệnh máy chủ cho Chủ TT mất hết: `pnpm account:reset-2fa <tên> --confirm <tên>`. `FIELD_CLASS` chuyển vào `components/ui.tsx` (hằng xuất từ file "use client" sang Server Component không dùng được). Để sau: hồ sơ GV (bảng `Teacher`) làm ở G2-02 |
| G1-12 | Design system trong `packages/ui` (token theo G1-00, các component chung ở mục 2A.3, trang `/dev/ui`) + khung giao diện theo vai trò: thanh điều hướng dưới đáy cho GV/HV, thanh bên cho admin, ô tìm kiếm `Ctrl+K`, chế độ tối, font Be Vietnam Pro + Noto Sans SC | 2A, 10 | gp + `ui-ux-pro-max` / react, a11y | G1-00, G1-08 | Mọi component có đủ trạng thái tải/trống/lỗi. Lighthouse truy cập ≥ 90 ở 360px. Thêm (review G1-07): gọi `requireSession()` ở layout chung của khu đã đăng nhập, không để từng trang tự nhớ. **Xong 18/12/2026**: `packages/ui` có token (`tokens.css`, z-index, chiều cao thanh dưới), logic thuần có test (sắp xếp/phân trang bảng, lịch tuần/tháng giờ VN, tìm không dấu) và component: Button, Badge/StatusBadge, Avatar, NoticeBox, EmptyState/ErrorState/Skeleton, Card/Section/Stat/Progress/StateView, Field, Pagination, TaskCard, Dialog/ConfirmDialog, Toast, Segmented, DataTable (bảng trên máy tính, thẻ trên điện thoại, chọn nhiều), StepForm, WeekCalendar/MonthCalendar, ChatFrame, CommandPalette; `components/ui.tsx` cũ bỏ, mọi trang dùng `@ttt/ui`. Khung `app/(app)/layout.tsx` gọi `requireSession()` làm lưới an toàn (trang vẫn tự gọi vì layout không vẽ lại khi chuyển trang). Menu một chỗ `lib/navigation.ts`; trang "Tôi" `/tai-khoan` (giao diện Sáng/Tối/Theo máy, Bảo mật, Điều khoản, Đăng xuất); trang `/dev/ui` có công tắc 4 trạng thái (production trả 404). Lighthouse truy cập ở 360px: 100 trên 10 trang của cả 4 vai trò (sửa màu xanh `--success` cho đủ tương phản 4.5:1). Chốt (tạm) 18/12/2026, chủ TT xem lại được: (1) không dùng shadcn CLI/Radix, tự viết component bằng thẻ HTML gốc theo phong cách shadcn, ít phụ thuộc hơn; (2) mọi vai trò: dưới 1024px dùng thanh dưới đáy, từ 1024px dùng thanh bên (GV/HV chủ yếu dùng điện thoại, admin chủ yếu máy tính); (3) menu chỉ ghi trang đã có, task sau thêm một dòng vào `lib/navigation.ts`; (4) `Ctrl+K` tìm tài khoản theo tên đăng nhập/họ tên, chưa bỏ dấu ở DB (gõ "chu" chưa ra "Chủ"): làm cột tìm không dấu ở G2-01 |
| G1-13 | Triển khai VPS thử nghiệm + sao lưu mã hóa sang nhà cung cấp khác | 9, 12 | gp / sec | G1-03 | Có URL thử nghiệm, có 1 bản sao lưu. Thêm (review G1-07): Caddy đặt HSTS và CSP, ghi đè `X-Forwarded-For` (đăng nhập đếm lần sai theo IP này). **Đã chuẩn bị và thử trên máy 18/12/2026, CÒN CHỜ CHỦ TT** cấp VPS, tên miền và kho sao lưu ở nhà cung cấp khác (mục 14.2), rồi làm theo `docs/van-hanh/trien-khai-vps.md`. Đã có: `infra/docker/app.Dockerfile` (image web/realtime/worker/migrate, chạy bằng user thường, chặn build nếu lọt file `.env`), `compose.prod.yaml` (Postgres/Redis/kho file không mở cổng, bước migrate chạy trước app), Caddy thêm HSTS, CSP, Permissions-Policy, ghi đè `X-Forwarded-For` và `X-Real-IP` (đã thử: IP giả bị thay bằng IP thật), container sao lưu (`infra/backup`: pg_dump + danh sách role + toàn bộ bucket, restic mã hóa AES-256, giữ 30 bản, `restic check`, ghi `last-run.json` cho G1-15) và `restore.sh` (từ chối ghi đè DB có dữ liệu). Đã thử trọn vòng trên máy: dựng stack production, sao lưu, khôi phục vào DB trống, so khớp số dòng, quyền audit chỉ-ghi-thêm và file. Sửa lỗi bảo mật: `packages/db/src/env.ts` dùng `new URL("../.env", import.meta.url)` làm Turbopack chép `.env` vào `.next/static/media` (tải công khai được; chỉ xảy ra trên máy dev, chưa triển khai đâu); nay tìm gốc repo theo `pnpm-workspace.yaml`, có test. Thêm lệnh `pnpm account:create-owner` tạo Chủ TT và cơ sở đầu tiên trên máy mới (từ chối khi đã có Chủ TT, ghi audit `cli.bootstrapOwner`), vì seed không chạy trên production. Chốt (tạm) 18/12/2026: restic sang kho S3 (gợi ý Backblaze B2 hoặc Cloudflare R2), chạy 02:30 giờ VN; CSP có `'unsafe-inline'` cho script vì Next cần (nonce sẽ tắt prerender tĩnh) |
| G1-14 | E2E: đăng nhập, đổi mật khẩu, 2FA, đồng ý phụ huynh | 13 | e2e | G1-08..11 | Playwright xanh. **Xong 18/12/2026**: gói `tests/e2e` (`pnpm test:e2e`), 7 test × 2 cỡ màn hình (máy tính, điện thoại Pixel 7) = 14 test xanh, chạy 2 lần liền đều xanh. Phủ: chưa đăng nhập bị đưa về `/dang-nhap` rồi quay lại đúng trang; sai mật khẩu báo câu chung, giữ tên, xóa mật khẩu; tên không tồn tại cùng câu báo; đăng xuất hết phiên; lần đầu đăng nhập bị giữ ở `/bat-dau`, sai mật khẩu tạm bị báo, đặt mật khẩu mới + đồng ý điều khoản, mật khẩu cũ hết dùng; Giáo vụ mới 3 bước, bật 2FA bằng khóa nhập tay (test tự tính mã TOTP), mã sai bị báo, 10 mã dự phòng phải đánh dấu đã lưu, đăng nhập lại cần mã, mã đã dùng bị từ chối, mã dự phòng dùng đúng một lần; Giáo vụ tạo HV 15 tuổi qua form, HV chưa đăng nhập được, ghi nhận bằng mã SMS (đọc từ `/dev/sms`, mã sai bị báo) và bằng phiếu scan PDF (link "Xem phiếu" mở lại đúng file), sau đó HV đăng nhập được. Dữ liệu thử: tài khoản `e2e-…` tạo trực tiếp trong DB (2FA bật qua hàm nghiệp vụ) hoặc qua form, xóa hết sau khi chạy (cả HV, đồng ý, file scan; dọn cả phần sót của lần chạy hỏng); chỉ chạy với DB và Redis ở máy. Thêm job `e2e` vào CI (docker compose + giá trị mẫu `.env.example`), chưa chạy trên GitHub vì chưa push. Chốt (tạm) 18/12/2026, chủ TT xem lại được: (1) chạy trên máy chủ dev (cần hộp thư SMS giả lập), 1 luồng; (2) dùng Google Chrome đã cài sẵn thay vì tải trình duyệt riêng của Playwright (`E2E_BROWSER_CHANNEL=` để dùng Chromium); (3) trước mỗi lần chạy xóa bộ đếm "đăng nhập sai từ cùng mạng" của 127.0.0.1, vì test cố ý nhập sai và chạy lại nhiều lần sẽ chạm giới hạn 30 lần (luật chặn của app không đổi). Ghi nhận: máy chủ dev in cảnh báo Next "Could not validate instant" khi người chưa xong bước "Bắt đầu" mở trang trong app (layout chuyển hướng về `/bat-dau`); chuyển hướng vẫn đúng, chỉ có ở dev. |
| G1-15 | Giám sát cơ bản: tác vụ thu số liệu ổ đĩa/RAM/CPU/hàng đợi/sao lưu/HTTPS, ô "Tình trạng hệ thống" (xanh/vàng/đỏ) chỉ Chủ TT thấy, theo dõi lỗi tự host có lọc dữ liệu cá nhân, giới hạn tài nguyên từng container (LiveKit ≤ 2 vCPU), nhật ký ứng dụng xoay vòng 30 ngày, không ghi mật khẩu/OTP/nội dung tin. Mỗi tác vụ định kỳ ghi "nhịp chạy" vào bảng `JobHeartbeat` để ô tình trạng đọc (các tác vụ ở G2, G2B dùng chung). **Không gửi cảnh báo ra ngoài** (đã chốt) | 9.1, 8.1 | gp / sec, sfh | G1-13 | Sao lưu lỗi thì ô chuyển đỏ sáng hôm sau. Ổ đĩa > 80% thì vàng Thêm: job hằng ngày xóa `AuthSession` đã kết thúc quá 30 ngày (ADR-0005). Thêm: job hằng ngày gọi `ensureAuditPartitions` (partition audit log tạo sẵn tới 15/02/2027) và cảnh báo khi còn dưới 14 ngày. **Xong 19/12/2026.** **Bảng mới (chủ `ops`):** `JobHeartbeat` lưu nhịp chạy, `ErrorEvent` là sổ lỗi gom theo dấu vân tay. **Module `packages/domain/src/ops`:** `JOBS`: lịch chạy dùng chung cho worker và ô tình trạng. `health-rules.ts`: luật thuần, 10 mục, ngưỡng theo mục 9.1. Ổ đĩa ≥80% vàng, ≥90% đỏ. Sao lưu lỗi hoặc 26 giờ không có bản nào thì đỏ. HTTPS còn <14 ngày vàng, <3 ngày đỏ. Partition còn <14 ngày vàng. Worker 10 phút không gửi số liệu thì đỏ. `scrub.ts`: lọc email, SĐT, OTP, CCCD, chuỗi trong ngoặc, tên có dấu, mã định danh, chuỗi truy vấn. **Worker (bộ hẹn giờ giờ VN, chạy bù khi khởi động lại):** Mỗi phút: ổ đĩa, RAM, CPU (cao liên tục 10 phút), hàng đợi outbox, `last-run.json` của sao lưu. Mỗi giờ: chứng chỉ HTTPS qua `caddy:443`. Mỗi đêm 03:00–03:20: tạo partition audit, xóa `AuthSession` kết thúc quá 30 ngày, xóa lỗi quá 30 ngày. **Ghi lỗi:** web ghi qua `instrumentation.ts` (`onRequestError`, chỗ lỗi ghi theo mẫu route). Worker ghi lỗi tác vụ và lỗi làm sập tiến trình. **Giao diện:** Ô "Tình trạng hệ thống" trên trang chủ Chủ TT: chỉ liệt kê mục chưa ổn, mục đỏ hiện dòng "Cần xử lý ngay". Trang `/quan-tri/he-thong`: đủ 10 mục, nhóm lỗi 30 ngày có stack, bảng ngưỡng. Mục menu "Hệ thống" chỉ Chủ TT có. Người khác vào trang thì nhận 404. Thêm trang 404 tiếng Việt, thay trang tiếng Anh mặc định của Next. **Hạ tầng:** `compose.prod.yaml` ghi nhật ký mọi container qua journald. Tài liệu VPS hướng dẫn đặt journald giữ 30 ngày. Worker đọc volume sao lưu ở chế độ chỉ đọc. **Test:** Unit: luật, bộ lọc, lịch chạy, phép đo. Tích hợp với Postgres: nhịp chạy, gom lỗi, xóa phiên, partition, chỉ Chủ TT xem được. E2E Playwright `system-health.spec.ts`. Đã chạy worker thật trên máy và build image worker production. **Chốt (tạm) 19/12/2026:** 1. Sổ lỗi tự làm trong Postgres thay cho Sentry/GlitchTip, vì các công cụ này tốn RAM vượt VPS 8GB. Nếu cần thì sau này đổi sang GlitchTip qua cùng hàm `reportError`. 2. Nhật ký giữ 30 ngày bằng journald của VPS, không dùng giới hạn theo dung lượng. 3. Ngưỡng vàng/đỏ như trên. 4. Giới hạn 2 vCPU cho LiveKit làm ở G4-01, vì chưa có LiveKit. 5. Mục SePay, nhắc học phí, hóa đơn điện tử sẽ thêm vào `JOBS` và `health-rules.ts` ở G2/G2B. |

### Giai đoạn 2: Quản lý lõi

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G2-01 | `students`: hồ sơ, trạng thái, lịch sử lớp. View theo vai trò, xem liên lạc thì ghi audit | 3B, 3M | tdd → gp / sec | G1 | API cho GV không có SĐT, email, địa chỉ, phụ huynh. Thêm (G1-12): cột tìm không dấu (`unaccent`/cột chuẩn hóa) cho họ tên HV và tài khoản, để `Ctrl+K` và ô tìm gõ "chu" ra "Chủ"; thêm nhóm "Học viên" vào `quickSearchAction`. **Xong 19/12/2026**: cột `searchName` cho `Student` và `User` do trigger DB điền (`unaccent` + NFC, hàm `ttt_search_text`; app chỉ đọc), ô tìm trang Học viên, trang Tài khoản và `Ctrl+K` gõ "chu" ra "Chủ". Module students thêm `profile-service.ts`: danh sách (lọc trạng thái kèm số đếm, trình độ, 25/trang), hồ sơ không kèm liên lạc, `revealStudentContact` và trang sửa ghi audit `student.contactViewed` trước khi trả dữ liệu (3M), sửa hồ sơ + phụ huynh trong một transaction (audit chỉ ghi tên ô), đổi trạng thái có lịch sử và lý do, `studentForTeacher` chỉ trả họ tên, trình độ, trạng thái (test khóa đúng 4 trường), `myStudentProfile`. Quyền mới `student.manage` (Chủ TT, Giáo vụ). Trang `/quan-tri/hoc-vien`, `/quan-tri/hoc-vien/[id]` (nút "Xem liên lạc", "Đổi trạng thái", lịch sử trạng thái và lớp), `/quan-tri/hoc-vien/[id]/sua`; thẻ "Hồ sơ học viên" ở trang "Tôi" cho HV. Chốt (tạm) 19/12/2026, chủ TT xem lại được: (1) chuyển trạng thái: Đang học → Bảo lưu/Đã nghỉ/Hoàn thành; Bảo lưu → Đang học/Đã nghỉ; Đã nghỉ, Hoàn thành chỉ quay lại Đang học; Bảo lưu và Đã nghỉ bắt buộc ghi lý do; (2) Đã nghỉ/Hoàn thành thì vô hiệu tài khoản và đăng xuất HV ngay (bảng mục 5), đặt `endedAt` làm mốc 12 tháng ẩn danh; học lại thì mở lại, HV dưới 18 chưa có đồng ý thì về "chờ đồng ý"; (3) mở trang sửa cũng ghi audit vì trang có liên lạc, mở danh sách và hồ sơ thì không; (4) HV xem hồ sơ của mình ở trang "Tôi" (SĐT phụ huynh che bớt), không tự sửa; (5) không xóa được phụ huynh đã ký đồng ý, HV dưới 18 phải còn ít nhất một phụ huynh; (6) "Đồng ý PH" rời menu, thành lối tắt (thẻ trang chủ, nút ở trang Học viên, lệnh `Ctrl+K`) để menu Chủ TT vẫn 5 mục. Để sau: lịch sử lớp và điều kiện "GV đang dạy HV" đi qua cổng `StudentClassDirectory` (mặc định rỗng), G2-03 nối bản thật; trang xem HV cho GV làm ở G2-10. Sửa kèm: `Dialog` của `packages/ui` không còn hai thanh cuộn khi nội dung dài |
| G2-02 | `teachers`: hồ sơ, bằng cấp, hợp đồng (file MinIO), lương: Chủ TT xem tất cả, GV xem của mình, Giáo vụ không xem (chốt 17/12/2026) | 3C | gp / sec | G1 | Giáo vụ không đọc được lương. **Xong 19/12/2026**: Teacher thêm `searchName` (trigger `ttt_search_text`, tìm không dấu), chuyên môn, ngày vào làm; bảng mới `TeacherQualification` (file scan không bắt buộc), `TeacherContract` (bắt buộc file, CHECK có điều khoản không lôi kéo HV), `TeacherPayRate` (theo giờ/buổi, áp dụng từ ngày, CHECK số tiền > 0). Module `teachers`: `service.ts` (danh sách 25/trang lọc trạng thái, hồ sơ, sửa, cho nghỉ/đi dạy lại, tạo tài khoản GV kèm hồ sơ trong một transaction, tạo hồ sơ cho tài khoản GV cũ), `documents-service.ts` (bằng cấp, hợp đồng; mở file bằng link ký 5 phút, mỗi lần mở ghi audit `teacher.documentViewed`), `pay-service.ts`. Quyền mới: `teacher.manage` (Chủ TT, Giáo vụ), `teacher.viewContract`/`teacher.manageContract`, `teacher.viewPayRate`/`teacher.setPayRate`; Giáo vụ gọi hồ sơ thì bảng lương không được truy vấn (test tích hợp khóa mọi đường: danh sách, hồ sơ, tìm, `Ctrl+K`). Trang `/quan-tri/giao-vien` (cột "Lương" chỉ Chủ TT, khối "Tài khoản GV chưa có hồ sơ"), `/quan-tri/giao-vien/[id]`, `/quan-tri/giao-vien/[id]/sua`, `/tai-khoan/ho-so-giao-vien` cho GV; nhóm "Giáo viên" trong `Ctrl+K`; e2e `teacher-profile.spec.ts`. Sửa kèm: `kernel/documents.ts` (kiểm file scan dùng chung) và `kernel/vn.ts` (ngày VN, SĐT) tách từ `students/rules.ts`; `deactivateStudentAccount` đổi tên `deactivateMemberAccount`; `FilterChips`/`PageLink` tách ra `components/list-controls.tsx`; dọn dữ liệu e2e xóa cả hồ sơ GV và file. Chốt (tạm) 19/12/2026, chủ TT xem lại được: (1) file hợp đồng chỉ Chủ TT tải lên và chỉ Chủ TT với chính GV đó mở được (hợp đồng thường ghi lương); Giáo vụ chỉ thấy loại, ngày, tình trạng hợp đồng; (2) đặt lương trùng ngày áp dụng thì thay mức cũ (sửa gõ nhầm), audit ghi cả mức cũ và mới; (3) GV nghỉ thì vô hiệu tài khoản và đăng xuất ngay, đi dạy lại thì mở lại; (4) tài khoản GV luôn tạo kèm hồ sơ (`createAccount` từ chối vai trò GV), tài khoản cũ có nút "Tạo hồ sơ"; (5) menu Chủ TT thành 6 mục, trên điện thoại hiện 3 mục đầu + "Thêm" + "Tôi" ("Hệ thống", "Tài khoản" vào nút "Thêm"). Để sau: khóa sổ lương theo tháng ở G6-02; danh sách lớp GV đang dạy ở G2-03 |
| G2-03 | `courses` + `classes`: chỉ admin tạo lớp, gán GV, thêm HV, phát sự kiện outbox. `classes` là module duy nhất phát `enrollment.*`; chuyển lớp/bảo lưu ở đây chỉ là thao tác trên enrollment, phần tiền thuộc G2-21. Lớp có sĩ số tối thiểu và trạng thái "Đang tuyển" → "Đang học" → "Đã kết thúc". Lớp chuyển sang "Đang học" thì phát `class.opened` | 3D, Q | tdd → gp / arch | G2-01, G2-02 | GV gọi API tạo lớp thì 403. **Xong 19/12/2026**: bảng mới `Course`, `Class`, `ClassSlot` (lịch lặp hằng tuần), `ClassTeacher` (lịch sử phụ trách), `Enrollment` (giữ dòng khi rút), CHECK sĩ số/ngày/giờ, index unique một-GV-hiện-tại và một-enrollment-đang-học, trigger tìm không dấu; module `courses` (tầng 0) và `classes` (tầng 2, cổng `studentClassDirectory`/`teacherClassDirectory` tiêm vào hồ sơ HV/GV qua `apps/web/src/lib/runtime.ts`); sự kiện `class.created/opened/ended/cancelled/teacherAssigned/teacherUnassigned`, `enrollment.added/removed` ghi outbox cùng transaction, không có tên người (zod strict trong `@ttt/shared/events`); trang Lớp học (lọc trạng thái/khóa, thước sĩ số có vạch tối thiểu), chi tiết lớp (việc cần làm để mở lớp, thêm HV từ hộp tìm kiếm giữ mở, rút HV có lý do, đổi GV), form tạo/sửa (gợi ý ngày kết thúc theo số buổi), Khóa học (thêm/sửa/ngừng dùng), "Lớp của tôi" cho GV/HV, thẻ "Lớp phụ trách" ở hồ sơ GV, tìm nhanh có nhóm Lớp học; GV/HV vào trang quản trị lớp thì 404, gọi service thì `forbidden`. Sửa kèm: form có ô chọn không còn bị React reset sau khi lưu lỗi (`useKeptSubmit`), test mã hóa chập chờn. Kiểm: int 7 test lớp (sĩ số khi thêm đồng thời, khóa trường khi đang học…), e2e máy tính + điện thoại 36/36. Chốt (tạm): (1) khóa học là mẫu, ngừng dùng thay vì xóa, quyền `class.manage`; (2) mỗi lớp một GV hiện tại, giữ lịch sử; (3) hủy lớp chỉ khi chưa có HV, thêm sự kiện `class.cancelled` (ADR-0003); (4) mở lớp cần GV đang dạy và đủ sĩ số tối thiểu; (5) lớp đang học khóa khóa học, ngày bắt đầu, sĩ số tối thiểu, học phí; lớp đã kết thúc/hủy khóa hết; (6) chỉ thêm HV "Đang học" có tài khoản, sĩ số chặn bằng UPDATE có điều kiện + CHECK; (7) lý do rút: tự nghỉ / Giáo vụ rút; (8) cơ sở: chọn → cơ sở theo quyền → cơ sở duy nhất; (9) mặc định sĩ số 5–15; (10) gợi ý ngày kết thúc chưa tính ngày nghỉ lễ; (11) thêm HV từng người trong hộp tìm kiếm. Để sau: chuyển lớp/bảo lưu → G2-21; danh sách chờ và `class.seatFreed` → G2B; HV nghỉ học thì tự rút khỏi lớp → làm khi có consumer; sinh buổi học từ lịch → G2-05 |
| G2-04 | Outbox dispatcher trong `apps/worker` | 1.3 (KH) | gp / sfh | G1-04 | Sự kiện không mất khi worker khởi động lại. **Xong 19/12/2026**: worker có vòng phát (LISTEN `outbox_new` + tự hỏi lại mỗi giây, `FOR UPDATE SKIP LOCKED` 100 dòng, đánh dấu đã phát trong cùng transaction), mỗi consumer một hàng BullMQ `ev.<consumer>` với `jobId = <eventId>__<consumer>`, consumer idempotent qua `ConsumedEvent`, thử lại 8 lần (30 giây → 12 giờ), `PermanentError` hoặc hết lượt thì vào dead-letter (đã lọc dữ liệu cá nhân); lệnh `pnpm events:replay --event <id> --consumer <tên>` có audit; tác vụ `event-dispatch` (mỗi phút, ghi nhịp) và `event-cleanup` (03:30, dọn quá 30 ngày); ô "Tình trạng hệ thống" thêm mục "Sự kiện xử lý lỗi" (vàng khi có, đỏ khi quá 24 giờ) và dòng trong bảng ngưỡng. Test: int 3 bài trên Redis + Postgres thật (phát ngay nhờ LISTEN; sự kiện ghi lúc worker tắt hoặc đã vào hàng mà consumer chưa chạy đều được xử lý đúng một lần sau khi bật lại; thử lại, lỗi vĩnh viễn, hết lượt), int 7 bài phía domain (chết trước khi đánh dấu, 3 dispatcher song song không lấy trùng, phát lại, dọn), e2e mục đỏ trên máy tính + điện thoại. Chốt (tạm): khung consumer (`defineConsumer`, `RetryableError`, `PermanentError`) nằm ở kernel để module nào cũng khai được, máy phát ở module kỹ thuật `events` (`@ttt/domain/events`), danh sách consumer ở `apps/worker/src/events/registry.ts` (đang rỗng, G3 chat và học phí sẽ thêm); dùng BullMQ 6 với kết nối node-redis (không cài ioredis); job mang nguyên envelope (theo hợp đồng không có dữ liệu cá nhân) và consumer kiểm lại bằng `parseEventEnvelope`; job xong giữ 7 ngày để chặn đẩy trùng; chưa có consumer thì worker không mở kết nối Redis |
| G2-05 | `schedule`: thời khóa biểu tuần/tháng, báo nghỉ, dạy bù, cảnh báo trùng GV/phòng | 3E | tdd → gp / db | G2-03 | Có test trùng lịch. **Xong 19/12/2026**: bảng `ClassSession` (bài số, loại thường/bù, trạng thái, giờ, GV, phòng + `roomKey`, giờ gốc khi dời, buổi được bù `@unique`) kèm CHECK ở DB; tạo/sửa/mở lớp tự sinh buổi từ lịch tuần theo số buổi của khóa, sửa giờ giữ id buổi (khớp theo bài số), đổi GV cập nhật buổi từ nay, kết thúc lớp xóa buổi tương lai, hủy lớp xóa hết; trùng GV/phòng (giờ chồng nhau, nối đuôi không tính, online không trùng phòng) trả danh sách kèm tên lớp và chỉ lưu khi bấm "Vẫn lưu dù trùng" (form lớp, đổi GV, dời buổi, dạy bù); báo nghỉ (lý do 3–200 ký tự, chỉ admin thấy), dời buổi, xếp dạy bù có giờ đề xuất điền sẵn; sự kiện `session.cancelled`/`session.rescheduled` (không chứa lý do) + audit; trang `/lich-hoc` cho 4 vai trò (admin lọc GV/lớp/phòng, báo số buổi trùng, chú thích màu; GV "Lịch dạy" chỉ buổi mình dạy; HV "Lịch học" lớp mình), xem tuần/tháng, trang `/lich-hoc/[id]`; thẻ "Lịch học" trong trang lớp; menu thêm Lịch học/Lịch dạy; test: luật 17, tích hợp 5, chữ web 5, e2e 8 (máy tính + điện thoại). Chốt (tạm): buổi sinh từ `ClassSlot` (không có `SessionSeries`); phòng vẫn là chữ, chưa có bảng `Room`; trùng lịch chỉ cảnh báo, DB không chặn; dạy bù giữ GV cũ (chưa có GV dạy thay); sửa lớp không phát `session.*`; báo nghỉ được tới khi buổi kết thúc, dời chỉ khi buổi chưa bắt đầu; giờ dạy bù đề xuất "nối cuối khóa" đúng thứ và giờ quen của lớp; lớp tạo trước G2-05 có buổi khi sửa hoặc mở lớp. |
| G2-06 | `attendance`: GV điểm danh, Giáo vụ xác nhận buổi dạy | 3F | gp / sec | G2-05 | Buổi chưa xác nhận không vào lương . **Xong 19/12/2026**: bảng `AttendanceRecord` (4 trạng thái: có mặt, đi muộn, vắng có phép, vắng không phép) và `AttendanceSheet` (lần điểm danh đầu/cuối, Giáo vụ xác nhận, chép GV của buổi để tính lương); GV dạy buổi (và Chủ TT) điểm danh trên điện thoại (mặc định có mặt, nút "Tất cả có mặt", thanh dưới "x/N có mặt"); trang "Xác nhận buổi dạy" chọn nhiều buổi, buổi GV chưa điểm danh không chọn được, điểm danh trễ hiện "trễ 3 giờ"; bỏ xác nhận để GV sửa; `confirmedSessionsBetween` cho lương chỉ trả buổi đã xác nhận; HV xem trạng thái của mình ở trang buổi và tỷ lệ chuyên cần ở "Lớp của tôi"; trang lớp hiện % chuyên cần từng HV; trang chủ GV có "Buổi dạy hôm nay" kèm nút Điểm danh, trang chủ admin có ô số buổi chờ xác nhận; audit `attendance.recorded/confirmed/unconfirmed`; test luật, tích hợp, e2e máy tính + điện thoại. Chốt (tạm): điểm danh mở từ giờ bắt đầu buổi, không có hạn chót, sửa được tới khi Giáo vụ xác nhận (Giáo vụ không tự sửa điểm danh vì ma trận chỉ cho GV và Chủ TT); xác nhận chỉ khi buổi đã kết thúc và đã điểm danh; điểm danh sau giờ tan lớp quá 2 giờ thì báo trễ; tỷ lệ chuyên cần = (có mặt + đi muộn) / số buổi đã điểm danh, vắng có phép vẫn tính là vắng; danh sách điểm danh = HV của lớp vào ngày học cộng HV đã được điểm danh trước đó; hàng chờ xét 60 ngày gần nhất, tab đã xác nhận 30 ngày; "Xác nhận buổi dạy" không thêm vào menu (vào từ ô trang chủ, Ctrl+K, nút trên Thời khóa biểu); chưa có nút "Nhắc GV" (chờ thông báo G2-07); bỏ xác nhận chưa bị chặn theo kỳ lương (chặn khi làm lương). |
| G2-07 | `tuition` lõi: tạo khoản thu và các đợt khi nghe `enrollment.added` có `billing=auto` (giá lấy từ bảng giá; HV nhập kèm công nợ đầu kỳ dùng `billing=none` để không thu trùng). Lớp còn "Đang tuyển" thì chờ `class.opened` mới sinh học phí. Ghi nhận tiền mặt, công nợ, gia hạn, biên nhận. Giảm giá trong mức cho phép; vượt mức, hoàn tiền, xóa khoản thu đi qua luồng Giáo vụ đề xuất → Chủ TT duyệt | I.2, I.3 | tdd → gp / sec | G2-03, G2-04 | HV chỉ thấy phần mình. Giáo vụ không áp được giảm giá vượt mức. **Xong 19/12/2026**: bảng `TuitionSettings`, `Charge` (mỗi ghi danh đúng 1 khoản, CHECK số tiền), `Installment`, `ChargeDiscount`, `ApprovalRequest` (mỗi khoản thu tối đa 1 yêu cầu đang chờ mỗi loại), `TuitionPayment`, `Receipt` (số BN-000123); consumer `tuition.createCharge` (chỉ `billing=auto`, lớp đang học) và `tuition.billOpenedClass` (lớp mở thì sinh học phí cho HV đã ghi danh), idempotent; Giáo vụ/Chủ TT: trang Học phí (còn phải thu, quá hạn, chờ duyệt; thẻ Còn nợ/Quá hạn/Đã đóng đủ/Đã hủy/Chờ duyệt, tìm theo tên không dấu hoặc mã HV), trang khoản thu (thu tiền mặt một phần hoặc đủ kèm biên nhận in được, số tiền bằng chữ; gia hạn có lý do, giữ hạn đầu; giảm giá trong mức áp ngay, vượt mức thì gửi Chủ TT kèm lý do; hủy khoản chưa đóng: Chủ TT hủy ngay, Giáo vụ đề nghị); Chủ TT duyệt/từ chối từ hàng chờ hoặc trong trang khoản thu; HV: trang Học phí (cần đóng, đợt gần hạn, các khoản theo lớp, lịch sử đóng, biên nhận), biên nhận của HV khác trả 404; thẻ học phí trên trang chủ HV và ô Học phí trên trang chủ admin; thẻ Học phí trong hồ sơ HV; menu Học phí cho admin và HV, lệnh Ctrl+K duyệt yêu cầu; sự kiện `tuitionPayment.recorded`; audit `charge.created`, `tuition.cashRecorded`, `tuition.dueExtended`, giảm giá, đề nghị/duyệt/từ chối, hủy; luật `discount.apply`, `charge.voidPropose`, `charge.voidApprove` chuyển sang G2-07; test luật, tích hợp, e2e máy tính + điện thoại. Chốt (tạm): giá = học phí của lớp (giá theo khóa, không tính theo buổi còn lại); mặc định 1 đợt, hạn 7 ngày sau ngày bắt đầu tính phí, các đợt cách 30 ngày, Giáo vụ tự giảm tới 10% giá gốc, bật tiền mặt (bảng cài đặt đã có, màn hình cài đặt làm ở G2-12); ngày bắt đầu tính phí = ngày muộn hơn giữa ngày mở lớp và ngày vào lớp; lớp 0đ không sinh khoản thu; chia đợt làm tròn 1.000đ, phần dư vào đợt 1; giảm giá trừ từ đợt cuối ngược lên; chỉ hủy được khoản chưa đóng đồng nào, hoàn tiền để G2-21 (sổ số dư, công thức); tiền mặt ghi theo từng đợt, không quá số còn thiếu, ngày thu là hôm nay; gia hạn phải muộn hơn hạn hiện tại, không lùi về quá khứ, tối đa 180 ngày; báo HV khi đóng tiền chờ thông báo G2-13; danh sách công nợ sắp xếp trong bộ nhớ (tối đa 2000 khoản đang mở). |
| G2-08 | `materials`: GV tải lên, link tạm 5 phút, chỉ thành viên lớp tải về | 3H, 9 | gp / sec | G2-03 | Không có link tạm thì không tải được  **Xong 19/12/2026**: bảng `Material` (CHECK dung lượng ≤ 20 MB, tên không rỗng; khóa file `materials/<lớp>/<uuid>.<đuôi>`); module `materials` (tầng 3): GV đang phụ trách và Chủ TT/Giáo vụ tải lên khi lớp đang tuyển/đang học, HV và GV của lớp xem, người ngoài lớp nhận 404; mỗi lần bấm Mở là link tạm 5 phút có chữ ký (bỏ chữ ký thì kho file trả 403); xóa thì xóa luôn file nên link cũ hết dùng; `@ttt/contact-guard` có bộ che cơ bản `maskContacts` (số điện thoại kể cả có dấu cách/chấm/+84, email, @tên, link Zalo/Facebook/Telegram...) dùng cho tên, mô tả và tên file; trang `/tai-lieu` (GV, HV) và `/tai-lieu/[id]` (hộp thoại tải lên tự điền tên từ tên file, báo file quá 20 MB ngay ở máy), lối vào từ Lớp của tôi, thẻ Tài liệu trong trang lớp của admin, menu GV thêm Tài liệu, HV có lệnh `Ctrl+K`; audit `material.uploaded`/`material.deleted`; test luật, tích hợp, e2e máy tính + điện thoại. Chốt (tạm): (1) bộ che liên lạc là bản cơ bản cùng chữ ký hàm, G3-01..03 thay bằng bản đầy đủ; (2) chỉ lưu bản đã che, không giữ bản gốc; admin tải lên không bị che (mục 6.1); (3) nhận PDF, JPG/PNG/WebP, DOCX/XLSX/PPTX, MP3/M4A, tối đa 20 MB, xét loại theo nội dung file; giới hạn body Next.js nâng lên 21 MB; (4) chỉ tải lên khi lớp đang tuyển/đang học; lớp kết thúc thì thành viên còn xem 90 ngày kể từ ngày kết thúc (mục 5), lớp hủy hoặc quá 90 ngày thì chỉ admin xem; HV bị chuyển/rút khỏi lớp mất quyền ngay; (5) GV chỉ xóa tài liệu mình gửi khi lớp còn mở, admin xóa được mọi tài liệu; (6) ghi nhật ký khi tải lên và xóa, không ghi mỗi lần tải về; không phát sự kiện; (7) menu HV đã đủ 5 nút nên HV vào Tài liệu từ Lớp của tôi và `Ctrl+K`. |
| G2-09 | Duyệt ảnh đại diện mới (trước khi có OCR) | 6.1 | gp / react | G1-12 | Ảnh chưa duyệt không hiện cho người khác . **Xong 19/12/2026**: bảng `ProfilePhoto` (PENDING/APPROVED/REJECTED/REPLACED; mỗi người tối đa 1 ảnh chờ duyệt bằng unique index một phần; CHECK ≤ 5 MB; từ chối bắt buộc có lý do) và `User.avatarPhotoId`; trang Tôi có thẻ "Ảnh đại diện" (nút chọn ảnh tiếng Việt, xem trước, gửi để duyệt, gỡ ảnh có hỏi lại, hộp "đang chờ duyệt", báo ảnh bị từ chối kèm lý do); trang `/quan-tri/duyet-anh` cho Chủ TT/Giáo vụ (lưới ảnh chờ, cũ trước, so với ảnh đang dùng, Duyệt một chạm, Từ chối kèm lý do gợi ý), người khác 404; ảnh chỉ mở qua route `/anh-dai-dien/[id]` → link tạm 5 phút có chữ ký (ảnh chờ duyệt chỉ chủ ảnh và admin mở được, người khác 404); avatar ở thanh bên; ô "Duyệt ảnh đại diện" trên trang chủ admin khi có ảnh chờ, lệnh Ctrl+K; audit `avatar.submitted/approved/rejected/removed`; test luật, tích hợp, e2e máy tính + điện thoại. Chốt (tạm): (1) ảnh của Chủ TT/Giáo vụ tự duyệt; (2) chỉ nhận JPG/PNG/WebP tối đa 5 MB, kiểm tra theo byte đầu file; (3) gửi ảnh mới khi đang có ảnh chờ thì thay ảnh chờ cũ; (4) ảnh bị thay hoặc gỡ chuyển REPLACED và xóa file; (5) avatar mới hiện ở thanh bên và trang Tôi, các danh sách khác (lớp, chat) dùng ở G2-10/G3; (6) chưa gửi thông báo khi duyệt/từ chối, chờ G2-13; (7) 3 lý do từ chối gợi ý: có thông tin liên lạc, không rõ mặt, không phù hợp. |
| G2-12 | Cài đặt học phí (chỉ Chủ TT): bảng giá, quy tắc và mức giảm tối đa, chia đợt, số ngày nhắc + giờ gửi, bật/tắt phương thức. Sửa tài khoản ngân hàng cần xác nhận lại 2FA, ghi audit, báo mọi Chủ TT. Đổi bảng giá chỉ áp dụng khoản thu mới | I.1 | tdd → gp / sec | G2-07, G1-09 | Giáo vụ gọi API cài đặt thì 403. Sửa tài khoản ngân hàng thiếu 2FA thì bị từ chối . **Xong 19/12/2026**: trang `/quan-tri/hoc-phi/cai-dat` chỉ Chủ TT (người khác 404, nút "Cài đặt học phí" ở trang Học phí và lệnh Ctrl+K). **Quy tắc thu**: số đợt, % giảm gợi ý khi đóng một lần, anh chị em, HV cũ, số ngày nhắc trước hạn, giờ gửi nhắc (0-23, có câu ví dụ), bật/tắt tiền mặt và chuyển khoản; CHECK khoảng giá trị ở DB; audit `tuitionSettings.updated` chỉ ghi tên trường. **Tài khoản nhận tiền**: bảng `BankAccount` 1 dòng (CHECK BIN 6 số, số TK 6-19 số, tên in hoa không dấu), chọn trong 22 ngân hàng có BIN NAPAS, tên tự bỏ dấu và in hoa; phiên quá 10 phút từ lần nhập 2FA thì phải nhập lại mã; audit `bankAccount.updated` chỉ có BIN và 4 số cuối; phát sự kiện `bankAccount.changed` (không mang số TK). **Bảng giá**: `Course.priceUnit` (khóa/tháng/buổi), chỉ Chủ TT đặt giá (`course.priceUpdated`), Giáo vụ tạo khóa chưa có giá và sửa khóa không đổi giá; form lớp gợi ý học phí theo số buổi; đổi giá không đụng lớp và khoản thu đã tạo. Hộp giảm giá ở trang khoản thu có nút "Theo cài đặt: X%". Test luật, tích hợp, e2e máy tính + điện thoại. Chốt (tạm): (1) Giáo vụ tạo khóa chưa có giá, chỉ Chủ TT đặt giá khóa; Giáo vụ vẫn đặt học phí riêng cho lớp. (2) "Theo tháng" tính 8 buổi/tháng, làm tròn lên. (3) Mức giảm là % gợi ý bấm nhanh, không tự áp; mã khuyến mãi để sau. (4) Danh sách 22 ngân hàng phổ biến có BIN. (5) Báo mọi Chủ TT qua `bankAccount.changed`, nơi nhận làm ở G2-13. (6) Bật chuyển khoản phải có tài khoản; SePay ở G2-16. (7) Hỏi lại 2FA khi lần nhập mã gần nhất quá 10 phút. |
| G2-13 | `notifications` bản tối thiểu: thông báo trong tài khoản (chuông, danh sách, đã đọc) và dòng nhắc trên trang chủ HV. Kênh là adapter để G4-06 thêm push | I.4, 3K | gp / react | G1-12 | HV thấy thông báo của mình, không thấy của người khác . **Xong 19/12/2026**: bảng `Notification` (chủ `notifications`, xóa theo tài khoản; `dedupeKey` duy nhất theo người nhận để mỗi việc chỉ nhắc một lần; CHECK tiêu đề/nội dung không rỗng và đường dẫn chỉ trong app). Module `notifications`: `notify(tx, …)` gửi trong transaction của nơi gọi qua danh sách kênh `NOTIFICATION_CHANNELS` (hôm nay chỉ kênh trong app; G4-06 cắm thêm push), xem danh sách 30 dòng/trang, số chưa đọc, mở thông báo (đánh dấu đã đọc, chỉ của mình; mã của người khác như không có), đọc tất cả. Consumer `notifications.notifyOwners` (sự kiện `bankAccount.changed`: báo mọi Chủ TT, kèm tên người đổi và giờ, không kèm số TK) và `notifications.photoReviewed` (sự kiện mới `profilePhoto.reviewed` từ G2-09: báo người gửi ảnh). Web: chuông có số chưa đọc ở thanh trên (mọi vai trò), trang `/thong-bao` (dòng chưa đọc nổi bật, bấm là sang trang liên quan, "Đánh dấu đã đọc tất cả", xem cũ hơn), dòng nhắc trên trang chủ (tối đa 3 tin chưa đọc), lệnh Ctrl+K "Thông báo". Sửa test CLI tạo Chủ TT đầu tiên không còn đếm cả bảng User (vỡ khi file test khác chạy song song). Test luật, tích hợp, e2e máy tính + điện thoại. Chốt (tạm): (1) Báo lớp khi nghỉ/dời buổi (`notifications.notifyClass`) để G6-05 làm cùng gửi theo lớp. (2) Chuông là liên kết sang trang Thông báo, không mở menu thả xuống, để dùng tốt trên điện thoại. (3) Số trên chuông cập nhật khi tải trang và sau thao tác đọc; chưa đẩy thời gian thực (push ở G4-06). (4) Thông báo không tự xóa; thời gian lưu chốt ở G6 cùng chính sách lưu trữ. (5) Dòng nhắc trang chủ hiện cho mọi vai trò. |
| G2-14 | Tác vụ nhắc học phí trong worker: chạy định kỳ theo giờ Việt Nam, ngày nhắc = hạn − số ngày cài đặt. Khóa duy nhất theo (đợt, hạn) để mỗi đợt nhắc đúng 1 lần. Bỏ qua đợt đã đóng đủ, HV bảo lưu hoặc bị vô hiệu. Nhắc số còn thiếu khi đóng một phần. Khoản tạo sau ngày nhắc thì nhắc ngay. Gia hạn thì tính lại và nhắc theo hạn mới. Quá hạn thì đánh dấu "Quá hạn", không nhắc thêm. Ghi nhịp chạy (G1-15): cả ngày không chạy thì ô tình trạng đỏ | I.4, 9.1 | tdd → gp / sfh | G2-12, G2-13, G2-04 | Ca hạn 20/12, nhắc trước 3 ngày ra đúng 1 thông báo lúc 8:00 ngày 17/12. Chạy tác vụ 2 lần không sinh thông báo thứ hai . **Xong 19/12/2026**: tác vụ `tuition-reminders` trong worker chạy 15 phút/lần, ghi nhịp chạy; ô Tình trạng hệ thống có mục mới "Nhắc học phí" (24 giờ không chạy được thì đỏ, lần gần nhất lỗi thì vàng). `tuition/reminder-rules.ts`: giờ nhắc = `reminderHour`:00 ngày (hạn − `reminderDaysBefore`) theo giờ VN; khoản tạo sau giờ nhắc thì nhắc ở lượt kế tiếp; hạn đã qua thì là quá hạn, không nhắc thêm; khóa chống trùng `nhac:<đợt>:<hạn>` nên mỗi đợt nhắc đúng 1 lần, gia hạn sinh khóa mới và nhắc lại theo hạn mới. `tuition/reminder-service.ts`: chỉ quét đợt chưa đóng đủ của khoản thu đang mở có hạn trong [hôm nay, hôm nay + số ngày nhắc]; bỏ qua HV không còn "Đang học" và tài khoản bị vô hiệu; đóng một phần thì nhắc số còn thiếu; gửi qua `notifications.notify` (chuông, trang Thông báo, dòng nhắc trang chủ). Test luật (ca 20/12 → 8:00 ngày 17/12), tích hợp (chạy 2 lần chỉ 1 thông báo, gia hạn nhắc lại, quá hạn không nhắc, bảo lưu bỏ qua), tình trạng hệ thống. Chốt (tạm): (1) Worker quét 15 phút/lần nên thông báo đến trong 15 phút sau giờ cài đặt. (2) Quá hạn chỉ đánh dấu đỏ ở trang Học phí, không gửi thêm thông báo; nhắc Giáo vụ gọi điện để G2B. (3) HV bảo lưu, nghỉ, hoàn thành không nhận nhắc. |
| G2-15 | `payments`: sinh mã chuyển khoản ngẫu nhiên theo đợt (không chứa tên HV/lớp), hiện mã VietQR + số tài khoản + nội dung dạng chữ. Trang thanh toán của HV tự cập nhật trạng thái (hỏi lại server mỗi 3 giây khi đang mở; chuyển sang realtime ở G3) | I.5 | tdd → gp / sec, react | G2-07, G2-12 | Mã duy nhất, đúng định dạng. Không có API nào cho HV tự đánh dấu đã trả |
| G2-16 | Webhook SePay `/api/webhooks/sepay`: kiểm API key, chỉ POST, giới hạn request, lưu dữ liệu thô, bỏ trùng theo mã giao dịch SePay, chỉ xử lý tiền vào. Đối chiếu mã (không phân biệt hoa thường, bỏ ký tự lạ) rồi phát `payment.matched`. Thiếu → ghi một phần; thừa, sai mã, đợt đã đóng → danh sách cần xử lý. **Đối chiếu tên trường và cách xác thực theo tài liệu SePay chính thức trước khi code** | I.5, 9 | tdd → gp / sec | G2-15, G1-03 | Tiêu chí "Thanh toán SePay" mục 13 xanh với webhook giả lập |
| G2-17 | Tác vụ đối soát SePay mỗi 15 phút qua API để bù webhook bị lỡ. Cảnh báo Chủ TT khi 3 ngày không có webhook mà còn khoản thu mở | I.5 | gp / sfh | G2-16 | Tắt webhook rồi tạo giao dịch, sau ≤ 15 phút được ghi nhận |
| G2-18 | Trang Giáo vụ: "Giao dịch chưa khớp" (gán tay vào khoản thu, có audit), "Cần xử lý" (tiền thừa: trừ đợt sau hoặc đề xuất hoàn), lịch sử nhắc học phí, bảng giao dịch theo ngày | I.2, I.5 | gp / react, sec | G2-16 | Gán tay ghi audit log |
| G2-10 | Giao diện admin, GV, HV cho các module trên, kể cả trang cài đặt học phí của Chủ TT và trang học phí/thanh toán của HV. Trang chủ "việc cần làm" của cả 4 vai trò theo bảng 2A.2 | 3B–3I, 2A | gp + `ui-ux-pro-max` / react, a11y | G2-01..08, G2-12..18 | Đạt các chỉ tiêu 2A.4 về điểm danh, đóng học phí, tạo lớp, duyệt yêu cầu |
| G2-23 | Chấm điểm UX bằng `ecc:gan-evaluator` + thử với 1 người thật mỗi vai trò, sửa chỗ vấp | 2A.5 | gan-evaluator, e2e | G2-10, G2-11 | Mỗi vai trò làm được 5 việc chính không cần hỏi |
| G2-19 | `holidays`: danh sách ngày lễ cố định, tính Tết và Giỗ Tổ theo âm lịch, ngày nghỉ riêng, phát `holiday.confirmed`. `schedule` nghe sự kiện này để liệt kê buổi bị ảnh hưởng, đề xuất dời nối cuối khóa không trùng GV/phòng, thông báo lớp (chạm 2 module, `arch` duyệt). Lùi hạn học phí rơi vào ngày nghỉ (bật/tắt) | S | tdd → gp / db | G2-05, G2-14 | Tiêu chí "Lịch nghỉ lễ" mục 13 xanh |
| G2-20 | `academic` học bù: quyền bù theo loại vắng, tối đa N buổi/khóa, xếp vào buổi cùng bài lớp khác còn chỗ, hiện trong lịch HV và danh sách điểm danh lớp kia | R, 5 | tdd → gp / sec | G2-06 | Vượt N buổi thì bị từ chối |
| G2-21 | Sổ số dư học phí trong `tuition` + chuyển lớp giữa khóa (quy buổi còn lại ra tiền, sinh khoản bổ sung hoặc số dư), bảo lưu (tạm dừng nhắc, nhắc Giáo vụ 14 ngày trước hạn, xử lý hết hạn theo cài đặt), hoàn phí theo công thức + Chủ TT duyệt. Cài đặt quy định học vụ cho Chủ TT | R, I | tdd → gp / sec | G2-07, G2-20 | Mỗi công thức có test với số cụ thể |
| G2-22 | `imports`: file mẫu Excel (HV, GV, khóa, lớp, xếp lớp, công nợ đầu kỳ; mẫu lead làm ở G2B-01), đọc và kiểm tra từng dòng trước khi ghi, không tạo trùng theo SĐT/email, tài khoản chưa kích hoạt, lô nhập có mã, hủy cả lô trong 7 ngày, file đã nhập xóa sau 30 ngày. Xếp lớp từ file nhập phát `enrollment.added` với `origin=import`, `billing=none` khi có công nợ đầu kỳ | T | tdd → gp / sec, db | G2-01..03, G2-07 | Tiêu chí "Nhập dữ liệu" mục 13 xanh |
| G2-11 | Lấp các ô ma trận mục 7 của giai đoạn này (kể cả học phí, SePay, học bù, chuyển lớp, nhập dữ liệu) + E2E luồng tạo lớp, đóng học phí bằng webhook giả lập, chuyển lớp, dời buổi nghỉ lễ | 13 | e2e, tdd | G2-10, G2-19..22 | Xanh |

**Hết giai đoạn 2, trung tâm chạy thật được** (requirement mục 12).

### Giai đoạn 2B: Tuyển sinh và hóa đơn điện tử

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G2B-01 | `leads`: hồ sơ lead, nguồn, trạng thái, người phụ trách, ghi nhận đồng ý lưu dữ liệu, xóa sau 12 tháng nếu không đăng ký. Mẫu Excel nhập lead đang tư vấn, dùng lại khung `imports` của G2-22 | Q, T, 8.1 | tdd → gp / sec | G2, G2-22 | Job xóa chạy đúng hạn |
| G2B-02 | Lịch hẹn gọi lại/học thử + nhắc Giáo vụ trong tài khoản | Q | gp / react | G2B-01, G2-13 | Nhắc đúng giờ hẹn |
| G2B-03 | Test xếp lớp: điểm theo kỹ năng, trình độ đề xuất, gợi ý lớp phù hợp còn chỗ | Q | gp / ts | G2B-01, G2-03 | Có test gợi ý lớp |
| G2B-04 | Học thử: gắn lead vào buổi có sẵn, GV thấy tên (không SĐT) và ghi nhận xét | Q, 7 | gp / sec | G2B-01, G2-05 | View cho GV không có SĐT lead |
| G2B-05 | Chuyển lead thành HV trong một thao tác (hồ sơ, tài khoản, xếp lớp, khoản thu). Danh sách chờ, sĩ số tối thiểu để mở lớp (lớp "Đang tuyển" chưa sinh học phí) | Q, D | tdd → gp / arch | G2B-01, G2-03, G2-07 | Tiêu chí "Tuyển sinh" mục 13 xanh |
| G2B-06 | Báo cáo tuyển sinh: lead theo nguồn, tỷ lệ chuyển đổi theo nguồn và người phụ trách, lý do không đăng ký. Chủ TT xem toàn bộ, Giáo vụ chỉ xem lead mình phụ trách | Q, 7 | gp / react, sec | G2B-05 | Số liệu khớp dữ liệu mẫu. Giáo vụ không thấy số của người khác |
| G2B-07 | `invoicing` (bắt buộc): adapter nhà cung cấp hóa đơn điện tử, cài đặt kết nối có 2FA, hóa đơn nháp khi ghi nhận khoản đóng (chỉ nghe `tuitionPayment.recorded`, gồm cả tiền mặt và chuyển khoản, để không phát hành trùng), thông tin người mua (HV, phụ huynh, hoặc công ty với tên, mã số thuế, địa chỉ), phát hành tự động hoặc Giáo vụ bấm khi Chủ TT cho phép, trạng thái "Lỗi phát hành" và phát hành lại không trùng (lỗi quá 24 giờ thì ô tình trạng đỏ), HV tải hóa đơn, hóa đơn điều chỉnh/thay thế khi hoàn phí, lưu 10 năm | U, 8.1 | tdd → gp / sec | G2-16, G2-21 | Tiêu chí "Hóa đơn điện tử" mục 13 xanh trên môi trường thử của nhà cung cấp |
| G2B-08 | Giao diện và E2E cho tuyển sinh: lead → học thử → đăng ký → HV có tài khoản và khoản thu | Q, 13 | gp / react, a11y, e2e | G2B-01..06 | Playwright xanh |

### Giai đoạn 3: Kết bạn và chat văn bản

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G3-01 | `contact-guard` chuẩn hóa: NFKC, ký tự vô hình, chữ số Unicode, chữ Hán, từ số Việt/Anh/pinyin, chữ giống số | 6.3.1 | tdd → gp / ts | G1-02 | Ca lách 1–12 có test |
| G3-02 | `contact-guard` trích chuỗi số, nhận diện SĐT, chuỗi đảo ngược, email, ID, link, Base64/hex, cờ SUSPICIOUS | 6.3.2–7 | tdd → gp / sec | G3-01 | Ca lách 1–15, 19–22 che đúng dạng |
| G3-03 | Bộ 300 câu không che nhầm (HSK1–4, học phí, lịch) + đo tỷ lệ | 6.4 | tdd | G3-02 | Che nhầm ≤ 1% |
| G3-04 | `crypto`: AES-256-GCM, khóa ngoài DB và ngoài backup | 6.5 | gp / sec | G1-02 | Test mã hóa/giải mã, khóa sai thì lỗi |
| G3-05 | `friendships`: điều kiện chung lớp, lời mời, hủy, chặn, Chủ TT hủy hộ có audit. Chặn kết bạn và chat 1-1 GV ↔ HV dưới ngưỡng tuổi (mặc định 16, Chủ TT đổi được), tự hết áp dụng khi HV đủ tuổi. HV học bù không mở quyền kết bạn với lớp kia | 4N, 5 | tdd → gp / sec | G2-03 | Tiêu chí kết bạn và "Bảo vệ HV nhỏ tuổi" mục 13 xanh |
| G3-06 | Schema chat: 1-1, nhóm lớp, hộp thư Trung tâm; tin đã che + bản gốc mã hóa; cờ | 4O, 6.5 | gp / db | G3-04 | Migration được duyệt |
| G3-07 | `apps/realtime`: Socket.IO + Redis adapter, xác thực phiên, gửi/nhận, đã xem, đang gõ | 4O | gp / sec, perf | G3-06 | Hai trình duyệt chat được với nhau |
| G3-08 | Ghép nhiều tin (5 tin / 10 phút), che lại tin cũ và đẩy cập nhật | 6.3.4 | tdd → gp / sec | G3-02, G3-07 | Số tách 3 tin bị che lại, có cờ |
| G3-09 | Nhóm chat lớp đồng bộ theo sự kiện lớp, chỉ đọc khi lớp kết thúc, vòng đời mục 5 | 3D, 5 | gp / arch | G2-04, G3-07 | Mỗi dòng bảng mục 5 có test |
| G3-10 | Thu hồi tin: người nhận không thấy, bản gốc còn, admin thu hồi hộ cần lý do + audit | 4O | gp / sec | G3-07 | Có test |
| G3-11 | Che trong hồ sơ, tên nhóm, tên file, mô tả tài liệu | 6.1 | gp / ts | G3-02 | Ca lách 21 xanh |
| G3-12 | Chủ TT đọc chat (có audit), trang "Tin bị gắn cờ", vi phạm 3 lần/7 ngày thì báo, tạm khóa chat | 6.5 | gp / sec, react | G3-08 | Mỗi lần đọc có bản ghi audit |
| G3-13 | GV gửi ảnh/file trong nhóm lớp. HV và chat 1-1 chỉ văn bản | 4O | gp / sec | G3-07, G2-08 | HV gửi file thì bị từ chối |
| G3-14 | Giao diện chat giống Zalo + E2E | 4O | gp / react, a11y, e2e | G3-07..13 | Playwright xanh |

### Giai đoạn 4: Gọi video, push, PWA

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G4-01 | LiveKit + TURN trong Compose, simulcast, tối đa 9 ô video | 4P, 10 | gp / sec, perf | G1-03 | Gọi 10 người ổn định |
| G4-02 | `calls`: cấp token chỉ trong khung giờ buổi học ±15 phút, chỉ thành viên lớp, HV không mở được. Ngày nghỉ lễ thì không mở được, trừ buổi đã dời sang ngày đó. HV học bù vào được đúng buổi bù của lớp kia. HV bảo lưu không vào được | 4P, S, R, 5 | tdd → gp / sec | G2-05, G2-19, G2-20 | Tiêu chí gọi video mục 13 xanh |
| G4-03 | Quyền trong phòng: GV tắt mic HV, cho phép chia sẻ màn hình | 4P | gp / react | G4-02 | Có test |
| G4-04 | Webhook LiveKit ghi log vào/ra, gợi ý điểm danh cho Giáo vụ | 3F, 4P | gp / sfh | G4-02, G2-06 | Log đủ |
| G4-05 | Chat trong phòng gọi đi qua `contact-guard` | 4P | gp / sec | G3-02 | Có test |
| G4-06 | Web Push VAPID không kèm nội dung + PWA, cắm làm kênh mới của `notifications` (nhắc học phí cũng tự có push) | 4O, I.4, 10 | gp / sec | G3-07, G2-13 | Push không chứa nội dung tin |
| G4-08 | Trang thanh toán của HV chuyển từ hỏi lại định kỳ sang cập nhật realtime | I.5 | gp / react | G3-07, G2-15 | Đổi trạng thái ≤ 5 giây sau webhook |
| G4-07 | Đo tải 2 lớp gọi cùng lúc trên VPS thử nghiệm | 10 | perf | G4-01 | Có số đo CPU, băng thông |

### Giai đoạn 5: Quét ảnh và file

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G5-01 | Hàng đợi quét trong worker, giới hạn CPU | 6.3.6 | gp / perf | G2-04 | Quét không làm chậm chat |
| G5-02 | OCR Tesseract (`chi_sim`, `vie`, `eng`) + đọc QR, ẩn ảnh chờ duyệt | 6.3.6 | gp / sec | G5-01 | Ca lách 16 xanh |
| G5-03 | Trích văn bản PDF/Word/Excel rồi chạy `contact-guard` | 6.3.6 | gp / sec | G5-01 | Ca lách 18 xanh |
| G5-04 | OCR ảnh đại diện thay cho duyệt tay, mở gửi ảnh/file cho mọi người | 4O, 6.1 | gp / sec | G5-02 | Có test |

### Giai đoạn 6: Hoàn thiện

| Mã | Task | Mục YC | Làm / Duyệt | Phụ thuộc | Xong khi |
|---|---|---|---|---|---|
| G6-01 | `grades`: điểm, thi thử HSK, nhận xét | 3G | gp / sec | G2 | Ô ma trận xanh |
| G6-02 | `payroll`: buổi đã xác nhận × đơn giá, Chủ TT chốt | 3J | tdd → gp / sec | G2-06 | Có test tính lương |
| G6-03 | `reports`: dashboard, doanh thu chỉ Chủ TT xem | 3L | gp / react, sec | G2-07 | Giáo vụ không thấy doanh thu |
| G6-04 | Xuất Excel có audit | 3M, 7 | gp / sec | G6-03 | Mỗi lần xuất có bản ghi |
| G6-05 | `notifications` bản đầy đủ: admin gửi thông báo cho toàn trung tâm, lớp, cá nhân (xây trên G2-13) | 3K | gp / react | G4-06, G2-13 | Có test |
| G6-06 | Yêu cầu dữ liệu cá nhân + job xóa/ẩn danh theo bảng 8.1: tin nhắn, ảnh/file chat, audit log, lead quá 12 tháng thì xóa; hồ sơ HV/GV nghỉ quá 12 tháng thì ẩn danh; audit log dọn bằng cách drop partition qua `retention_owner` (mục 1.3); **không đụng** học phí, hóa đơn, lương (giữ 10 năm). Phải chạy trước tháng thứ 12 kể từ khi đưa vào dùng | 8 | tdd → gp / sec | G2-04 | Tiêu chí "Thời hạn lưu" mục 13 xanh |
| G6-07 | Thử khôi phục backup trên máy khác, chuyển sang VPS chính thức | 9, 13 | gp / sec | G1-13 | Khôi phục thành công |
| G6-08 | Rà toàn bộ tiêu chí mục 13 + security review cuối | 13 | sec, e2e | tất cả | Mọi tiêu chí xanh |

## 5. Chạy song song

| Giai đoạn | Làn A | Làn B | Làn C |
|---|---|---|---|
| G1 | G1-04 → 05 → 06 | G1-00 (chạy ngay, chờ Chủ TT chọn) → G1-07 → 08 → 09 → 10 → 12 | G1-03 → 13 |
| G1 (thêm) | — | — | G1-13 → 15 |
| G2 | G2-01, 02 → 03 → 05 → 06 → 20 → 19 → 08 | G2-04 → 07 → 12 → 15 → 16 → 17 → 18 → 21 | G2-13 → 14 → 09 → 22 |
| G2B | G2B-01 → 02 → 04 | G2B-03 → 05 → 06 | G2B-07 → 08 |
| G3 | G3-01 → 02 → 03 | G3-04 → 06 → 07 | G3-05 |
| G4 | G4-01 → 07 | G4-02 → 03, 04 | G4-06 |

**Nên làm `contact-guard` (G3-01..03) ngay từ G1**, song song với nền tảng: đây là thư viện thuần không cần DB, và là phần rủi ro cao nhất (che nhầm ≤ 1%, 22 cách lách).

## 6. Cổng chất lượng mỗi giai đoạn

1. `pnpm build`, `lint`, `typecheck`, `test`, `check:comments` xanh.
2. Các ô ma trận mục 7 thuộc giai đoạn có test cả được phép và bị cấm.
3. `ecc:security-reviewer` không còn lỗi CRITICAL/HIGH.
4. Playwright cho luồng chính xanh.
5. **UX:** ảnh chụp mọi màn hình mới ở 360/768/1280px cho đủ vai trò liên quan. `ecc:gan-evaluator` chấm đạt bảng 2A.4. Lighthouse hiệu năng và truy cập ≥ 90. Không còn màn hình thiếu trạng thái tải/trống/lỗi.
6. Triển khai lên VPS thử nghiệm, `ecc:doc-updater` cập nhật tài liệu.

## 7. Việc trung tâm cần trả lời trước giai đoạn liên quan

**Đã chốt** (requirement mục 14.1): không có tài khoản phụ huynh; thanh toán VietQR + SePay; đã có tài khoản ngân hàng riêng; chạy trên VPS; lưu dữ liệu 12 tháng (trừ chứng từ tài chính); cần hóa đơn điện tử; dùng quy định học vụ mặc định (2 buổi bù/khóa, bảo lưu 6 tháng, phí hủy 0%); không gửi cảnh báo kỹ thuật ra ngoài.

**Còn cần trước giai đoạn liên quan:**

| Câu hỏi | Cần trước | Nếu chưa có thì |
|---|---|---|
| Gói SePay (14.2.2) | G2-16 chạy thật | Phát triển và kiểm thử bằng webhook giả lập |
| Nhà cung cấp VPS, tên miền, nơi đặt backup ngoài VPS (14.2.1) | G1-13 | Dùng VPS thử nghiệm tạm. Chưa chọn nơi backup thì G1-13 chưa xong |
| Nhà cung cấp hóa đơn điện tử, mẫu, ký hiệu, thuế suất (14.2.3) | G2B-07 | Viết adapter theo một nhà cung cấp dự kiến, kiểm thử trên môi trường thử của họ |
| Rà pháp lý thời hạn lưu và căn cứ pháp lý (14.2.4) | G6-06 | Dùng 12 tháng như đã chốt |
| Nhà cung cấp SMS cho OTP phụ huynh (mới) | OTP phụ huynh chạy thật (G1-10 đã xong với adapter giả lập) | Dùng phiếu giấy scan; nút gửi mã báo lỗi trên production |
| Danh sách lead và học viên cũ trên Excel | G2-22 chạy thật | Phát triển bằng file mẫu tự tạo |
