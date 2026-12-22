# Tài liệu yêu cầu: Hệ thống quản lý nội bộ trung tâm tiếng Trung

> Phiên bản 1.6, ngày 17/12/2026. Bản 1.6 ghi các quyết định đã chốt (mục 14.1): không có tài khoản phụ huynh, lưu dữ liệu 12 tháng, cần hóa đơn điện tử, dùng quy định học vụ mặc định, không có người nhận cảnh báo kỹ thuật, đã có tài khoản ngân hàng riêng. Bản 1.5 thêm tuyển sinh (Q), học bù/chuyển lớp/bảo lưu/hoàn phí (R), lịch nghỉ lễ (S), nhập dữ liệu (T), hóa đơn điện tử chờ xác nhận (U), bảo vệ HV dưới 16 tuổi (4N), giám sát hệ thống (9.1). Bản này sửa theo kết quả review độc lập (25 vấn đề), luồng tạo lớp mới (chỉ admin tạo lớp), bỏ tính năng tin nhắn thoại, thêm phân quyền học phí, nhắc học phí tự động, và thanh toán online qua VietQR + SePay (bản 1.4). Các câu hỏi còn mở nằm ở mục 14. Kế hoạch triển khai: [implementation-plan.md](implementation-plan.md).

## 1. Mục tiêu
- Quản lý học viên, giáo viên, lớp học, lịch học, điểm danh, điểm số và học phí ở cùng một chỗ.
- Cho giáo viên và học viên **giao tiếp trong hệ thống** (giống Zalo): kết bạn trong phạm vi lớp, chat, nhóm lớp, gọi video học online (giống Google Meet).
- **Chỉ dùng nội bộ:**
  - Không có trang công khai, không ai tự đăng ký được.
  - Mỗi người chỉ thấy phần dữ liệu cần cho vai trò của mình.
  - Hạn chế tối đa việc giáo viên và học viên trao đổi số điện thoại hoặc kênh liên lạc riêng.

**Quy mô:** dưới 200 học viên, 1 cơ sở, có học online.

**Nguyên tắc:** bộ lọc kỹ thuật (mục 6) chỉ là một lớp bảo vệ. Lớp chính là **cam kết trong hợp đồng giáo viên**: không lôi kéo học viên, không trao đổi liên lạc riêng. Có cam kết này thì không cần làm bộ lọc hoàn hảo.

## 2. Vai trò

| Vai trò | Ai | Phạm vi dữ liệu |
|---|---|---|
| **Chủ trung tâm** | Chủ sở hữu (1–2 người) | Toàn bộ dữ liệu, kể cả nội dung tin nhắn, lương, audit log |
| **Giáo vụ** | Nhân viên vận hành | Tài khoản, lớp, lịch, học phí, điểm danh. **Không** đọc tin nhắn, **không** xem lương |
| **Giáo viên (GV)** | Người dạy | Các lớp được phân công và hồ sơ tối thiểu của HV trong các lớp đó |
| **Học viên (HV)** | Người học | Dữ liệu của chính mình và hồ sơ công khai tối thiểu của người chung lớp |

"Admin" trong tài liệu này nghĩa là Chủ trung tâm hoặc Giáo vụ.

**Hồ sơ công khai tối thiểu** (mọi người chung lớp đều thấy): tên hiển thị, ảnh đại diện, vai trò, các lớp đang chung.

## 3. Module quản lý

### A. Tài khoản và đăng nhập
- Admin tạo tài khoản, không có trang đăng ký công khai.
- **Lần đăng nhập đầu:**
  - Bắt buộc đổi mật khẩu.
  - Đồng ý điều khoản sử dụng, trong đó nêu rõ Chủ trung tâm có thể đọc tin nhắn và cách hệ thống che thông tin liên lạc.
- **HV dưới 18 tuổi:** tài khoản chỉ được kích hoạt sau khi có sự đồng ý của phụ huynh.
  - Cách 1: phụ huynh ký phiếu đồng ý giấy, Giáo vụ tải bản scan lên.
  - Cách 2: mã OTP gửi tới số điện thoại phụ huynh.
  - HV từ 7 tuổi trở lên cũng phải tự bấm đồng ý.
- **Khóa tài khoản và phiên đăng nhập:**
  - Sai mật khẩu 5 lần thì khóa 15 phút.
  - Không hoạt động 30 phút thì tự đăng xuất (Chủ trung tâm và Giáo vụ: 15 phút).
- Admin khóa hoặc mở tài khoản, và reset mật khẩu.
- **Chủ trung tâm và Giáo vụ bắt buộc dùng 2FA (TOTP) ngay từ giai đoạn 1.**

### B. Học viên
- Hồ sơ gồm họ tên, ngày sinh, số điện thoại, email, phụ huynh và số điện thoại phụ huynh, trình độ (HSK1–6 hoặc giao tiếp), ghi chú.
- **Chỉ Chủ trung tâm và Giáo vụ** xem được số điện thoại, email, địa chỉ, thông tin phụ huynh.
- GV chỉ xem được: họ tên, tên hiển thị, ảnh, trình độ, chuyên cần, điểm và nhận xét trong lớp mình dạy.
- Trạng thái: đang học, bảo lưu, đã nghỉ, đã hoàn thành. Có lịch sử các lớp đã học.

### C. Giáo viên
- Hồ sơ, bằng cấp và chứng chỉ (HSK, HSKK…), chuyên môn.
- Lưu bản hợp đồng có điều khoản không lôi kéo HV và không trao đổi liên lạc riêng.
- Mức lương theo giờ hoặc theo buổi. **Chỉ Chủ trung tâm** xem được.

### D. Khóa học và lớp học
- **Khóa học** là chương trình mẫu, ví dụ HSK3 gồm 30 buổi.
- **Chỉ admin tạo lớp.** GV không tạo lớp và không tự thêm HV vào lớp.
- **Luồng tạo lớp:**
  1. Admin tạo lớp: khóa học, phòng hoặc online, lịch học, sĩ số tối đa, ngày bắt đầu và kết thúc, học phí.
  2. Admin gán GV và thêm HV.
  3. Hệ thống tự tạo **nhóm chat lớp** và tạo khoản học phí cho từng HV.
- Admin có thể chuyển HV sang lớp khác hoặc đổi GV. Thành viên nhóm chat lớp được đồng bộ tự động.

### E. Lịch học
- Thời khóa biểu theo tuần hoặc tháng, mỗi vai trò chỉ thấy lịch của mình.
- Báo nghỉ và dạy bù do admin xếp. Cảnh báo khi GV hoặc phòng bị trùng lịch.

### F. Điểm danh
- GV điểm danh từng buổi: có mặt, vắng có phép, vắng không phép, đi muộn.
- Mỗi buổi dạy phải được **Giáo vụ xác nhận** trước khi tính lương. Với buổi online, hệ thống tự gợi ý số liệu từ log tham gia cuộc gọi để đối chiếu.
- HV xem được tỷ lệ chuyên cần của mình.

### G. Điểm số và nhận xét
- Điểm giữa kỳ, cuối kỳ, thi thử HSK, và nhận xét của GV.

### H. Tài liệu học tập
- GV tải tài liệu lên cho lớp. Chỉ thành viên lớp tải về được.
- Tên và mô tả tài liệu cũng đi qua bộ lọc liên lạc.

### I. Học phí
Nguyên tắc: **Chủ trung tâm đặt chính sách, Giáo vụ thao tác hằng ngày** trong khuôn khổ đó.

**I.1 Cài đặt học phí (chỉ Chủ trung tâm)**
- **Bảng giá:** học phí theo khóa học (theo khóa, theo tháng hoặc theo buổi). Có thể đặt giá riêng cho từng lớp.
- **Quy tắc giảm giá:** đóng một lần, anh chị em ruột, học viên cũ, mã khuyến mãi. Đặt **mức giảm tối đa** Giáo vụ được tự áp.
- **Chia đợt:** số đợt, hạn của từng đợt.
- **Nhắc học phí:** số ngày nhắc trước hạn (ví dụ 3 ngày) và giờ gửi (mặc định 8:00). Xem mục I.4.
- **Phương thức thanh toán:** bật hoặc tắt tiền mặt, và chuyển khoản online qua VietQR + SePay (mục I.5).
- **Tài khoản ngân hàng nhận tiền:** chỉ Chủ trung tâm sửa được, phải xác nhận lại bằng 2FA, ghi audit log và gửi thông báo cho mọi tài khoản Chủ trung tâm.
- **Duyệt các việc vượt quyền Giáo vụ:** giảm giá vượt mức cho phép, hoàn tiền, xóa khoản thu.
- Mọi thay đổi cài đặt học phí đều ghi audit log. Thay đổi bảng giá chỉ áp dụng cho khoản thu tạo sau thời điểm sửa.

**I.2 Thao tác hằng ngày (Giáo vụ)**
- Khoản thu được tạo tự động khi xếp HV vào lớp, giá và các đợt lấy từ bảng giá.
- Áp giảm giá trong mức cho phép. Vượt mức thì gửi Chủ trung tâm duyệt.
- Ghi nhận tiền mặt, xác nhận chuyển khoản, in biên nhận.
- Theo dõi công nợ, gia hạn khoản thu.
- Đề xuất hoàn tiền (ví dụ HV nghỉ giữa khóa) để Chủ trung tâm duyệt.
- Xem lịch sử nhắc học phí: ai đã được nhắc, lúc nào.

**I.3 Học viên**
- Xem các khoản phải đóng, hạn từng đợt, số đã đóng, số còn nợ.
- Xem lịch sử các lần đóng và tải biên nhận.
- Nhận thông báo nhắc học phí trong tài khoản của mình.
- Bấm **"Đóng học phí"** để chuyển khoản bằng mã VietQR. Trạng thái tự cập nhật khi tiền về (mục I.5).

**I.4 Nhắc học phí tự động**
- **Cách gửi:** thông báo trong **tài khoản của HV** (chuông thông báo và một dòng nhắc trên trang chủ của HV, hiện đến khi đóng đủ). Nếu HV đã bật thông báo đẩy thì điện thoại cũng nhận được. Không gửi email hoặc SMS.
- **Thời điểm:** ngày nhắc = hạn đóng − số ngày Chủ trung tâm cài đặt, gửi vào giờ đã cài (giờ Việt Nam).
  - Ví dụ: hạn **20/12/2026**, cài nhắc trước **3 ngày**, thì **8:00 ngày 17/12/2026** HV nhận một thông báo.
- **Nội dung:** tên lớp, đợt, số tiền còn phải đóng, hạn đóng. Ví dụ: "Học phí lớp HSK3 – đợt 2: còn 2.250.000đ, hạn 20/12/2026."
- **Quy tắc:**
  - Mỗi đợt của mỗi khoản thu chỉ nhắc **đúng 1 lần**. Server khởi động lại hay chạy lại tác vụ cũng không gửi lặp.
  - Đã đóng đủ trước ngày nhắc thì không gửi.
  - Mới đóng một phần thì nhắc số tiền còn thiếu.
  - Khoản thu tạo sau ngày nhắc nhưng trước hạn (ví dụ xếp lớp 18/12, hạn 20/12) thì gửi nhắc ngay khi tạo.
  - Giáo vụ gia hạn thì ngày nhắc tự tính lại theo hạn mới. Nếu đợt đó đã được nhắc trước khi gia hạn, hệ thống gửi thêm một lần nhắc theo hạn mới.
  - Chủ trung tâm đổi số ngày nhắc thì chỉ áp dụng cho các lần nhắc chưa gửi.
  - HV đang bảo lưu hoặc tài khoản bị vô hiệu thì không nhắc.
- **Quá hạn mà chưa đóng:** không nhắc thêm. Khoản thu được đánh dấu **"Quá hạn"** và hiện trong danh sách công nợ của Giáo vụ.
- Mỗi lần nhắc được lưu lại (HV, khoản thu, đợt, thời điểm gửi).

**I.5 Thanh toán online qua VietQR + SePay (tự cập nhật trạng thái)**

*Luồng:*
1. HV bấm "Đóng học phí" ở một đợt còn nợ.
2. Hệ thống hiện **mã VietQR** gồm tài khoản nhận tiền của trung tâm, số tiền còn nợ của đợt, và **nội dung chuyển khoản riêng cho đợt đó**, ví dụ `HP7K3Q9X`. Kèm số tài khoản và nội dung dạng chữ để HV chép nếu không quét được.
3. HV quét bằng app ngân hàng và chuyển tiền.
4. Tiền vào tài khoản, SePay gửi **webhook** về server của hệ thống.
5. Hệ thống đối chiếu giao dịch và ghi nhận khoản đóng.
   - Trang của HV tự chuyển sang "Đã thanh toán" mà không cần tải lại.
   - HV nhận thông báo trong tài khoản kèm biên nhận điện tử.
   - Nhắc học phí của đợt đó tự hủy.

*Mã nội dung chuyển khoản:*
- Mỗi đợt của mỗi khoản thu có một mã riêng, ngẫu nhiên, 6–10 ký tự chữ và số, có tiền tố cố định (ví dụ `HP`).
- **Không chứa tên HV hay tên lớp**, vì nội dung chuyển khoản hiện trên sao kê ngân hàng.
- Đối chiếu không phân biệt hoa thường, bỏ qua dấu cách và ký tự lạ, vì một số ngân hàng tự thêm tiền tố hoặc cắt bớt nội dung.

*Xử lý các trường hợp:*

| Trường hợp | Hệ thống làm gì |
|---|---|
| Đúng mã, đúng số tiền | Ghi nhận đủ, đánh dấu "Đã thanh toán" |
| Đúng mã, chuyển thiếu | Ghi nhận một phần, đợt vẫn còn nợ phần thiếu. HV thấy số còn lại và mã QR mới cho phần đó |
| Đúng mã, chuyển thừa | Ghi nhận đủ, phần thừa đưa vào danh sách "Cần xử lý" để Giáo vụ quyết định: trừ vào đợt sau hoặc hoàn tiền (hoàn tiền cần Chủ trung tâm duyệt) |
| Sai hoặc thiếu mã | Không tự ghi nhận. Giao dịch vào danh sách **"Giao dịch chưa khớp"**, Giáo vụ tự gán vào khoản thu đúng |
| Webhook gửi trùng một giao dịch | Bỏ qua. Mỗi mã giao dịch SePay chỉ được ghi nhận một lần |
| Webhook bị lỡ (server tạm dừng, lỗi mạng) | Tác vụ đối soát định kỳ (mỗi 15 phút) gọi API SePay lấy giao dịch gần đây để bù các giao dịch còn thiếu |
| Chuyển tiền cho đợt đã đóng đủ hoặc khoản thu đã hủy | Vào danh sách "Cần xử lý" |
| Tiền ra khỏi tài khoản (giao dịch chi) | Bỏ qua, chỉ xử lý giao dịch tiền vào |

*Bảo mật:*
- Đường dẫn webhook là **ngoại lệ duy nhất** của nguyên tắc "mọi trang phải đăng nhập". Nó chỉ nhận request từ SePay:
  - Kiểm tra API key trong header (cấu hình trên SePay và lưu trong biến môi trường).
  - Nếu SePay công bố dải IP thì giới hạn theo IP.
  - Có giới hạn số request.
  - Chỉ nhận POST. Không trả dữ liệu nào ngoài trạng thái xử lý.
- API key của SePay và webhook lưu trong biến môi trường, không lưu trong code hay cơ sở dữ liệu.
- **Không bao giờ ghi nhận "Đã thanh toán" từ phía trình duyệt của HV** (ví dụ HV tự bấm "Tôi đã chuyển"). Chỉ webhook đã xác thực, tác vụ đối soát, hoặc Giáo vụ mới ghi nhận được.
- Lưu lại toàn bộ dữ liệu thô của mỗi webhook (mã giao dịch, số tiền, nội dung, thời gian) để đối soát và kiểm tra sau.
- **Nên dùng một tài khoản ngân hàng riêng chỉ để thu học phí.** SePay đọc được mọi giao dịch của tài khoản kết nối, nên không dùng tài khoản cá nhân hay tài khoản chi tiêu chung.
- Theo luật bảo vệ dữ liệu, SePay là bên xử lý dữ liệu thanh toán. Cần ghi điều này trong điều khoản sử dụng và hồ sơ đánh giá tác động (mục 8.3).
- Tên trường, định dạng webhook, cách xác thực và dải IP của SePay phải được **kiểm tra lại theo tài liệu chính thức của SePay khi triển khai**. Requirement này chưa kiểm chứng các chi tiết đó.

*Theo dõi (Giáo vụ và Chủ trung tâm):*
- Trang "Giao dịch chưa khớp" và "Cần xử lý".
- Bảng giao dịch theo ngày, đối chiếu với sao kê.
- Cảnh báo cho Chủ trung tâm khi không nhận được webhook nào trong 3 ngày mà vẫn có khoản thu đang mở (có thể kết nối SePay bị lỗi).

### J. Lương giáo viên
- Tính theo số buổi dạy đã được Giáo vụ xác nhận, nhân với đơn giá. Chỉ Chủ trung tâm xem và chốt.

### K. Thông báo
- Admin gửi thông báo cho toàn trung tâm, cho một lớp hoặc cho một cá nhân.

### L. Báo cáo
- Dashboard: số HV, doanh thu, công nợ, tỷ lệ chuyên cần, sĩ số các lớp.
- Doanh thu và lương chỉ Chủ trung tâm xem.

### M. Nhật ký hệ thống (audit log)
- Ghi lại ai xem, sửa hoặc xuất dữ liệu gì, lúc nào. Bao gồm:
  - Mỗi lần đọc tin nhắn của người khác.
  - Mỗi lần thu hồi tin của người khác.
  - Mỗi lần xuất Excel.
  - Mỗi lần xem thông tin liên lạc của HV.
- **Chỉ được ghi thêm:** không ai sửa hoặc xóa được, kể cả Chủ trung tâm.

### Q. Tuyển sinh (học viên tiềm năng)
Người làm: Giáo vụ (kiêm tư vấn). Chủ trung tâm xem báo cáo.
- **Hồ sơ người đang tư vấn (lead):** họ tên, SĐT, email, năm sinh, nguồn (Facebook, người quen giới thiệu, đến trực tiếp, website…), nhu cầu (HSK, giao tiếp, du học, công việc), khung giờ mong muốn, ghi chú, người phụ trách.
- **Trạng thái:** Mới → Đã liên hệ → Hẹn test/học thử → Đã test/học thử → **Đăng ký** hoặc **Không đăng ký** (ghi lý do).
- **Lịch hẹn và nhắc việc:** giáo vụ đặt lịch gọi lại hoặc lịch học thử. Hệ thống nhắc giáo vụ trong tài khoản đúng giờ hẹn.
- **Test xếp lớp:** ghi điểm từng kỹ năng và trình độ đề xuất (HSK1–6, giao tiếp). Hệ thống gợi ý các lớp đang mở có trình độ phù hợp và còn chỗ.
- **Học thử:** gắn lead vào một buổi học có sẵn trong lịch. GV của buổi đó thấy tên người học thử (không thấy SĐT) và ghi nhận xét. Lead không có tài khoản, không vào chat.
- **Chuyển thành học viên:** một thao tác tạo hồ sơ HV từ lead (không gõ lại), tạo tài khoản, xếp lớp, sinh khoản học phí. Lead được đánh dấu "Đã đăng ký" và liên kết với HV.
- **Danh sách chờ:** lớp đã đủ sĩ số thì lead hoặc HV vào danh sách chờ. Có chỗ trống thì giáo vụ được báo.
- **Sĩ số tối thiểu để mở lớp:** lớp có cài đặt sĩ số tối thiểu. Chưa đủ thì lớp ở trạng thái "Đang tuyển", chưa sinh học phí.
- **Báo cáo tuyển sinh** (Chủ trung tâm): số lead theo nguồn, tỷ lệ chuyển thành HV theo nguồn và theo người phụ trách, lý do không đăng ký phổ biến.
- **Dữ liệu cá nhân:** lead phải đồng ý cho lưu thông tin (ghi nhận lúc nào, bằng cách nào). Lead không đăng ký thì xóa sau 12 tháng (mục 8.1).

### R. Học bù, chuyển lớp, bảo lưu, hoàn phí
Chủ trung tâm cài đặt quy định. Giáo vụ thao tác.
- **Học bù cho HV vắng:**
  - HV vắng có phép được quyền học bù, tối đa N buổi mỗi khóa (Chủ trung tâm đặt N).
  - Giáo vụ xếp HV vào buổi có cùng bài học ở lớp khác cùng khóa, nếu lớp đó còn chỗ. HV thấy buổi bù trong lịch của mình. GV của lớp kia thấy HV học bù trong danh sách điểm danh.
  - Vắng không phép thì không có quyền học bù (Chủ trung tâm có thể đổi).
- **Số dư học phí của HV:** mỗi HV có một sổ ghi số buổi và số tiền còn lại. Mọi thay đổi (chuyển lớp, bảo lưu, hoàn phí, tiền thừa từ SePay) đều đi qua sổ này và ghi lại lý do.
- **Chuyển lớp giữa khóa:**
  - Số buổi chưa học ở lớp cũ được quy ra tiền theo đơn giá buổi của lớp cũ.
  - Lớp mới đắt hơn thì sinh khoản thu bổ sung. Rẻ hơn thì phần dư vào số dư học phí.
  - HV rời nhóm chat lớp cũ và vào nhóm lớp mới (mục 5).
- **Bảo lưu:**
  - Thời hạn tối đa do Chủ trung tâm đặt (ví dụ 6 tháng).
  - Số buổi chưa học được giữ trong số dư. Nhắc học phí tạm dừng.
  - Khi quay lại, giáo vụ xếp vào lớp phù hợp và trừ vào số dư.
  - Hết hạn bảo lưu mà không quay lại: xử lý theo quy định Chủ trung tâm đặt (giữ, hoàn một phần, hoặc hủy). Hệ thống nhắc giáo vụ trước khi hết hạn 14 ngày.
- **Hoàn phí khi nghỉ giữa khóa:**
  - Số tiền gợi ý = số đã đóng − (số buổi đã học × đơn giá buổi) − phí hủy (Chủ trung tâm đặt %).
  - Giáo vụ đề xuất, Chủ trung tâm duyệt. Hoàn tiền xong thì ghi nhận vào sổ và in biên nhận hoàn tiền.

### S. Lịch nghỉ lễ
- Chủ trung tâm hoặc Giáo vụ nhập các ngày nghỉ của năm.
  - Có sẵn danh sách ngày lễ cố định: 1/1, 30/4, 1/5, 2/9.
  - Tết Nguyên đán và Giỗ Tổ Hùng Vương theo âm lịch thì hệ thống tính sẵn ngày dương lịch, giáo vụ xác nhận mỗi năm.
  - Thêm được ngày nghỉ riêng của trung tâm.
- **Buổi học rơi vào ngày nghỉ:**
  - Hệ thống liệt kê các buổi bị ảnh hưởng và đề xuất dời, mặc định nối thêm buổi vào cuối khóa theo đúng thứ và giờ học của lớp.
  - Giáo vụ xác nhận hoặc sửa. Hệ thống kiểm tra trùng lịch GV và phòng.
  - HV và GV của lớp nhận thông báo trong tài khoản.
- **Hạn học phí rơi vào ngày nghỉ:** tự lùi sang ngày làm việc kế tiếp. Chủ trung tâm bật hoặc tắt quy tắc này. Ngày nhắc tính lại theo hạn mới.
- Không mở được cuộc gọi video lớp trong ngày nghỉ, trừ buổi đã được dời sang ngày đó.

### T. Nhập dữ liệu ban đầu
Dùng khi bắt đầu dùng hệ thống, để chuyển dữ liệu đang có trên Excel sang.
- **Có file mẫu Excel** cho: học viên, giáo viên, khóa học, lớp, xếp lớp, công nợ học phí đầu kỳ, lead đang tư vấn.
- **Kiểm tra trước khi nhập:** hệ thống đọc file và báo lỗi từng dòng (thiếu cột bắt buộc, ngày sai định dạng, lớp không tồn tại, trùng SĐT hoặc email). Chưa nhập gì cho đến khi người dùng bấm xác nhận.
- **Không tạo trùng:** người đã có (theo SĐT hoặc email) thì cập nhật hoặc bỏ qua, người nhập chọn.
- Tài khoản tạo từ file ở trạng thái **chưa kích hoạt**. Gửi mật khẩu lần đầu theo luồng mục 3A.
- Mỗi lần nhập là một lô có mã riêng, ghi audit log, và **hủy được cả lô** trong 7 ngày nếu chưa có dữ liệu phát sinh từ lô đó.
- Chỉ Chủ trung tâm và Giáo vụ dùng được chức năng này.

### U. Hóa đơn điện tử (đã chốt: **cần có**)
- Kết nối nhà cung cấp hóa đơn điện tử (ví dụ MISA meInvoice, Viettel S-Invoice, VNPT) qua một adapter. Chủ trung tâm chọn nhà cung cấp và nhập thông tin kết nối trong cài đặt (xác nhận 2FA, ghi audit log).
- Khi một khoản đóng được ghi nhận (tiền mặt hoặc SePay), hệ thống tạo hóa đơn nháp. Chủ trung tâm chọn tự phát hành ngay hay để Giáo vụ kiểm tra rồi bấm phát hành.
- Thông tin người mua: HV, phụ huynh, hoặc công ty (HV nhập tên công ty, mã số thuế, địa chỉ khi cần).
- HV xem và tải hóa đơn trong tài khoản. Hoàn phí thì lập hóa đơn điều chỉnh hoặc thay thế theo quy định.
- Phát hành lỗi (mất kết nối, nhà cung cấp từ chối) thì hóa đơn ở trạng thái "Lỗi phát hành", Giáo vụ thấy và phát hành lại. Không phát hành trùng cho cùng một khoản đóng.
- Biên nhận điện tử vẫn giữ, dùng để HV xem nhanh. Hóa đơn điện tử là chứng từ chính thức.
- **Còn cần kế toán chốt:** nhà cung cấp, mẫu và ký hiệu hóa đơn, thuế suất áp dụng cho học phí.

## 4. Module giao tiếp

### N. Kết bạn
- **Điều kiện:** hai người phải **đang chung ít nhất một lớp** thì mới gửi được lời mời kết bạn. Áp dụng cho GV↔HV và HV↔HV. GV↔GV không kết bạn được.
- **Tìm người:** chỉ tìm được trong danh sách thành viên các lớp mình đang học hoặc dạy. Không có danh bạ toàn trung tâm.
- **Lời mời:** mọi quan hệ đều phải gửi lời mời và được chấp nhận. Vào chung lớp không tự động thành bạn.
- **Sau khi lớp kết thúc:** đã là bạn thì vẫn giữ quan hệ bạn bè và chat 1-1, miễn cả hai còn tài khoản đang hoạt động.
  - Rủi ro còn lại: GV vẫn liên lạc được với HV cũ qua hệ thống.
  - Biện pháp: mọi tin vẫn đi qua bộ lọc, Chủ trung tâm vẫn đọc được, Chủ trung tâm có quyền hủy bất kỳ quan hệ bạn bè nào.
- Có hủy kết bạn và chặn.
- **Bảo vệ HV nhỏ tuổi:** GV **không kết bạn và không chat 1-1** được với HV dưới 16 tuổi.
  - GV liên lạc với các HV này qua nhóm chat lớp hoặc nhờ hộp thư Trung tâm.
  - Ngưỡng tuổi mặc định là 16, Chủ trung tâm đổi được.
  - Khi HV đủ tuổi, quy tắc tự hết áp dụng.
  - HV dưới 16 vẫn kết bạn được với HV khác chung lớp.

### O. Chat (giống Zalo)
- **Các loại cuộc trò chuyện:**
  - Chat 1-1 giữa bạn bè.
  - Nhóm chat lớp.
  - Hộp thư **"Trung tâm"**: HV và GV nhắn vào một hộp thư chung, mọi admin cùng xem và trả lời.
- Trạng thái đã xem, đang gõ, thu hồi tin nhắn.
- **Gửi ảnh và file:**
  - **Trước khi có bộ quét ảnh/file** (xem lộ trình): chỉ GV được gửi trong nhóm lớp. Trong chat 1-1, chỉ gửi được văn bản.
  - **Sau khi có bộ quét:** mở cho mọi người.
- **Không có tin nhắn thoại** ở bất kỳ loại cuộc trò chuyện nào (đã chốt bỏ).
- **Thu hồi:**
  - Người nhận không còn thấy tin đã thu hồi.
  - Bản gốc vẫn được lưu kèm cờ "đã thu hồi" để Chủ trung tâm xem, nên không xóa được bằng chứng vi phạm.
  - Admin thu hồi tin của người khác thì phải ghi lý do và ghi audit log.
- **Chủ trung tâm đọc được toàn bộ tin nhắn.** Người dùng được thông báo trong điều khoản. Mỗi lần đọc đều ghi audit log. Giáo vụ không đọc được.
- **Thông báo đẩy** chỉ hiện "Bạn có tin nhắn mới từ [tên]", không kèm nội dung, để tránh lộ nội dung trên màn hình khóa.

### P. Gọi video (giống Google Meet)
- Gọi nhóm cả lớp (10–30 người) và chia sẻ màn hình.
- **Giáo viên tự mở và tự kết thúc phòng học** (chốt lại 22/12/2026, thay cho khung giờ ±15 phút). Mở được bất cứ lúc nào trong ngày của buổi học có trong lịch. Hệ thống không tự mở, không tự đóng phòng, kể cả khi hết giờ hay phòng trống; quá giờ thì chỉ nhắc GV. Chỉ thành viên lớp mới vào được.
- **Ai làm được gì:**
  - GV hoặc admin mở cuộc gọi.
  - HV tham gia. HV bật camera theo mặc định của lớp. HV chia sẻ màn hình khi GV cho phép.
  - GV tắt được mic của HV.
- Chat trong phòng gọi đi qua bộ lọc liên lạc như chat thường.
- Ghi log ai vào, ai ra, lúc nào. Log này dùng để đối chiếu điểm danh và lương.
- **Rủi ro chấp nhận:** người dùng có thể đọc số qua mic hoặc giơ giấy trước camera. Không có ghi hình nên hệ thống không chặn được. Rủi ro này xử lý bằng hợp đồng GV và nội quy lớp.
- **Chưa làm** ở phiên bản này: gọi 1-1 riêng, ghi hình buổi học.

## 5. Vòng đời người dùng và lớp học

| Sự kiện | Nhóm chat lớp | Bạn bè và chat 1-1 | Cuộc gọi, tài liệu |
|---|---|---|---|
| HV được thêm vào lớp | Vào nhóm, xem được lịch sử nhóm | Gửi được lời mời kết bạn tới người trong lớp | Vào được cuộc gọi và tài liệu của lớp |
| HV chuyển lớp hoặc bị rút khỏi lớp | Rời nhóm cũ | Giữ các bạn đã có | Mất quyền vào lớp cũ |
| Lớp kết thúc | Nhóm chuyển sang **chỉ đọc** | Giữ nguyên | Không mở cuộc gọi được nữa. Tài liệu còn xem được 90 ngày |
| HV bảo lưu | Giữ nguyên | Giữ nguyên | Không vào cuộc gọi được |
| HV nghỉ học hoặc hoàn thành, tài khoản bị vô hiệu | Rời mọi nhóm | Mọi chat 1-1 chuyển sang **chỉ đọc** với người kia. Người này không đăng nhập được | Mất hết quyền |
| GV nghỉ việc, tài khoản bị vô hiệu | Admin gán GV mới vào lớp đang học | Mọi chat 1-1 chuyển sang chỉ đọc | Mất hết quyền |
| HV đi học bù ở lớp khác | Không vào nhóm chat lớp kia | Không mở thêm quyền kết bạn với lớp kia | Vào được cuộc gọi của đúng buổi học bù |
| Lớp có buổi bị dời do nghỉ lễ | Không ảnh hưởng | Không ảnh hưởng | Cuộc gọi mở theo ngày giờ mới |
| Hủy kết bạn | Không ảnh hưởng | Lịch sử chat chuyển sang chỉ đọc. Muốn chat lại phải kết bạn lại, và phải còn chung lớp | Không ảnh hưởng |
| Chặn | Vẫn thấy tin của nhau trong nhóm lớp (không ẩn được trong lớp học) | Không nhắn hay gửi lời mời được nữa | Không ảnh hưởng |
| Chủ trung tâm hủy quan hệ bạn bè | Không ảnh hưởng | Như hủy kết bạn, ghi audit log | Không ảnh hưởng |

## 6. Che thông tin liên lạc trong chat (`contact-guard`)

### 6.1 Quy tắc che
| Loại | Dạng sau khi che |
|---|---|
| Số điện thoại | 3 số đầu + `********` (8 sao cố định) + 2 số cuối: `065********05` |
| Email | 2 ký tự đầu + `********` + tên miền: `ng********@gmail.com` |
| `@username`, ID Zalo/Telegram/Instagram/TikTok/WeChat/QQ/Line | 2 ký tự đầu + `********`: `@la********` |
| Link mạng xã hội hoặc nhắn tin | `[liên kết liên lạc đã bị ẩn]` |

- Số dấu sao cố định để không lộ độ dài.
- Nếu người gửi viết bằng chữ hoặc ký tự lạ, cả đoạn được thay bằng dạng đã che của giá trị đã chuẩn hóa.
- **Phạm vi áp dụng:**
  - Tin nhắn 1-1, nhóm lớp, hộp thư Trung tâm, chat trong phòng gọi.
  - Tên hiển thị, bio, tên nhóm.
  - Tên file, chú thích ảnh, tên và mô tả tài liệu.
- **Ảnh đại diện:** kiểm bằng OCR khi có bộ quét. Trước đó, ảnh đại diện mới phải được Giáo vụ duyệt.
- **Admin:** không bị che khi gửi. Chủ trung tâm xem được bản gốc, mỗi lần xem ghi audit log.

### 6.2 Các cách lách phải xử lý

| # | Cách lách | Ví dụ |
|---|---|---|
| 1 | Chèn ký tự phân cách | `0912 345 678`, `0912.345.678`, `0912-345-678`, `(091) 234-5678` |
| 2 | Đầu số quốc tế | `+84 912 345 678`, `84912345678`, `0084912345678` |
| 3 | Số bằng chữ tiếng Việt | `không chín một hai`, `khong chin mot hai`, `ko`, `linh`, `lẻ`, `tư`, `lăm`, `bẩy`, `mốt` |
| 4 | Chữ số tiếng Trung | `零九一二三四`, `〇`, `壹贰叁肆伍陆柒捌玖`, `幺` (= 1 khi đọc số điện thoại), `两` |
| 5 | Pinyin | `ling jiu yao er`, `líng jiǔ yāo èr` |
| 6 | Tiếng Anh | `zero nine one two`, `oh nine` |
| 7 | Trộn nhiều kiểu | `09 một hai 3 四 5 six 78` |
| 8 | Chữ số Unicode khác | full-width `０９１２`, `𝟎𝟗𝟏𝟐`, `⓪⑨①②`, `⁰⁹¹²`, emoji `0️⃣9️⃣`, chữ số Ả Rập/Thái |
| 9 | Chữ cái giống số | `O9l2345678`: `O`/`o` thay 0, `l`/`I` thay 1, `Z` thay 2, `S` thay 5, `B` thay 8, `g`/`q` thay 9 |
| 10 | Ký tự vô hình | zero-width space, ZWJ/ZWNJ, soft hyphen, dấu kết hợp |
| 11 | Chen chữ hoặc ký hiệu giữa các số | `0a9b1c2`, `0*9*1*2`, `0 🙂 9 🙂 1` |
| 12 | Mỗi số một dòng | `0⏎9⏎1⏎2...` |
| 13 | Tách nhiều tin nhắn | `0912` → `345` → `678` |
| 14 | Viết ngược | `876543 2190 (đọc ngược nhé)` |
| 15 | Đố hoặc tính toán | `0912345677 + 1`, `phần sau là năm cái 3` |
| 16 | Ảnh | chụp màn hình, viết tay, danh thiếp, mã QR Zalo/WeChat |
| 17 | Tin nhắn thoại | Không áp dụng: hệ thống không có tin nhắn thoại |
| 18 | File | số trong PDF/Word/Excel, hoặc trong tên file |
| 19 | Link | `zalo.me/...`, `tel:`, `wa.me/...`, `t.me/...`, `m.me/...`, link Facebook |
| 20 | Mã hóa | Base64, hex |
| 21 | Đặt trong hồ sơ | tên hiển thị `Lan 0912345678`, bio, tên nhóm |
| 22 | Email, ID, mạng xã hội | `lan (a còng) gmail chấm com`, `lan at gmail dot com`, `lan[at]gmail`, `zalo: lan123`, `微信号 lan_hsk`, `fb`, `phây`, `phở bò`, `vx`, `QQ` |
| 23 | Gọi video | đọc số qua mic, giơ giấy trước camera, chia sẻ màn hình. **Không chặn được**, xem mục 4P |

### 6.3 Cách xử lý
Module chạy ở server, trước khi lưu và phát tin:
1. **Chuẩn hóa:** NFKC, xóa ký tự vô hình, đưa chữ số Unicode, chữ Hán và từ chỉ số (tiếng Việt, tiếng Anh, pinyin) về 0–9. Chữ cái giống số chỉ được map khi nằm trong chuỗi có từ 6 chữ số trở lên.
2. **Trích chuỗi số:** cho phép tối đa 3 ký tự xen giữa hai chữ số. Giữ vị trí gốc để che đúng đoạn trong văn bản.
3. **Nhận diện:**
   - Di động Việt Nam `(0|84|+84|0084)` + `3|5|7|8|9` + 8 số, và cố định `02x` + 8 số. Kiểm cả chuỗi đảo ngược.
   - Chuỗi 10–15 số không thuộc dạng ngày, giờ, tiền (xem 6.4) cũng bị che.
   - Email: kể cả dạng viết `a còng`, `at`, `chấm`, `dot`.
   - ID: chuỗi chữ, số, `_`, `.` từ 4 ký tự trở lên, nằm trong vòng 30 ký tự sau từ khóa liên lạc.
4. **Ghép nhiều tin:** dùng bộ đệm 5 tin gần nhất trong 10 phút, của cùng người gửi trong cùng cuộc trò chuyện. Khi ghép lại ra số điện thoại:
   - Che tin hiện tại.
   - **Che lại** các tin trước đó và cập nhật trên giao diện.
   - Gắn cờ cho Chủ trung tâm.
   - Rủi ro còn lại: người nhận có thể đã đọc các tin trước. Rủi ro này được chấp nhận.
5. **Link:** che các domain nhắn tin hoặc mạng xã hội và scheme `tel:`. Giải mã thử Base64/hex với chuỗi dài từ 12 ký tự.
6. **Ảnh và file** (giai đoạn 5 của lộ trình):
   - Ảnh: OCR bằng Tesseract (`chi_sim`, `vie`, `eng`) và giải mã QR. Phát hiện số điện thoại hoặc QR liên lạc thì ẩn ảnh và chờ Chủ trung tâm duyệt.
   - File: trích văn bản rồi chạy cùng bộ lọc.
   - Quét chạy trong hàng đợi riêng, giới hạn CPU, để không làm chậm chat và video.
   - **Không cần chuyển giọng nói thành chữ (Whisper)**, vì hệ thống không có tin nhắn thoại.
7. **Gắn cờ SUSPICIOUS (không che):**
   - Từ 6 chữ số trở lên (sau chuẩn hóa) nằm trong vòng 30 ký tự quanh một từ khóa: `số`, `sđt`, `điện thoại`, `gọi`, `liên hệ`, `zalo`, `face`, `电话`, `手机`, `微信`.
   - Hoặc một cụm tên riêng đi sau `face`, `fb`, `phây`.

### 6.4 Không che nhầm
- **Không che:**
  - Ngày (`17/12/2026`), giờ (`19:30`).
  - Tiền có hoặc không có đơn vị (`1.500.000đ`, `1500000`, `1,5tr`). Chuỗi số tròn nghìn bắt đầu bằng `1–9` không thuộc đầu số di động.
  - Điểm (`210/300`), số trang, số bài, mã HV, mã ISBN có tiền tố `ISBN`.
  - Dãy số tiếng Trung trong bài học (`一二三四五六七八九十`).
- **Bài học về số điện thoại** (ví dụ HSK1 "我的电话号码是…"): số mẫu vẫn bị che, chấp nhận điều này. GV dùng số mẫu không hợp lệ (ví dụ đầu `01`) hoặc gửi bài dưới dạng tài liệu.
- **Bộ ca test che nhầm:** lấy ít nhất 300 câu từ giáo trình HSK1–4 và tin nhắn mẫu về học phí, lịch học. Tỷ lệ che nhầm phải **≤ 1%**.

### 6.5 Lưu trữ và xử lý vi phạm
- Tin nhắn lưu bản đã che (gửi cho người nhận) và bản gốc.
- Bản gốc được mã hóa AES-256-GCM. Khóa nằm ngoài cơ sở dữ liệu và ngoài bản sao lưu (biến môi trường hoặc file secret trên server, có bản dự phòng giữ offline).
- Mỗi tin có cờ: `PHONE_MASKED`, `CONTACT_MASKED`, `SUSPICIOUS`, `OCR_HIT`, `RECALLED`.
- Người gửi thấy cảnh báo: "Hệ thống đã ẩn thông tin liên lạc theo quy định của trung tâm."
- Vi phạm 3 lần trong 7 ngày thì báo Chủ trung tâm, người có thể tạm khóa chat của người vi phạm.
- Chủ trung tâm có trang **"Tin nhắn bị gắn cờ"** để xem lại.

## 7. Ma trận phân quyền

| Chức năng | Chủ TT | Giáo vụ | GV | HV |
|---|---|---|---|---|
| Tạo/khóa tài khoản | ✅ | ✅ | ❌ | ❌ |
| Xem hồ sơ HV (đầy đủ, có liên lạc) | ✅ | ✅ (ghi log) | ❌ | Của mình |
| Xem hồ sơ HV tối thiểu | ✅ | ✅ | HV lớp mình | Người chung lớp |
| Xem hồ sơ GV | ✅ | ✅ (không lương) | Của mình | Hồ sơ công khai |
| Tạo lớp, gán GV, thêm HV | ✅ | ✅ | ❌ | ❌ |
| Xếp lịch, dạy bù | ✅ | ✅ | ❌ | ❌ |
| Điểm danh | ✅ | Xem, xác nhận | Lớp mình | Xem của mình |
| Nhập điểm, nhận xét | ✅ | Xem | Lớp mình | Xem của mình |
| Tải lên tài liệu | ✅ | ✅ | Lớp mình | ❌ (chỉ tải về) |
| Cài đặt học phí (bảng giá, giảm giá, đợt, số ngày nhắc, phương thức) | ✅ (ghi log) | ❌ | ❌ | ❌ |
| Sửa tài khoản ngân hàng nhận tiền | ✅ (2FA, ghi log) | ❌ | ❌ | ❌ |
| Tạo khoản thu, ghi nhận đóng tiền, gia hạn | ✅ | ✅ | ❌ | ❌ |
| Áp giảm giá | ✅ | Trong mức cho phép | ❌ | ❌ |
| Hoàn tiền, xóa khoản thu | Duyệt | Đề xuất | ❌ | ❌ |
| Xem học phí, biên nhận | ✅ | ✅ | ❌ | Của mình |
| Đóng học phí online (VietQR) | — | — | ❌ | Của mình |
| Quản lý lead, test xếp lớp, học thử | ✅ | ✅ | Nhận xét buổi học thử (không thấy SĐT lead) | ❌ |
| Báo cáo tuyển sinh | ✅ | Của mình | ❌ | ❌ |
| Cài quy định học bù, bảo lưu, phí hủy | ✅ (ghi log) | ❌ | ❌ | ❌ |
| Xếp học bù, chuyển lớp, bảo lưu | ✅ | ✅ | ❌ | Xem của mình |
| Nhập lịch nghỉ lễ, dời buổi | ✅ | ✅ | ❌ | ❌ |
| Nhập dữ liệu từ Excel, hủy lô nhập | ✅ (ghi log) | ✅ (ghi log) | ❌ | ❌ |
| Cài đặt kết nối hóa đơn điện tử | ✅ (2FA, ghi log) | ❌ | ❌ | ❌ |
| Phát hành hóa đơn điện tử | ✅ | Khi Chủ TT cho phép | ❌ | Xem, tải của mình |
| Xem ô "Tình trạng hệ thống" | ✅ | ❌ | ❌ | ❌ |
| Chat 1-1, kết bạn GV ↔ HV dưới 16 tuổi | — | — | ❌ | ❌ |
| Gán giao dịch chưa khớp, xử lý tiền thừa | ✅ | ✅ (ghi log) | ❌ | ❌ |
| Cấu hình kết nối SePay | ✅ (2FA, ghi log) | ❌ | ❌ | ❌ |
| Nhận nhắc học phí | — | — | — | ✅ |
| Lương GV | ✅ | ❌ | Xem của mình | ❌ |
| Gửi lời mời kết bạn | — | — | Với HV chung lớp | Với GV, HV chung lớp |
| Hủy quan hệ bạn bè của người khác | ✅ (ghi log) | ❌ | ❌ | ❌ |
| Chat 1-1 | — | — | Với bạn bè | Với bạn bè |
| Hộp thư Trung tâm | Trả lời | Trả lời | Gửi | Gửi |
| Mở cuộc gọi lớp (trong ngày của buổi) | ✅ | ✅ | Lớp mình | ❌ (chỉ tham gia) |
| Chia sẻ màn hình | ✅ | ✅ | ✅ | Khi GV cho phép |
| Đọc tin nhắn của người khác | ✅ (ghi log) | ❌ | ❌ | ❌ |
| Thu hồi tin | Bất kỳ (ghi lý do, log) | Tin của mình | Tin của mình | Tin của mình |
| Duyệt ảnh đại diện | ✅ | ✅ | ❌ | ❌ |
| Xuất Excel | ✅ (ghi log) | Học phí, điểm danh (ghi log) | ❌ | ❌ |
| Doanh thu, báo cáo tài chính | ✅ | ❌ | ❌ | ❌ |
| Xem audit log | ✅ (chỉ đọc) | ❌ | ❌ | ❌ |

## 8. Vòng đời dữ liệu và quyền của người dùng

### 8.1 Thời hạn lưu trữ
**Đã chốt: dữ liệu lưu 12 tháng.** Ngoại lệ duy nhất là chứng từ tài chính, vì luật kế toán bắt buộc giữ lâu hơn.

| Dữ liệu | Thời hạn | Hết hạn thì |
|---|---|---|
| Tin nhắn (bản đã che và bản gốc) | 12 tháng kể từ khi gửi | Xóa. Lịch sử chat cũ hơn 12 tháng không còn, kể cả với tài khoản đang hoạt động |
| Ảnh, file trong chat | 12 tháng kể từ khi gửi | Xóa |
| Hồ sơ HV, điểm, điểm danh | 12 tháng sau khi HV nghỉ hoặc hoàn thành | Ẩn danh hóa (giữ số liệu thống kê, bỏ thông tin nhận diện) |
| Hồ sơ GV | 12 tháng sau khi nghỉ việc | Ẩn danh hóa |
| Học phí, phiếu thu, **hóa đơn điện tử**, lương đã chi | Theo luật kế toán (10 năm) | Giữ. **Không theo quy tắc 12 tháng** |
| Audit log | 12 tháng | Xóa |
| Lead không đăng ký | 12 tháng kể từ lần liên hệ cuối | Xóa |
| File Excel đã nhập | 30 ngày | Xóa (dữ liệu đã nằm trong hệ thống) |
| Nhật ký ứng dụng, lỗi | 30 ngày | Xóa |
| Bản sao lưu | 30 ngày, xoay vòng | Ghi đè |

### 8.2 Quyền của người dùng
- **Xem và tải về** dữ liệu của mình: gửi yêu cầu qua hộp thư Trung tâm, trả lời trong 72 giờ.
- **Sửa** thông tin sai: qua Giáo vụ.
- **Xóa và rút lại đồng ý:** tài khoản bị vô hiệu, dữ liệu xử lý theo bảng 8.1, trừ dữ liệu luật bắt buộc giữ.
- Phụ huynh thực hiện các quyền này thay cho HV dưới 18 tuổi.

### 8.3 Nghĩa vụ của trung tâm
- Lập và lưu hồ sơ đánh giá tác động xử lý dữ liệu cá nhân.
- **Quy trình khi lộ dữ liệu:**
  - Báo cơ quan chức năng (Cục A05, Bộ Công an) trong 72 giờ.
  - Báo người bị ảnh hưởng.
  - Ghi biên bản.
- **Căn cứ pháp lý:** Nghị định 13/2023/NĐ-CP, và Luật Bảo vệ dữ liệu cá nhân 2025 (theo hiểu biết hiện có, hiệu lực từ 1/1/2026). **Chưa kiểm chứng: cần người có chuyên môn pháp lý xác nhận** văn bản đang có hiệu lực và rà lại mục 8 trước khi đưa vào dùng.

## 9. Bảo mật
- **Phân quyền:** kiểm tra ở server cho mọi request, qua một lớp policy dùng chung. Không chỉ ẩn nút trên giao diện.
- **Không cho tìm thấy từ bên ngoài:** toàn bộ trang phải đăng nhập, có `noindex` và robots chặn toàn site. Ngoại lệ duy nhất là đường dẫn webhook SePay, được bảo vệ theo mục I.5.
- **Truyền và lưu an toàn:** HTTPS, mật khẩu băm bằng argon2, 2FA cho Chủ trung tâm và Giáo vụ. File chỉ truy cập qua link tạm thời (5 phút) sau khi đã kiểm tra quyền.
- **Video tự host** (LiveKit), không đi qua dịch vụ bên thứ ba.
- **Sao lưu:**
  - Hằng ngày, có mã hóa, lưu **ngoài VPS** (ở nhà cung cấp khác).
  - Mất tối đa 24 giờ dữ liệu. Khôi phục trong 4 giờ.
  - Thử khôi phục mỗi quý.

### 9.1 Giám sát hệ thống
- **Đã chốt: không có người nhận cảnh báo kỹ thuật** (không gửi email, Telegram). Thay vào đó, trang chủ của Chủ trung tâm có ô **"Tình trạng hệ thống"** hiện xanh, vàng, đỏ cho các mục dưới đây, kèm dòng cảnh báo khi có mục đỏ.
- **Giới hạn của cách này:** khi web sập hẳn thì không ai được báo, cho đến khi có người mở web và thấy lỗi. Cách này cũng không có công cụ kiểm tra từ bên ngoài VPS.
- **Các mục hiện trên ô tình trạng:**
  - Tài nguyên: ổ đĩa trên 80%, RAM trên 90% hoặc CPU trên 90% kéo dài 10 phút, hàng đợi công việc tồn quá 100 việc.
  - Sao lưu đêm qua thất bại hoặc không chạy.
  - Không nhận webhook SePay 3 ngày (mục I.5).
  - Tác vụ nhắc học phí không chạy trong ngày.
  - Hóa đơn điện tử bị "Lỗi phát hành" quá 24 giờ.
  - Chứng chỉ HTTPS sắp hết hạn dưới 14 ngày.
- **Ghi lỗi tập trung:** lỗi của web, realtime, worker gửi về một công cụ theo dõi lỗi tự host. Dữ liệu cá nhân (tên, SĐT, nội dung tin nhắn) được lọc bỏ trước khi gửi.
- **Nhật ký ứng dụng:** lưu 30 ngày, không ghi mật khẩu, mã OTP, nội dung tin nhắn.
- **Giới hạn tài nguyên từng container:** LiveKit không được dùng quá 2 vCPU, để video không làm nghẽn web, chat và webhook thanh toán. Nếu đo thực tế vẫn nghẽn thì tách LiveKit sang VPS riêng.

## 10. Yêu cầu khác và hạ tầng
- Giao diện tiếng Việt. Cài được như ứng dụng (PWA).
- Hỗ trợ màn hình từ 360px. Trình duyệt: Chrome, Edge, Safari, 2 phiên bản mới nhất.
- **VPS:** 4 vCPU, 8GB RAM, băng thông **từ 300 Mbps**, không giới hạn lưu lượng hoặc từ 5TB/tháng.
- **Video:**
  - Bật simulcast.
  - Mỗi người xem tối đa 9 ô video cùng lúc, các ô còn lại chỉ hiện avatar.
  - Tối đa 2 lớp gọi cùng lúc.
  - Có TURN (đi kèm LiveKit) cho mạng bị chặn.
  - Vượt các giới hạn này thì tách LiveKit sang máy riêng.

## 11. Công nghệ
| Thành phần | Lựa chọn |
|---|---|
| Web | Next.js (App Router, TypeScript), Tailwind, shadcn/ui |
| Cơ sở dữ liệu | PostgreSQL + Prisma |
| Đăng nhập | Auth.js (Credentials), argon2, TOTP |
| Chat realtime | Socket.IO (service riêng) |
| Gọi video | LiveKit tự host (có TURN) |
| Lưu file | MinIO (S3 tự host) |
| Quét ảnh, file | Tesseract + thư viện đọc QR, chạy trong hàng đợi (giai đoạn 5) |
| Thông báo đẩy | Web Push (VAPID), không kèm nội dung |
| Thanh toán | Mã VietQR + SePay (webhook và API đối soát) |
| Tác vụ định kỳ | Hàng đợi công việc (nhắc học phí, đối soát SePay) chạy theo giờ Việt Nam |
| Triển khai | Docker Compose + Caddy (HTTPS) |
| Giám sát | Ô "Tình trạng hệ thống" trong trang Chủ trung tâm, theo dõi lỗi tự host (ví dụ GlitchTip). Không gửi cảnh báo ra ngoài |
| Nhập dữ liệu | Đọc Excel (.xlsx) theo file mẫu |
| Hóa đơn điện tử | Adapter tới nhà cung cấp hóa đơn điện tử (bắt buộc) |

## 12. Lộ trình
1. **Nền tảng:**
   - Monorepo, Docker Compose, schema cơ sở dữ liệu.
   - Đăng nhập, đổi mật khẩu lần đầu, đồng ý điều khoản, đồng ý của phụ huynh.
   - 2FA cho Chủ trung tâm và Giáo vụ, phân quyền 4 vai trò, audit log.
   - **Triển khai lên VPS thử nghiệm ngay từ đầu**, kèm giám sát cơ bản (ô tình trạng hệ thống, ghi lỗi tập trung).
2. **Quản lý lõi:** hồ sơ HV/GV (ẩn trường liên lạc), khóa học, lớp (chỉ admin tạo), lịch học, lịch nghỉ lễ, điểm danh, xác nhận buổi dạy, học phí (cài đặt, khoản thu, nhắc tự động, thanh toán VietQR + SePay), học bù, chuyển lớp, bảo lưu, hoàn phí, tài liệu, nhập dữ liệu từ Excel. **Hết giai đoạn này trung tâm đã chạy thật được.**
   - **2B. Tuyển sinh và hóa đơn điện tử:** lead, lịch hẹn, test xếp lớp, học thử, danh sách chờ, chuyển thành HV, báo cáo tuyển sinh. Kết nối hóa đơn điện tử (bắt buộc).
3. **Kết bạn và chat văn bản:**
   - Kết bạn trong phạm vi lớp.
   - Chat 1-1, nhóm lớp, hộp thư Trung tâm.
   - Đã xem, đang gõ, thu hồi.
   - `contact-guard` cho văn bản, link, hồ sơ, tên file.
   - Chủ trung tâm đọc chat, trang tin bị gắn cờ.
   - GV gửi ảnh/file trong nhóm lớp.
4. **Gọi video:** theo buổi trong lịch, chia sẻ màn hình, log vào/ra, chat trong phòng gọi đi qua bộ lọc. Thông báo đẩy và PWA.
5. **Quét ảnh và file** (OCR, QR), sau đó mở gửi ảnh/file cho mọi người.
6. **Hoàn thiện:** điểm số, lương GV, báo cáo, xuất Excel, trang yêu cầu dữ liệu cá nhân, chuyển sang VPS chính thức.
7. **Để sau (chưa cam kết):** HV đánh giá GV sau khóa, chứng nhận hoàn thành khóa, lương có thưởng/khấu trừ/thuế TNCN.
8. **Không làm (đã chốt):** tài khoản phụ huynh.

## 13. Tiêu chí nghiệm thu
- **Phân quyền:**
  - Mỗi ô trong ma trận mục 7 có một ca test tự động, gồm cả trường hợp được phép và bị cấm.
  - HV gọi API vào dữ liệu người khác thì nhận lỗi 403.
  - API trả hồ sơ HV cho tài khoản GV không chứa số điện thoại, email, địa chỉ, thông tin phụ huynh.
- **Kết bạn:**
  - Không gửi được lời mời tới người không chung lớp. GV↔GV không kết bạn được.
  - Sau khi lớp kết thúc, bạn bè cũ vẫn chat được. Khi một bên bị vô hiệu tài khoản, chat chuyển sang chỉ đọc.
- **Gọi video:**
  - Không mở được cuộc gọi khi khác ngày của buổi học; phòng chỉ đóng khi GV hoặc admin bấm kết thúc.
  - HV không mở được cuộc gọi.
  - Log vào/ra được ghi đủ.
- **Che liên lạc:**
  - Mỗi cách lách 1–14 và 19–22 ở mục 6.2 có ca test và bị che đúng dạng.
  - Cách 15 được gắn cờ SUSPICIOUS.
  - Cách 16 và 18 được xử lý sau khi có bộ quét.
  - Tỷ lệ che nhầm trên bộ ca mục 6.4 ≤ 1%.
  - Số tách làm 3 tin thì các tin trước bị che lại và có cờ.
  - Tin đã thu hồi vẫn còn bản gốc cho Chủ trung tâm xem.
- **Học phí:**
  - Hạn 20/12/2026, cài nhắc trước 3 ngày, thì HV nhận đúng 1 thông báo trong tài khoản lúc 8:00 ngày 17/12/2026. Chạy lại tác vụ nhắc lần nữa không sinh thêm thông báo.
  - HV đã đóng đủ không nhận nhắc. HV đóng một phần được nhắc đúng số còn thiếu.
  - Khoản thu tạo sau ngày nhắc được nhắc ngay. Đổi số ngày nhắc không ảnh hưởng các lần nhắc đã gửi.
  - Giáo vụ không sửa được cài đặt học phí và tài khoản ngân hàng, không áp giảm giá vượt mức cho phép.
- **Thanh toán SePay** (kiểm thử bằng webhook giả lập trên môi trường thử nghiệm):
  - Webhook đúng mã, đúng số tiền thì đợt chuyển sang "Đã thanh toán" trong vòng 5 giây, HV thấy trạng thái mới mà không cần tải lại trang, nhắc học phí của đợt đó không còn gửi.
  - Gửi cùng một webhook 2 lần chỉ ghi nhận 1 khoản đóng.
  - Webhook sai API key bị từ chối và không ghi nhận gì.
  - Chuyển thiếu được ghi nhận một phần. Chuyển thừa và sai mã vào đúng danh sách để Giáo vụ xử lý.
  - Tắt webhook rồi tạo giao dịch: tác vụ đối soát bù được giao dịch trong vòng 15 phút.
  - Không có API nào cho tài khoản HV tự đánh dấu đã thanh toán.
  - Nội dung chuyển khoản không chứa tên HV hay tên lớp.
- **Tuyển sinh:**
  - Chuyển lead thành HV tạo đủ hồ sơ, tài khoản, xếp lớp, khoản học phí trong một thao tác, không phải nhập lại.
  - GV dạy buổi học thử không thấy SĐT của lead.
  - Lead không đăng ký bị xóa đúng hạn 12 tháng.
- **Học bù, chuyển lớp, bảo lưu, hoàn phí:**
  - HV vắng có phép xếp được vào buổi cùng bài ở lớp khác còn chỗ. Vượt số buổi bù tối đa thì bị từ chối.
  - Chuyển lớp giữa khóa tính đúng số buổi còn lại, sinh đúng khoản bổ sung hoặc số dư.
  - HV bảo lưu không nhận nhắc học phí. Giáo vụ được nhắc 14 ngày trước khi hết hạn bảo lưu.
  - Số hoàn phí gợi ý đúng công thức ở mục R. Không hoàn được khi chưa có Chủ trung tâm duyệt.
- **Lịch nghỉ lễ:**
  - Thêm ngày nghỉ thì liệt kê đủ buổi bị ảnh hưởng, đề xuất dời không trùng GV và phòng. HV và GV nhận thông báo.
  - Hạn học phí rơi vào ngày nghỉ được lùi sang ngày làm việc kế tiếp khi quy tắc đang bật.
- **Nhập dữ liệu:**
  - File có dòng lỗi thì báo đúng dòng và chưa ghi gì vào hệ thống.
  - Nhập lại cùng file không tạo người trùng.
  - Hủy một lô nhập trả hệ thống về như trước khi nhập.
- **Bảo vệ HV nhỏ tuổi:** GV không gửi được lời mời kết bạn hay tin 1-1 tới HV dưới 16 tuổi. HV đủ 16 tuổi thì làm được.
- **Giám sát:**
  - Cho sao lưu thất bại thì sáng hôm sau ô "Tình trạng hệ thống" của Chủ trung tâm chuyển đỏ.
  - Ổ đĩa vượt 80% thì ô chuyển vàng. Giáo vụ, GV, HV không thấy ô này.
  - Bản ghi lỗi không chứa SĐT, email hay nội dung tin nhắn.
- **Hóa đơn điện tử** (kiểm thử trên môi trường thử của nhà cung cấp):
  - Ghi nhận một khoản đóng thì sinh đúng 1 hóa đơn nháp. Phát hành lại sau lỗi không tạo hóa đơn trùng.
  - HV tải được hóa đơn của mình, không xem được hóa đơn người khác.
  - Hoàn phí sinh hóa đơn điều chỉnh hoặc thay thế.
- **Thời hạn lưu:** tác vụ dọn dữ liệu xóa tin nhắn quá 12 tháng, ẩn danh hồ sơ HV nghỉ quá 12 tháng, nhưng **không** xóa học phí, hóa đơn, lương.
- **Nhật ký và đồng ý:**
  - Mỗi lần đọc chat của người khác, xem liên lạc HV, xuất Excel, thu hồi hộ đều có bản ghi audit log.
  - Không có API nào sửa hoặc xóa được audit log.
  - Tài khoản HV dưới 18 tuổi không đăng nhập được khi chưa có đồng ý của phụ huynh.
- **Bảo mật và vận hành:**
  - Nội dung push không chứa nội dung tin nhắn.
  - File không truy cập được nếu không có link tạm thời. Site trả header `X-Robots-Tag: noindex`.
  - Thử khôi phục từ bản sao lưu thành công trên máy khác.

## 14. Quyết định đã chốt và câu hỏi còn mở

### 14.1 Đã chốt (17/12/2026)
| Chủ đề | Quyết định |
|---|---|
| Tài khoản phụ huynh | **Không làm.** Đồng ý của phụ huynh cho HV dưới 18 vẫn giữ (mục 3A) |
| Thanh toán online | VietQR + SePay (mục I.5) |
| Tài khoản ngân hàng | **Đã có tài khoản riêng** để nhận học phí |
| Hosting | Chạy trên VPS (mục 10) |
| Thời hạn lưu dữ liệu | **12 tháng**, trừ chứng từ tài chính giữ theo luật kế toán (mục 8.1) |
| Hóa đơn điện tử | **Cần có** (mục U) |
| Quy định học vụ | Không chốt quy định riêng. Dùng giá trị mặc định: tối đa 2 buổi học bù mỗi khóa, bảo lưu tối đa 6 tháng, phí hủy 0%, hết hạn bảo lưu thì giữ số dư. Chủ trung tâm đổi được trong cài đặt bất cứ lúc nào |
| Cảnh báo kỹ thuật | **Không có người nhận.** Chỉ hiện trong ô "Tình trạng hệ thống" của Chủ trung tâm (mục 9.1) |

### 14.2 Còn mở
1. Nhà cung cấp VPS, tên miền, và nơi đặt bản sao lưu ngoài VPS.
2. Gói SePay phù hợp số giao dịch mỗi tháng.
3. Hóa đơn điện tử: nhà cung cấp, mẫu và ký hiệu hóa đơn, thuế suất áp dụng (cần kế toán chốt).
4. Căn cứ pháp lý (mục 8.3) và việc giữ dữ liệu 12 tháng có phù hợp không: nên nhờ người có chuyên môn pháp lý rà lại.
