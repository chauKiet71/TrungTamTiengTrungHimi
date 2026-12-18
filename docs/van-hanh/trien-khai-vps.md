# Triển khai VPS và sao lưu (G1-13)

Tài liệu cho người vận hành. Mọi lệnh chạy trên VPS, trong thư mục mã nguồn.

## 1. Cần chuẩn bị (chủ trung tâm quyết định, mục 14.2)

| Việc | Gợi ý |
|---|---|
| VPS | 4 vCPU, 8 GB RAM, 80 GB SSD trở lên, Ubuntu 24.04, đặt ở Việt Nam hoặc Singapore |
| Tên miền | Một tên miền phụ, ví dụ `app.<tên-miền>.vn`, bản ghi A trỏ về IP VPS |
| Nơi đặt bản sao lưu | Kho S3 ở **nhà cung cấp khác** VPS: Backblaze B2, Cloudflare R2 hoặc Wasabi. Tạo một bucket riêng và một khóa chỉ dùng được bucket đó |

## 2. Cài lần đầu

1. Cài Docker Engine và plugin Compose. Mở cổng 22, 80 và 443 trên tường lửa, đóng mọi cổng khác.
2. Lấy mã nguồn về `/opt/ttt`. Chép `.env.example` thành `.env`.
3. Thay **mọi** mật khẩu bằng chuỗi ngẫu nhiên chỉ có chữ và số, dài 32 ký tự: `openssl rand -hex 16`.
   - Các mật khẩu cần thay: Postgres, `APP_DB_PASSWORD`, `RETENTION_DB_PASSWORD`, Redis, S3.
   - `TWO_FACTOR_ENCRYPTION_KEY` sinh bằng lệnh ghi trong `.env.example`.
   - Ba chuỗi kết nối `*_DATABASE_URL` trong `.env` chỉ dùng trên máy dev. Trên VPS, compose tự ghép lại từ các mật khẩu ở trên.
4. Điền các biến sau:
   - `SITE_ADDRESS`: tên miền, ví dụ `app.example.vn`.
   - `CADDY_HTTP_PORT=80` và `CADDY_HTTPS_PORT=443`.
   - `PUBLIC_APP_URL`: địa chỉ `https://` của tên miền.
   - Các biến `BACKUP_*`.
   - `BACKUP_PASSWORD`: chuỗi ngẫu nhiên dài.
5. **Ghi ra giấy hoặc trình quản lý mật khẩu offline** hai thứ: `BACKUP_PASSWORD` và `TWO_FACTOR_ENCRYPTION_KEY`. Hai khóa này không nằm trong bản sao lưu. Mất `BACKUP_PASSWORD` là mất mọi bản sao lưu.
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

1. Trên máy mới, làm bước 2.1 đến 2.5 với **cùng** `BACKUP_*` và `TWO_FACTOR_ENCRYPTION_KEY` như máy cũ.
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
