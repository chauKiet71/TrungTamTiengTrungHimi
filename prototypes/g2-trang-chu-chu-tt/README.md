# Trang chủ Chủ trung tâm · 4 phiên bản theo bộ nhận diện Himi

Bản mẫu để chọn phong cách chính cho giao diện.

**Đã chọn (19/12/2026): bản 2 "Bảng điều hành"** làm phong cách chính cho toàn bộ app. Các bản 1, 3, 4 giữ lại để tham khảo. Cả 4 bản dùng chung dữ liệu mẫu (hôm nay cố định Thứ Bảy 19/12/2026, tên người là tên giả), khác nhau ở bố cục và cảm giác. Không có cơ sở dữ liệu hay đăng nhập.

**Các màn đã có code, làm lại theo bản 2:** mở `http://localhost:3200/man-hinh`. Có 21 màn: đăng nhập, mã 2FA, bắt đầu, điều khoản, trang chủ Giáo vụ / Giáo viên / Học viên, tài khoản, tạo tài khoản, học viên (danh sách, hồ sơ, sửa), giáo viên (danh sách, hồ sơ, sửa, hồ sơ của tôi), đồng ý phụ huynh, hệ thống, trang Tôi, bảo mật, 404. Thanh đen trên cùng có nút màn trước/sau (phím ← →). Code ở `src/screens/`, khung dùng chung ở `src/components/shell.tsx`.

**Các màn chưa có code (21 màn, cùng trang mục lục, ghi mã task trong kế hoạch):** lịch và điểm danh (thời khóa biểu, điểm danh, xác nhận buổi dạy, ngày nghỉ lễ, học bù), học phí (cài đặt học phí, học phí của HV, thanh toán VietQR, giao dịch và đối soát, chuyển lớp và bảo lưu), vận hành (tài liệu lớp, duyệt ảnh đại diện, thông báo, nhập Excel), giai đoạn sau (tin nhắn, tin bị gắn cờ, phòng học trực tuyến, nhập điểm, bảng lương, báo cáo, gửi thông báo). Menu bên đã thêm Lịch học, Học phí, Tin nhắn, Báo cáo cho các màn này.

## Chạy

```powershell
pnpm --dir prototypes/g2-trang-chu-chu-tt install
pnpm --dir prototypes/g2-trang-chu-chu-tt dev --port 3200
```

Mở http://localhost:3200. Trong trang từng bản, bấm phím `1`–`4` để đổi nhanh, nút ↻ trên thanh đen để đặt lại dữ liệu.

## 4 phiên bản

| Bản | Tên | Điểm chính |
|---|---|---|
| `/1` | Trắng sáng | Nền trắng như trang ứng dụng trong cẩm nang. Thanh bên trắng có logo ngang, lời chào kèm linh vật, 4 ô số liệu, thẻ duyệt mở chi tiết ngay trên thẻ |
| `/2` | Bảng điều hành | Thanh bên đen #222, nền xám nhạt, dày số liệu. Dải 4 chỉ số có đường xu hướng, bảng chờ duyệt (bấm tên để mở chi tiết), biểu đồ vùng, bảng lớp, công nợ quá hạn |
| `/3` | Hộp việc | Menu ngang, không thanh bên. Mọi việc (duyệt tiền, tài khoản bị khóa, đồng ý phụ huynh, tin gắn cờ, hệ thống) gom một danh sách có lọc. Chi tiết và nút xử lý ở khung phải; trên điện thoại trượt lên từ đáy |
| `/4` | Bento vui | Thanh icon hẹp có linh vật, lưới ô to nhỏ, ô lời chào trên dải khăn đỏ → cam, chờ duyệt xếp chồng như bộ thẻ, vòng chuyên cần. Đậm chất thương hiệu nhất |

Bản nào cũng: duyệt/từ chối 1 chạm có **Hoàn tác** 6 giây, thanh dưới đáy khi màn hình hẹp hơn 1024px, dùng được ở 360px.

## Theo cẩm nang Himi Chinese v2.0

- Màu: Đỏ Nhiệt Huyết `#FF4C3B`, Cam Năng Động `#FF8E2D`, Đen Mascot `#222222`, Trắng `#FFFFFF`. Token ở [src/app/globals.css](src/app/globals.css).
- Chữ: tiêu đề Nunito (bo tròn, thay cho Himi Rounded), nội dung Inter, chữ Hán Noto Sans SC.
- Linh vật cao tối thiểu 60px, không đổi màu khăn.
- **Điều chỉnh để dễ đọc:** chữ trắng trên `#FF4C3B` chỉ đạt độ tương phản 3,3:1 (WCAG AA cần 4,5:1). Nút có chữ dùng đỏ đậm `#D93A2B` (4,6:1); `#FF4C3B` giữ cho icon, số lớn, mảng trang trí. Chữ đặt trên dải đỏ cam dùng màu đen `#222`. Chữ màu cam dùng `#A8520A`.
- Ảnh gốc ở `D:\Himi-brand`. Ảnh linh vật và logo ngang gốc có nền trắng; bản trong `public/brand` đã tách nền trong suốt.

## Chưa làm (bản mẫu)

Chế độ tối, trạng thái đang tải/lỗi, các trang khác ngoài trang chủ. Các liên kết trong menu chưa dẫn đi đâu.
