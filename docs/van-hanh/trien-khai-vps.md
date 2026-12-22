# Triển khai VPS và sao lưu (G1-13)

Tài liệu cho người vận hành. Mọi lệnh chạy trên VPS, trong thư mục mã nguồn.

## 1. Cần chuẩn bị (chủ trung tâm quyết định, mục 14.2)

| Việc | Gợi ý |
|---|---|
| VPS | 4 vCPU, 8 GB RAM, 80 GB SSD trở lên, Ubuntu 24.04, đặt ở Việt Nam hoặc Singapore |
| Tên miền | Một tên miền phụ, ví dụ `app.<tên-miền>.vn`, bản ghi A trỏ về IP VPS |
| Nơi đặt bản sao lưu | Kho S3 ở **nhà cung cấp khác** VPS: Backblaze B2, Cloudflare R2 hoặc Wasabi. Tạo một bucket riêng và một khóa chỉ dùng được bucket đó |

## 2. Cài lần đầu

1. Cài Docker Engine và plugin Compose. Mở cổng 22, 80 và 443 trên tường lửa, cùng 3 cổng gọi video (mục 8): 7891/tcp,
   7892/udp, 3479/udp. Đóng mọi cổng khác.
   Đặt journald giữ nhật ký tối đa 30 ngày (mục 8.1, 9.1). Mọi container ghi nhật ký qua journald:
   ```sh
   sudo mkdir -p /etc/systemd/journald.conf.d
   printf '[Journal]\nStorage=persistent\nMaxRetentionSec=30day\nSystemMaxUse=2G\n' \
     | sudo tee /etc/systemd/journald.conf.d/ttt.conf
   sudo systemctl restart systemd-journald
   ```
2. Lấy mã nguồn về `/opt/ttt`. Chép `.env.example` thành `.env`.
3. Thay **mọi** mật khẩu bằng chuỗi ngẫu nhiên chỉ có chữ và số, dài 32 ký tự: `openssl rand -hex 16`.
   - Các mật khẩu cần thay: Postgres, `APP_DB_PASSWORD`, `RETENTION_DB_PASSWORD`, Redis, S3.
   - `TWO_FACTOR_ENCRYPTION_KEY` sinh bằng lệnh ghi trong `.env.example`.
   - `CHAT_ENCRYPTION_KEY` (khóa mã hóa bản gốc tin chat) sinh bằng cùng lệnh, khác khóa 2FA. Nên ghi vào file secret chỉ root đọc được (`chmod 600`) rồi đặt `CHAT_ENCRYPTION_KEY_FILE` trỏ tới file đó và để trống `CHAT_ENCRYPTION_KEY`.
   - Ba chuỗi kết nối `*_DATABASE_URL` trong `.env` chỉ dùng trên máy dev. Trên VPS, compose tự ghép lại từ các mật khẩu ở trên.
4. Điền các biến sau:
   - `SITE_ADDRESS`: chỉ tên miền, không có `https://` hay cổng, ví dụ `app.example.vn`. Worker dùng tên này để
     kiểm tra hạn chứng chỉ HTTPS.
   - `CADDY_HTTP_PORT=80` và `CADDY_HTTPS_PORT=443`.
   - `PUBLIC_APP_URL`: địa chỉ `https://` của tên miền.
   - Gọi video (G4-01): `LIVEKIT_API_KEY` (chuỗi ngắn bất kỳ), `LIVEKIT_API_SECRET` (`openssl rand -hex 32`),
     `LIVEKIT_PUBLIC_URL=wss://<tên miền>`. Không cần đặt `LIVEKIT_URL`, compose tự trỏ vào LiveKit nội bộ.
   - Thông báo đẩy (G4-06, để trống thì tắt): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (sinh bằng lệnh ghi trong
     `.env.example`) và `VAPID_SUBJECT` (`mailto:` hoặc `https:`).
   - Các biến `BACKUP_*`.
   - `BACKUP_PASSWORD`: chuỗi ngẫu nhiên dài.
5. **Ghi ra giấy hoặc trình quản lý mật khẩu offline** ba thứ: `BACKUP_PASSWORD`, `TWO_FACTOR_ENCRYPTION_KEY` và `CHAT_ENCRYPTION_KEY`. Ba khóa này không nằm trong bản sao lưu. Mất khóa chat thì tin đã che vẫn xem được nhưng không mở lại được bản gốc. Mất `BACKUP_PASSWORD` là mất mọi bản sao lưu.
6. Khởi động:
   ```sh
   docker compose -f compose.yaml -f compose.prod.yaml up -d --build --wait
   ```
   - Bước `migrate` chạy trước: áp migration rồi đặt mật khẩu tài khoản DB.
   - Caddy tự lấy chứng chỉ HTTPS cho tên miền.
7. Tạo tài khoản Chủ TT đầu tiên, cùng cơ sở đầu tiên nếu chưa có:
   ```sh
   docker compose -f compose.yaml -f compose.prod.yaml run --rm migrate \
     pnpm account:create-owner <tên-đăng-nhập> "<Họ và tên>" "<Tên cơ sở>"
   ```
   - Mật khẩu tạm chỉ hiện **một lần** trên màn hình. Lần đầu đăng nhập, hệ thống bắt đổi mật khẩu và cài 2FA.
   - Lệnh này từ chối chạy khi đã có Chủ TT. Muốn tạo thêm Chủ TT thì dùng trang Tài khoản.
   - Dữ liệu mẫu (`db:seed`) không chạy được trên production.
8. Sao lưu thử ngay, không chờ đến đêm:
   ```sh
   docker compose -f compose.yaml -f compose.prod.yaml run --rm backup now
   ```

## 3. Cập nhật phiên bản mới

```sh
git pull
docker compose -f compose.yaml -f compose.prod.yaml up -d --build --wait
```

Bước `migrate` tự áp migration mới trước khi app khởi động lại.

## 4. Sao lưu

- **Lịch chạy:** hằng đêm lúc 02:30 giờ Việt Nam. Đổi giờ bằng `BACKUP_SCHEDULE`.
- **Nội dung:** toàn bộ DB (`pg_dump`), danh sách role (không kèm mật khẩu) và toàn bộ file trong kho S3.
- **Mã hóa và nơi lưu:** restic mã hóa AES-256 ngay trên VPS rồi mới gửi sang nhà cung cấp khác.
- **Thời gian giữ:** 30 bản hằng ngày. Bản cũ hơn bị xóa.
- **Kiểm tra:** sau mỗi lần chạy, restic kiểm tra tính toàn vẹn của kho.
- **Kết quả:** ghi vào volume `backup_state`, file `last-run.json`. Từ G1-15, ô "Tình trạng hệ thống" của Chủ TT đọc file này và chuyển đỏ khi đêm qua lỗi.
- **Xem các bản đã có:**
  ```sh
  docker compose -f compose.yaml -f compose.prod.yaml run --rm backup \
    sh -c 'AWS_ACCESS_KEY_ID=$BACKUP_S3_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$BACKUP_S3_SECRET_KEY RESTIC_REPOSITORY=$BACKUP_REPOSITORY RESTIC_PASSWORD=$BACKUP_PASSWORD restic snapshots'
  ```

## 5. Khôi phục (mục tiêu: trong 4 giờ, thử lại mỗi quý)

1. Trên máy mới, làm bước 2.1 đến 2.5 với **cùng** `BACKUP_*`, `TWO_FACTOR_ENCRYPTION_KEY` và `CHAT_ENCRYPTION_KEY` như máy cũ.
2. Chỉ bật hạ tầng, chưa bật app:
   ```sh
   docker compose -f compose.yaml -f compose.prod.yaml up -d --wait postgres redis storage storage-init
   ```
3. Khôi phục. `RESTORE_DATABASE_URL` phải trỏ tới **DB trống**; nếu DB đã có bảng, script dừng lại:
   ```sh
   docker compose -f compose.yaml -f compose.prod.yaml run --rm \
     -e RESTORE_DATABASE_URL="postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@postgres:5432/<POSTGRES_DB>" \
     backup restore.sh latest --confirm
   ```
4. Bật toàn bộ hệ thống bằng lệnh ở bước 2.6. Bước `migrate` đặt lại mật khẩu role và áp migration mới hơn nếu có.
5. Đăng nhập bằng một tài khoản Chủ TT và xem lại dữ liệu gần nhất. Ghi biên bản: ngày, bản sao lưu dùng, thời gian khôi phục.

## 6. Bảo mật đã bật ở Caddy

- HTTPS tự động, có HSTS 1 năm.
- CSP chỉ cho tải từ chính trang.
- Không cho nhúng trang vào trang khác (`frame-ancestors 'none'`).
- Mọi phản hồi có `noindex`, và `robots.txt` chặn toàn site.
- `X-Forwarded-For` luôn được ghi đè bằng IP kết nối thật, để giới hạn số lần sai mật khẩu đếm đúng người.
- Postgres, Redis và kho file không mở cổng ra ngoài.
- Ảnh và tệp mở qua `https://<tên miền>/<S3_BUCKET>/...`: Caddy chỉ chuyển request đọc có chữ ký vào kho, còn lại trả
  404. Link sống 5 phút, và CSP riêng cấm chạy script trong file người dùng tải lên.

## 7. Giám sát (G1-15)

Hệ thống không gửi cảnh báo qua email hay tin nhắn (đã chốt ở mục 14.1). Chủ TT xem ô **"Tình trạng hệ thống"** trên
trang chủ, hoặc trang **Hệ thống** (`/quan-tri/he-thong`).

- **Ai đo:** container `worker`, theo bảng `JOBS` trong `packages/domain/src/ops/jobs.ts`.
  - Mỗi phút: ổ đĩa, RAM, CPU, hàng đợi, kết quả sao lưu.
  - Mỗi giờ: hạn chứng chỉ HTTPS.
  - Từ 03:00 giờ VN mỗi đêm:
    - tạo trước bảng nhật ký thao tác cho 60 ngày tới;
    - xóa phiên đăng nhập đã kết thúc quá 30 ngày;
    - xóa lỗi cũ quá 30 ngày.
- **Nhịp chạy:** mỗi lần chạy ghi vào bảng `JobHeartbeat`. Worker dừng quá 10 phút thì ô chuyển đỏ.
- **Ngưỡng:** có bảng ngay trên trang Hệ thống, lấy từ `packages/domain/src/ops/health-rules.ts`.
- **Sổ lỗi:** lỗi của web, worker và realtime nằm trong bảng `ErrorEvent`, gom theo loại.
  - Trước khi ghi, hệ thống lọc tên, số điện thoại, email và giá trị người dùng nhập.
  - Lỗi tự xóa sau 30 ngày.
  - Không dùng Sentry hay GlitchTip, vì chúng tốn RAM vượt mức VPS 8GB cho phép.
- **Nhật ký container:** đọc bằng `docker compose -f compose.yaml -f compose.prod.yaml logs <tên>`. Nhật ký không chứa
  mật khẩu, mã OTP hay nội dung tin nhắn.
- **Giới hạn của cách này:** khi cả VPS sập thì không ai được báo, cho tới khi có người mở web. Khi web vẫn mở được mà
  ô trên trang chủ chuyển đỏ, chụp màn hình trang Hệ thống gửi người phụ trách kỹ thuật.
- **Giới hạn tài nguyên:** mỗi container có `cpus` và `mem_limit` trong `compose.yaml` và `compose.prod.yaml`.
  LiveKit (G4-01) giới hạn 2 vCPU, 1 GB RAM.

## 8. Gọi video (G4-01)

- LiveKit chạy trong container `livekit`, kèm TURN có sẵn. Không ghi hình, không lưu gì xuống đĩa.
- **Đường đi:**
  - Tín hiệu: trình duyệt nối `wss://<tên miền>/rtc`, Caddy chuyển sang LiveKit. Cổng 7880 không mở ra ngoài.
  - Âm thanh và hình: dồn vào 1 cổng UDP `7892` cho mọi người. Mạng chặn UDP thì dùng TCP `7891`.
  - Mạng chặn cả hai thì đi qua TURN `3479/udp`.
- **Còn thiếu:** TURN qua TLS cổng 443, cho mạng công ty chỉ cho ra web. Cách này cần một tên miền phụ riêng, ví dụ
  `turn.<tên miền>`, kèm chứng chỉ. Làm khi đo tải trên VPS thử (G4-07) nếu thấy có người không vào được.
- **Giới hạn:** tối đa 40 người một phòng, 2 lớp gọi cùng lúc (mục 10). Lớp thứ ba mở cuộc gọi thì bị từ chối kèm lời
  nhắn. Vượt mức này thì tách LiveKit sang máy riêng: đổi `LIVEKIT_URL`, `LIVEKIT_PUBLIC_URL` và bỏ service `livekit`.
- **Kiểm tra nhanh:** `curl -s http://127.0.0.1:7880` trong container trả `OK`. Nhật ký:
  `docker compose -f compose.yaml -f compose.prod.yaml logs livekit`.
