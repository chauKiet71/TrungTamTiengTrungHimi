/**
 * [VI] Điều khoản sử dụng (3A): người dùng phải đồng ý ở lần đăng nhập đầu. Nội dung bám theo yêu cầu: Chủ TT đọc được
 *      tin nhắn (3A, 4O), cách che thông tin liên lạc (6.1-6.5), thời hạn lưu (8.1), quyền người dùng (8.2), SePay là bên
 *      xử lý dữ liệu thanh toán (I.1). BẢN NHÁP: Chủ TT cần đọc và duyệt lời văn trước khi chạy thật.
 *      Sửa nội dung thì đổi TERMS_VERSION (ngày phát hành): mọi người sẽ được hỏi đồng ý lại.
 * [EN] Terms of use (3A): users must accept them on first sign-in. The content follows the requirements: the owner can
 *      read messages (3A, 4O), how contact details are masked (6.1-6.5), retention (8.1), user rights (8.2), SePay as the
 *      payment data processor (I.1). DRAFT: the owner must read and approve the wording before go-live.
 *      Changing the content means a new TERMS_VERSION (release date): everyone is asked to accept again.
 * @req 3A, 6.1, 8.1, 8.2, I.1
 */

/** [VI] Phiên bản hiện hành, là ngày phát hành. / [EN] Current version, which is its release date. */
export const TERMS_VERSION = "2026-12-17";

/** [VI] Một mục của điều khoản. / [EN] One section of the terms. */
export interface TermsSection {
  id: string;
  heading: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
}

/** [VI] Toàn bộ điều khoản. / [EN] The full terms. */
export interface TermsDocument {
  version: string;
  title: string;
  /** [VI] Ba ý chính hiện nổi bật trước phần chi tiết. / [EN] Three key points shown before the details. */
  keyPoints: readonly { title: string; body: string }[];
  sections: readonly TermsSection[];
}

/**
 * [VI] Nội dung điều khoản phiên bản hiện hành. / [EN] Content of the current terms version.
 * @req 3A, 6.1, 8.1, 8.2, I.1
 */
export const TERMS: TermsDocument = {
  version: TERMS_VERSION,
  title: "Điều khoản sử dụng",
  keyPoints: [
    {
      title: "Chủ trung tâm có thể đọc tin nhắn",
      body: "Mọi tin nhắn trong hệ thống đều có thể được Chủ trung tâm đọc lại. Mỗi lần đọc đều được ghi vào nhật ký, không ai sửa được.",
    },
    {
      title: "Thông tin liên lạc riêng sẽ bị che",
      body: "Số điện thoại, email, tài khoản Zalo, Facebook và các mạng khác gửi trong hệ thống sẽ tự động bị che.",
    },
    {
      title: "Dữ liệu lưu 12 tháng",
      body: "Tin nhắn và file trong chat bị xóa sau 12 tháng. Chứng từ học phí giữ theo luật kế toán.",
    },
  ],
  sections: [
    {
      id: "tai-khoan",
      heading: "1. Tài khoản của bạn",
      paragraphs: [
        "Trung tâm tạo tài khoản khi bạn bắt đầu học hoặc làm việc. Không có trang đăng ký công khai.",
        "Bạn giữ mật khẩu cho riêng mình và không cho người khác dùng tài khoản. Trung tâm không bao giờ hỏi mật khẩu của bạn.",
      ],
      bullets: [
        "Không thao tác 30 phút thì hệ thống tự đăng xuất. Với Chủ trung tâm và Giáo vụ là 15 phút.",
        "Nhập sai mật khẩu 5 lần thì tài khoản tạm khóa 15 phút.",
        "Quên mật khẩu thì liên hệ Giáo vụ để đặt lại.",
      ],
    },
    {
      id: "doc-tin-nhan",
      heading: "2. Chủ trung tâm có thể đọc tin nhắn",
      paragraphs: [
        "Để bảo vệ học viên và giữ nội quy, Chủ trung tâm có thể đọc mọi tin nhắn: tin 1-1, nhóm lớp, hộp thư Trung tâm và chat trong phòng gọi video.",
        "Mỗi lần Chủ trung tâm đọc tin nhắn của người khác, hệ thống ghi lại vào nhật ký. Nhật ký này không ai sửa hay xóa được, kể cả Chủ trung tâm. Giáo vụ không đọc được tin nhắn của người khác.",
      ],
    },
    {
      id: "che-lien-lac",
      heading: "3. Che thông tin liên lạc",
      paragraphs: [
        "Trung tâm không cho giáo viên và học viên trao đổi số điện thoại hay kênh liên lạc riêng. Hệ thống tự động che các thông tin này trước khi gửi đi.",
      ],
      bullets: [
        "Số điện thoại hiện như 065********05, email như ng********@gmail.com, tài khoản mạng xã hội như @la********.",
        "Đường link Zalo, Facebook, Telegram, WhatsApp, WeChat và các ứng dụng nhắn tin khác được thay bằng [liên kết liên lạc đã bị ẩn].",
        "Viết số bằng chữ, chèn ký tự lạ hay tách số ra nhiều tin vẫn bị nhận ra và che.",
        "Áp dụng cho tin nhắn, tên hiển thị, giới thiệu bản thân, tên nhóm, tên file và mô tả tài liệu.",
        "Ảnh có số điện thoại hoặc mã QR liên lạc bị ẩn và chờ Chủ trung tâm duyệt. Ảnh đại diện mới cần Giáo vụ duyệt.",
        "Người gửi sẽ thấy thông báo khi thông tin bị che. Vi phạm 3 lần trong 7 ngày thì Chủ trung tâm được báo và có thể tạm khóa chat.",
        "Trong cuộc gọi video, hệ thống không che được lời nói hay hình ảnh. Không đọc số điện thoại hay giơ giấy ghi liên lạc trước camera.",
      ],
    },
    {
      id: "luu-du-lieu",
      heading: "4. Dữ liệu được lưu bao lâu",
      paragraphs: ["Trung tâm chỉ giữ dữ liệu trong thời gian cần thiết:"],
      bullets: [
        "Tin nhắn, ảnh và file trong chat: 12 tháng kể từ khi gửi, sau đó bị xóa.",
        "Hồ sơ học viên, điểm, điểm danh: 12 tháng sau khi nghỉ hoặc hoàn thành khóa, sau đó bỏ thông tin nhận diện.",
        "Học phí, phiếu thu, hóa đơn điện tử: giữ 10 năm theo luật kế toán.",
        "Nhật ký hệ thống: 12 tháng.",
      ],
    },
    {
      id: "thanh-toan",
      heading: "5. Thanh toán học phí",
      paragraphs: [
        "Học phí đóng bằng chuyển khoản qua mã QR. Trung tâm dùng dịch vụ SePay để nhận biết giao dịch chuyển vào tài khoản của trung tâm. SePay là bên xử lý dữ liệu thanh toán thay cho trung tâm.",
        "Trung tâm không bao giờ hỏi mật khẩu ngân hàng hay mã OTP của bạn.",
      ],
    },
    {
      id: "quyen",
      heading: "6. Quyền của bạn",
      paragraphs: ["Bạn có quyền:"],
      bullets: [
        "Xem và tải về dữ liệu của mình: gửi yêu cầu qua hộp thư Trung tâm, trung tâm trả lời trong 72 giờ.",
        "Sửa thông tin sai: báo Giáo vụ.",
        "Rút lại đồng ý và yêu cầu xóa: tài khoản sẽ ngừng hoạt động, dữ liệu xử lý theo mục 4, trừ dữ liệu luật bắt buộc giữ.",
      ],
    },
    {
      id: "duoi-18",
      heading: "7. Học viên dưới 18 tuổi",
      paragraphs: [
        "Tài khoản học viên dưới 18 tuổi chỉ hoạt động khi đã có đồng ý của phụ huynh. Học viên từ 7 tuổi trở lên cũng tự bấm đồng ý điều khoản này.",
        "Phụ huynh thực hiện các quyền ở mục 6 thay cho học viên dưới 18 tuổi.",
      ],
    },
    {
      id: "thay-doi",
      heading: "8. Khi điều khoản thay đổi",
      paragraphs: [
        "Khi điều khoản thay đổi, bạn sẽ thấy bản mới ở lần mở ứng dụng kế tiếp và cần đồng ý lại để tiếp tục sử dụng.",
      ],
    },
  ],
};
