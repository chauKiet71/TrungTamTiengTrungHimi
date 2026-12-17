# G1-00 · Chọn hướng giao diện

Bản mẫu chạy được cho task G1-00 trong [kế hoạch triển khai](../../docs/implementation-plan.md). Có 2 hướng giao diện cho trang chủ của cả 4 vai trò, để Chủ trung tâm bấm qua lại rồi chọn. Dữ liệu là dữ liệu mẫu, không có cơ sở dữ liệu hay đăng nhập.

## Chạy

```powershell
cd prototypes/g1-00-giao-dien
pnpm install
pnpm dev --port 3100
```

Mở http://localhost:3100.

## Có gì để xem

| Trang | Điểm chính |
|---|---|
| `/` | Giới thiệu 2 hướng, chọn hướng, mở từng vai trò |
| `/chu-trung-tam` | Việc chờ duyệt: duyệt/từ chối ngay trên thẻ, có **Hoàn tác**. Doanh thu, công nợ, tình trạng hệ thống, tin bị gắn cờ |
| `/giao-vu` | Ô tìm nhanh `Ctrl+K` (gõ không dấu vẫn ra), buổi chờ xác nhận, giao dịch chưa khớp với gợi ý và nút **Gán**, lịch hẹn, công nợ quá hạn |
| `/giao-vien` | Bấm **Điểm danh**: cả lớp mặc định có mặt, chạm tên người vắng, khi lưu hiện số giây đã mất |
| `/hoc-vien` | Bấm **Đóng học phí**: mã QR minh họa, chép số tài khoản/nội dung, nút "(Bản mẫu) Giả lập tiền về" để thấy trạng thái tự chuyển "Đã thanh toán" |
| `/so-sanh` | Hai hướng cạnh nhau, cỡ điện thoại hoặc máy tính, nút **Chọn hướng này** |

Thanh đen trên cùng (chỉ có ở bản mẫu): đổi hướng A/B (phím tắt `D`), đổi vai trò, xem trạng thái **Đang tải** và **Trống**, bật nền tối.

## Hai hướng

- **A · Mực & Son:** nền giấy ấm, tiêu đề có chân (Noto Serif), nút màu mực, điểm nhấn đỏ son, khoảng thở rộng, bo góc 18px.
- **B · Ngọc bích:** nền trắng xám, thanh bên tối, màu chính xanh ngọc, chữ không chân, dày thông tin hơn, bo góc 10px.

Cả hai dùng Be Vietnam Pro cho tiếng Việt, Noto Sans SC cho chữ Hán, có nền tối, nút cao tối thiểu 44px.

## Đã chọn: hướng A "Mực & Son" (17/12/2026)

Toàn bộ token của hướng được chọn nằm trong [src/app/globals.css](src/app/globals.css). Ở G1-12, khối token đó và các component trong [src/components/ui.tsx](src/components/ui.tsx) chuyển sang `packages/ui`. Hướng không được chọn thì xóa.

## Cấu trúc

```
src/app/globals.css            design token của 2 hướng (sáng + tối)
src/app/layout.tsx             font, script đặt hướng trước khi vẽ
src/app/[role]/page.tsx        1 route cho 4 vai trò
src/app/so-sanh/page.tsx       so sánh song song
src/components/ui.tsx          Card, Button, Badge, Stat, Section (tải/trống/có dữ liệu), Sheet...
src/components/app-shell.tsx   thanh bên, thanh dưới đáy, thanh bản mẫu
src/roles/*.tsx                trang chủ từng vai trò
src/lib/mock.ts                dữ liệu mẫu (hôm nay = 17/12/2026)
```

Mọi file và hàm export có chú thích `[VI]` + `[EN]` và `@req` trỏ về mục yêu cầu.
