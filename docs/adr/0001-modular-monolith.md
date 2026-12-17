# ADR-0001: Modular monolith, 3 tiến trình, chạy trên 1 VPS

- Trạng thái: Đã duyệt (17/12/2026)
- Ngày: 17/12/2026
- Người soạn: ecc:architect
- Người duyệt: Chủ TT
- Sửa đổi 17/12/2026 (G1-03): MinIO đã ngừng phát hành Docker image (Docker Hub và quay.io đều từ chối tải). Kho file dùng RustFS 1.0.7 (Apache-2.0, cùng API S3). App chỉ gọi API S3 chuẩn nên đổi sang MinIO hay dịch vụ S3 khác chỉ cần sửa `compose.yaml` và `.env`
- Liên quan: requirement 1, 9, 9.1, 10, 11, 12; plan 1, 1.1, 1.2, 1.4

## Bối cảnh
- Quy mô nhỏ: dưới 200 HV, 1 cơ sở, 4 vai trò, 1–2 Chủ TT (mục 1, 2).
- Một VPS 4 vCPU, 8 GB RAM (mục 10). Không có người vận hành. Không gửi cảnh báo kỹ thuật ra ngoài (9.1). Vì vậy càng ít thứ có thể hỏng càng tốt.
- Các loại tải khác hẳn nhau:
  - Web: request ngắn, ít người dùng cùng lúc.
  - Chat: kết nối WebSocket giữ lâu, có đã xem, đang gõ (4O).
  - Video: LiveKit tốn CPU và băng thông. Tối đa 2 lớp gọi cùng lúc, không quá 2 vCPU (9.1, 10).
  - Việc nền: OCR/QR tốn CPU (6.3.6), nhắc học phí đúng giờ Việt Nam và đúng 1 lần (I.4), đối soát SePay mỗi 15 phút (I.5), dọn dữ liệu theo hạn (8.1).
- Luồng tiền cần nhất quán: khoản thu → khoản đóng → sổ số dư → hóa đơn (I, R, U).
- Công nghệ đã chốt ở mục 11.
- Code do tối đa 3 sub-agent viết song song (plan 3). Ranh giới phải rõ và kiểm được bằng máy.

## Quyết định
1. Một repo pnpm + Turborepo. Toàn bộ nghiệp vụ nằm trong `packages/domain`, dùng chung cho mọi tiến trình. Ranh giới package và module xem ADR-0002.
2. Ba tiến trình Node. Build chung một Docker image, chạy 3 container với 3 lệnh khởi động khác nhau.

| Tiến trình | Làm gì | Vì sao tách riêng |
|---|---|---|
| `apps/web` | Next.js App Router: trang, route handler, server action, `/api/webhooks/sepay` | Request ngắn. Deploy lại web không được làm rớt chat |
| `apps/realtime` | Socket.IO: gửi/nhận tin, đã xem, đang gõ. Đẩy trạng thái thanh toán cho trang HV. Ngắt kết nối khi tài khoản bị khóa | Kết nối giữ lâu. Route handler của Next.js không hợp để giữ WebSocket |
| `apps/worker` | BullMQ: outbox dispatcher, tác vụ định kỳ (giờ Asia/Ho_Chi_Minh), quét OCR/QR, gửi push, dọn theo hạn, đối soát SePay | Việc tốn CPU không được chặn web. Chỉ một nơi chạy tác vụ định kỳ, nên không chạy trùng |

3. Hạ tầng chạy bằng Docker Compose trên cùng VPS:

| Thành phần | Dùng để | Ghi chú |
|---|---|---|
| PostgreSQL | Nơi duy nhất giữ dữ liệu nghiệp vụ, kể cả outbox và audit log | Sao lưu hằng ngày, mã hóa, lưu ngoài VPS (9) |
| Redis | Socket.IO adapter. Pub/sub từ worker sang realtime. Hàng đợi BullMQ. Rate limit (đăng nhập, webhook). Trạng thái online, đang gõ. Bộ đệm ghép 5 tin/10 phút (6.3.4) | **Thêm so với mục 11.** Không giữ dữ liệu nghiệp vụ nào mà Postgres không có. Mất Redis thì chậm lại, không mất dữ liệu. Không sao lưu |
| Kho file S3 (RustFS, thay MinIO) | File chat, tài liệu, ảnh đại diện, scan phiếu đồng ý, hợp đồng GV, file Excel nhập | Chỉ truy cập qua link tạm 5 phút (9) |
| LiveKit + TURN | Video tự host (4P, 9) | Giới hạn 2 vCPU (9.1) |
| Caddy | HTTPS, `X-Robots-Tag: noindex`, robots.txt chặn toàn site (9) | Chỉ mở ra ngoài: web, realtime, LiveKit, TURN |
| GlitchTip | Theo dõi lỗi tự host, lọc dữ liệu cá nhân trước khi gửi (9.1, 11) | Dùng Postgres và Redis chung, nhưng database và user riêng |

4. Ràng buộc đi kèm:
   - Postgres là nơi giữ sự thật. Khi khởi động, worker đăng ký lại các tác vụ định kỳ và dispatcher đọc lại outbox chưa phát. Redis có mất dữ liệu thì hệ thống tự hồi phục.
   - Mỗi container có giới hạn CPU và RAM. Mức cụ thể đặt ở G1-03, đo lại ở G4-07. LiveKit không quá 2 vCPU.
   - Chỉ `/api/webhooks/sepay` không cần đăng nhập (9, I.5). Webhook của LiveKit (G4-04) chỉ đi trong mạng Docker nội bộ, không qua Caddy, và phải kiểm chữ ký.
   - Mọi thời điểm lưu ở UTC. Mọi tác vụ định kỳ và mọi "ngày" nghiệp vụ (hạn đóng, ngày nghỉ) tính theo Asia/Ho_Chi_Minh.

## Phương án đã cân nhắc

### A. Microservices
- Ưu: mỗi phần deploy và mở rộng riêng.
- Nhược và vì sao loại:
  - 23 module trên 1 VPS 8 GB: RAM và công vận hành tăng gấp nhiều lần, mà không có người trực.
  - Luồng tiền cần một transaction. Tách DB thì luồng nào cũng phải làm saga và bù trừ.
  - Không có nhiều đội cần deploy độc lập.
  - Không có cảnh báo ra ngoài (9.1), nên lỗi rải rác trên nhiều service càng khó phát hiện.

### B. Một tiến trình Next.js làm hết
- Ưu: ít container nhất.
- Nhược và vì sao loại:
  - Mỗi lần deploy web là rớt mọi kết nối chat.
  - OCR chạy chung event loop làm chậm trang và webhook thanh toán. Mục 6.3.6 yêu cầu quét không làm chậm chat và video.
  - Tác vụ định kỳ trong web dễ chạy trùng hoặc bị bỏ khi web restart. Nhắc học phí phải đúng 1 lần (I.4).

### C. Supabase hoặc BaaS khác
- Ưu: có sẵn auth, storage, realtime.
- Nhược và vì sao loại:
  - Bản cloud: dữ liệu cá nhân và tin nhắn nằm ở bên thứ ba. Phải thêm vào hồ sơ đánh giá tác động (8.3). Video vẫn phải tự host (9).
  - Bản tự host: hơn 10 container (Auth, PostgREST, Realtime, Storage, Kong, Studio...), nặng hơn phương án đã chọn trên 8 GB.
  - Phân quyền bằng RLS khó làm "view theo vai trò" (bỏ trường liên lạc) và khó test đủ ma trận mục 7.
  - Logic chat (che liên lạc, ghép tin, chặn, tạm khóa chat) vẫn phải chạy trên server riêng. Vẫn cần một tiến trình như `apps/realtime`.
  - Auth phải sửa nhiều: 2FA bắt buộc cho admin, chặn kích hoạt khi chưa có đồng ý phụ huynh, hết phiên 15/30 phút (3A).

### D. Next.js chỉ làm giao diện, thêm API server riêng (NestJS hoặc Fastify)
- Vì sao loại: thêm một tiến trình và một lớp HTTP nội bộ mà không được gì thêm. Server action gọi thẳng `packages/domain` cũng đã tách nghiệp vụ khỏi giao diện.

## Hệ quả

### Tốt
- Deploy bằng một lệnh `docker compose`. Chỉ có một DB để sao lưu và khôi phục (9: khôi phục trong 4 giờ).
- Luồng tiền dùng transaction thật, không cần saga.
- Chat, video, OCR không kéo chậm web và webhook.
- Dời LiveKit hoặc worker sang máy khác chỉ cần đổi biến môi trường (plan 1.4).

### Phải chịu
- VPS và Postgres là điểm hỏng duy nhất. Chấp nhận mất tối đa 24 giờ dữ liệu và khôi phục trong 4 giờ (9).
- Ranh giới module không có ranh giới mạng che chắn. Chỉ giữ được bằng công cụ kiểm tự động (ADR-0002).
- Một schema Prisma chung, migration của mọi module chạy chung. Chia schema thành nhiều file theo module để ít đụng nhau.
- Thêm Redis là thêm một thứ cần theo dõi (ô tình trạng: hàng đợi tồn quá 100 việc, 9.1).
- Sửa `packages/domain` thì phải deploy lại cả 3 tiến trình. Vì dùng chung image nên đây là một lần build.

### Khi nào xem lại

| Dấu hiệu đo được | Việc làm |
|---|---|
| LiveKit chạm trần 2 vCPU khi gọi, hoặc G4-07 cho thấy 2 lớp gọi cùng lúc không ổn định | Tách LiveKit sang VPS riêng (mục 10). Không cần ADR mới |
| Hàng đợi quét OCR thường chờ hơn 10 phút, hoặc CPU trên 90% kéo dài vì worker | Tách worker sang máy riêng |
| p95 các trang chính trên 1 giây trong 7 ngày, hoặc RAM trên 90% sau khi đã chỉnh giới hạn container | Nâng VPS trước. Vẫn không đủ thì viết ADR về tách tiến trình |
| Outbox tồn quá 1.000 sự kiện hoặc trễ quá 5 phút, lặp lại | Xem lại dispatcher và consumer chậm. Chưa phải tách service |
| Mở cơ sở thứ 2, hoặc quá 1.000 HV đang học | Viết ADR mới về mở rộng (nhiều instance web, tách DB cho chat và audit) |
| Một module cần deploy hoặc mở rộng độc lập (khả năng cao là `chat`) | Tách module đó thành service, giữ nguyên hợp đồng sự kiện ở ADR-0003 |
| Trung tâm cần hệ thống vẫn chạy khi VPS chết (khôi phục nhanh hơn 4 giờ) | Viết ADR mới về DB dự phòng hoặc máy thứ hai |
