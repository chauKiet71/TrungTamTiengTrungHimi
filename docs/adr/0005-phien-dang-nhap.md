# ADR-0005: Phiên đăng nhập phía máy chủ, không dùng Auth.js

- Trạng thái: Đề xuất
- Ngày: 17/12/2026
- Người soạn: Claude (G1-07)
- Người duyệt: Chủ TT
- Liên quan: requirement 3A, 9, 11; plan G1-07, G1-08, G1-09, G1-11, G3-07; ADR-0002, ADR-0003

## Bối cảnh
- Mục 11 ghi "Đăng nhập: Auth.js (Credentials), argon2, TOTP". Kế hoạch G1-07 chép theo.
- Mục 3A cần thêm những thứ Auth.js Credentials làm không tốt:
  - Hết phiên khác nhau theo vai trò: 30 phút, Chủ TT và Giáo vụ 15 phút.
  - Admin khóa tài khoản thì phiên phải mất ngay. ADR-0003 ghi rõ: "Phiên web bị hủy ngay trong transaction này", rồi phát `account.locked` để ngắt socket.
- ADR-0002 đã đặt bảng `AuthSession` trong module `accounts`, và bộ đếm sai mật khẩu ở Redis.
- Auth.js với Credentials chỉ cho phiên dạng JWT, không cho phiên lưu DB.
  - JWT nằm ở trình duyệt nên không thu hồi được trước khi hết hạn, trừ khi mỗi request tra DB. Tra DB mỗi request thì đã là phiên phía máy chủ, chỉ thêm một lớp bọc.
  - Gói `next-auth` v5 vẫn là bản beta (5.0.0-beta.32, ngày 17/12/2026). Bản ổn định v4 không hỗ trợ App Router mới tốt.
- `apps/realtime` (G3-07) cần xác thực socket bằng chính phiên của web. Đọc một bảng phiên đơn giản dễ hơn giải mã JWT của Auth.js ở tiến trình khác.

## Quyết định
- Tự viết lớp phiên nhỏ trong `packages/domain/src/accounts`, không dùng Auth.js.
- Token phiên là 32 byte ngẫu nhiên (`@ttt/crypto`). Cookie giữ token, DB chỉ giữ SHA-256 của token (`AuthSession.tokenHash`).
- Cookie: `httpOnly`, `SameSite=Lax`, `path=/`. Bản chạy thật dùng tên `__Host-ttt_session` và `Secure`.
- Mỗi phiên lưu `idleTimeoutSeconds`, tính lúc đăng nhập: có vai trò OWNER hoặc STAFF thì 900 giây, còn lại 1800 giây.
- Phiên sống tối đa 12 giờ (`expiresAt`), kể cả khi vẫn hoạt động. Yêu cầu không nêu số này; 12 giờ đủ một ngày làm việc.
- Mỗi lần tải trang tra phiên một lần. Quá thời gian chờ hoặc quá hạn thì đặt `revokedAt` và `endReason` ngay, rồi chuyển về `/dang-nhap?ly-do=...`.
- `lastSeenAt` chỉ ghi lại khi đã qua ít nhất 60 giây, để không ghi DB mỗi lần tải trang. Hết phiên có thể trễ tối đa 60 giây.
- Yêu cầu chạy nền gọi `resolveSession(..., { touch: false })` nên không giữ được phiên sống mãi. Trang công khai `/dang-nhap` cũng chỉ xem phiên, không gia hạn, vì trình duyệt có thể tải trước trang này.
- Đăng nhập mới trên một trình duyệt thì thu hồi phiên cũ của cookie đó, không để phiên mồ côi.
- `proxy.ts` chỉ kiểm có cookie hay không, để chuyển hướng nhanh. Kiểm thật nằm ở `requireSession()` trên từng trang. G1-12 làm khung trang theo vai trò thì đặt `requireSession()` ở layout chung, để trang mới không quên kiểm.
- Trình duyệt đếm thao tác thật (bấm, gõ, cuộn), gộp giữa các tab. Còn 60 giây thì hỏi "Bạn còn ở đây không?". Hết giờ thì tự đăng xuất. Người dùng đang thao tác mà không tải trang thì 2 phút báo máy chủ một lần.
- Khóa hoặc vô hiệu tài khoản: phiên đang mở kết thúc ở lần tra kế tiếp (đọc `User.status`). G1-11 còn gọi `revokeAllSessions` trong cùng transaction.
- Sai mật khẩu 5 lần liên tiếp thì khóa tên đăng nhập 15 phút, đếm ở Redis bằng script Lua (`auth:fail:<tên>`, `auth:lock:<tên>`). Đang khóa thì nhập đúng cũng bị từ chối.
  - Mỗi lần thử giữ chỗ trong bộ đếm trước khi chạy argon2. Gửi 50 yêu cầu cùng lúc thì chỉ 5 cái được kiểm mật khẩu.
  - Thêm giới hạn theo IP (`auth:ip:<ip>`): 30 lần thử chưa thành công trong 15 phút thì chặn IP đó, báo "quá nhiều lần sai từ mạng này". Đăng nhập đúng trả lại một chỗ, nên cả lớp dùng chung một mạng vẫn vào được. Yêu cầu không nêu số 30.
  - IP lấy từ `X-Forwarded-For` do Caddy đặt. Caddy ghi đè header này với yêu cầu từ ngoài, nên người dùng không tự đặt IP giả được. Giá trị không phải IP hợp lệ thì bỏ qua.
  - Redis không lưu xuống đĩa, nên khởi động lại Redis thì mọi khóa đang có mất. Chấp nhận được: khóa chỉ kéo dài 15 phút. Redis chạy `noeviction`, nên khóa không bị đẩy ra khi thiếu bộ nhớ.
- Không lộ tên đăng nhập nào có thật:
  - Tên sai và mật khẩu sai trả cùng một câu, tốn cùng thời gian (vẫn chạy argon2 với hash giả), và cùng bị đếm khóa.
  - Chỉ sau khi mật khẩu đúng mới nói tài khoản đang chờ phụ huynh, bị khóa hay đã nghỉ.
- Mật khẩu băm argon2id (19 MiB, 2 vòng, 1 luồng). Hash cũ khác tham số thì băm lại sau khi đăng nhập đúng.
- G1-09 (TOTP) thêm cột "đã xác minh 2FA lúc" vào `AuthSession`, không đổi cách trên.
  Đã làm (17/12/2026): `AuthSession.twoFactorVerifiedAt`; phiên của tài khoản đã bật 2FA mà cột này rỗng thì chỉ vào được `/bat-dau` để nhập mã. Bí mật TOTP nằm ở bảng `TotpSecret`, mã hóa AES-256-GCM bằng khóa `TWO_FACTOR_ENCRYPTION_KEY`.

## Phương án đã cân nhắc
### A. Auth.js (Credentials) như mục 11
- Ưu: đúng chữ trong yêu cầu, có sẵn luồng đăng nhập.
- Nhược:
  - Chỉ có phiên JWT, nên không thu hồi ngay được khi khóa tài khoản.
  - Thời gian chờ theo vai trò phải tự viết thêm.
  - Bản cho App Router vẫn là beta.
  - Realtime phải giải mã JWT của Auth.js.
- Vì sao loại: muốn đạt 3A thì phải viết thêm đúng phần phiên phía máy chủ, Auth.js chỉ còn là lớp bọc.

### B. Better Auth
- Ưu: có phiên lưu DB, có plugin 2FA.
- Nhược:
  - Tự quản lý bảng `user`, `session`, `account` theo schema riêng, đụng vào schema `accounts` đã có (ADR-0002).
  - Thêm một phụ thuộc lớn cho một tính năng nhỏ.
- Vì sao loại: phần cần dùng chỉ khoảng 300 dòng, tự viết dễ kiểm hơn.

### C. Tự viết (chọn)
- Ưu:
  - Khớp ADR-0002 và ADR-0003.
  - Test được bằng đồng hồ giả.
  - Không phụ thuộc bản beta.
- Nhược: tự chịu trách nhiệm bảo mật phần phiên. Bù lại bằng test tích hợp và review bảo mật.

## Hệ quả
### Tốt
- Khóa tài khoản là phiên mất ngay. Thời gian chờ theo vai trò nằm trong một hàm thuần có test.
- Bảng phiên đọc được từ `apps/realtime` mà không cần thư viện.
- Có thể làm trang "Thiết bị đang đăng nhập" sau này: phiên đã lưu IP và trình duyệt.

### Phải chịu
- Mục 11 ghi Auth.js. Duyệt ADR này nghĩa là sửa mục 11 thành "Phiên tự viết (ADR-0005), argon2, TOTP".
- Mỗi lần tải trang có 1 truy vấn DB tra phiên, và tối đa 1 lần ghi mỗi phút.
- Phiên đã kết thúc vẫn nằm trong bảng. G1-15 thêm job xóa phiên hết hạn quá 30 ngày.
- Ai biết tên đăng nhập của Chủ TT có thể cố ý gõ sai 5 lần để khóa 15 phút. Đây là luật 3A yêu cầu. G1-11 thêm nút mở khóa sớm cho admin và cảnh báo khi tài khoản admin bị khóa.
- HSTS và CSP đặt ở Caddy (G1-13), chưa có ở bản chạy thử.

### Khi nào xem lại
- Cần đăng nhập bằng Google/Zalo (OAuth): khi đó cân nhắc lại một thư viện.
- Truy vấn tra phiên chiếm hơn 10% thời gian phản hồi trang (đo ở G6): thêm cache Redis ngắn hạn.
