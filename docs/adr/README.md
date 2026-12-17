# Architecture Decision Records (ADR)

Mỗi ADR ghi một quyết định kiến trúc: chọn gì, vì sao, đã cân nhắc gì, phải chịu hệ quả gì.
ADR đã duyệt thì không sửa nội dung. Muốn đổi quyết định thì viết ADR mới và ghi ADR cũ là "Bị thay thế bởi ADR-xxxx". Riêng danh mục sự kiện ở ADR-0003 được sửa trực tiếp (xem mục "Khi nào phải viết ADR").

## Danh sách

| Số | Tiêu đề | Trạng thái | Ngày |
|---|---|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith, 3 tiến trình, chạy trên 1 VPS | Đã duyệt | 17/12/2026 |
| [0002](0002-ranh-gioi-module.md) | Ranh giới package và module nghiệp vụ | Đã duyệt | 17/12/2026 |
| [0003](0003-su-kien-outbox.md) | Sự kiện qua outbox và danh mục sự kiện | Đã duyệt | 17/12/2026 |
| [0004](0004-chu-thich-song-ngu.md) | Chú thích song ngữ và `pnpm check:comments` | Đã duyệt | 17/12/2026 |
| [0005](0005-phien-dang-nhap.md) | Phiên đăng nhập phía máy chủ, không dùng Auth.js | Đề xuất | 17/12/2026 |

Trạng thái: `Đề xuất` → `Đã duyệt` → `Bị thay thế bởi ADR-xxxx` hoặc `Hủy`.
Task G1-01 xong khi cả 4 ADR ở trạng thái `Đã duyệt`.

Chủ TT duyệt cả 4 ADR ngày 17/12/2026, kèm 2 mặc định trong ADR-0003:

- HV vào nhóm chat của lớp ngay khi được xếp vào lớp, kể cả lớp "Đang tuyển" (`enrollment.added` → `chat.syncClassMembers`).
- Hết hạn bảo lưu mà HV chưa quay lại thì HV bị rút khỏi lớp (`enrollment.removed`, `reason=reservationExpired`).

Đã chốt thêm ngày 17/12/2026:

- Audit log chia partition **theo ngày**, nên bị xóa đúng sau 12 tháng, trễ tối đa 1 ngày (G1-05).
- **GV xem được mức lương và bảng lương của chính mình** (theo ma trận mục 7, thay cho câu "chỉ Chủ TT" ở mục 3C). Giáo vụ không xem lương của ai (G1-06).

Còn chờ Chủ TT quyết, không chặn các ADR trên:

| Câu hỏi | Cần trước task |
|---|---|
| Dữ liệu thô từ SePay (có tên người chuyển) giữ 10 năm như chứng từ, hay xóa sau 12 tháng? | G2-16 |
| Có xuất hóa đơn cho tiền đóng thừa và tiền trừ từ số dư không? (hỏi kế toán) | G2B-07 |

## Khi nào phải viết ADR
- Thêm hoặc bỏ một thành phần hạ tầng (container, dịch vụ bên ngoài).
- Thêm package, thêm module nghiệp vụ, hoặc đổi chiều phụ thuộc giữa chúng.
- Cho phép ngoại lệ với một luật cứng ở ADR-0002 hoặc ADR-0003.
- Thêm, đổi tên hoặc đổi version một sự kiện: chỉ cần sửa danh mục ở ADR-0003 trong cùng PR, không cần ADR mới.

Người duyệt: `ecc:architect` (plan mục 3). Nếu ADR làm tăng chi phí hạ tầng hoặc đổi cách lưu dữ liệu cá nhân thì hỏi Chủ TT trước khi duyệt.

## Mẫu ADR

Tên file: `NNNN-ten-ngan-khong-dau.md`.

```markdown
# ADR-NNNN: <Tiêu đề ngắn>

- Trạng thái: Đề xuất
- Ngày: dd/mm/yyyy
- Người soạn: ecc:architect (hoặc người viết)
- Người duyệt: Chủ TT
- Liên quan: requirement <mục>, plan <mục>, ADR-xxxx

## Bối cảnh
Vấn đề cần quyết định. Ràng buộc từ requirement (ghi số mục). Số liệu đo được nếu có.

## Quyết định
Chọn gì, viết ở dạng luật làm theo được. Câu ngắn, mỗi ý một dòng.

## Phương án đã cân nhắc
### A. <Phương án>
- Ưu:
- Nhược:
- Vì sao loại:

## Hệ quả
### Tốt
### Phải chịu
### Khi nào xem lại
Dấu hiệu đo được để mở lại quyết định này.
```
