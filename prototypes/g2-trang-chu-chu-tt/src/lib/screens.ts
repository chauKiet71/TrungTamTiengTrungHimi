/**
 * [VI] Danh mục các màn đã có code trong app thật, dựng lại theo phong cách bản 2. Dùng cho trang mục lục và thanh chuyển màn.
 * [EN] Catalogue of screens already built in the real app, redone in version-2 style. Feeds the index page and the screen bar.
 */

export type Role = "owner" | "staff" | "teacher" | "student";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Chủ trung tâm",
  staff: "Giáo vụ",
  teacher: "Giáo viên",
  student: "Học viên",
};

export type Screen = { slug: string; title: string; route: string; group: string; role: Role | "guest" };

export const SCREENS: Screen[] = [
  { slug: "dang-nhap", title: "Đăng nhập", route: "/dang-nhap", group: "Vào app", role: "guest" },
  { slug: "nhap-ma-2fa", title: "Nhập mã xác thực hai lớp", route: "/bat-dau", group: "Vào app", role: "staff" },
  { slug: "bat-dau", title: "Bắt đầu: đổi mật khẩu, điều khoản, bật 2FA", route: "/bat-dau", group: "Vào app", role: "staff" },
  { slug: "dieu-khoan", title: "Điều khoản sử dụng", route: "/dieu-khoan", group: "Vào app", role: "guest" },
  { slug: "trang-chu-giao-vu", title: "Trang chủ Giáo vụ", route: "/", group: "Trang chủ", role: "staff" },
  { slug: "trang-chu-giao-vien", title: "Trang chủ Giáo viên", route: "/", group: "Trang chủ", role: "teacher" },
  { slug: "trang-chu-hoc-vien", title: "Trang chủ Học viên", route: "/", group: "Trang chủ", role: "student" },
  { slug: "tai-khoan", title: "Danh sách tài khoản", route: "/quan-tri/tai-khoan", group: "Quản trị", role: "owner" },
  { slug: "tao-tai-khoan", title: "Tạo tài khoản", route: "/quan-tri/tai-khoan/tao-moi", group: "Quản trị", role: "staff" },
  { slug: "hoc-vien", title: "Danh sách học viên", route: "/quan-tri/hoc-vien", group: "Quản trị", role: "staff" },
  { slug: "ho-so-hoc-vien", title: "Hồ sơ học viên", route: "/quan-tri/hoc-vien/[id]", group: "Quản trị", role: "staff" },
  { slug: "sua-hoc-vien", title: "Sửa hồ sơ học viên", route: "/quan-tri/hoc-vien/[id]/sua", group: "Quản trị", role: "staff" },
  { slug: "giao-vien", title: "Danh sách giáo viên", route: "/quan-tri/giao-vien", group: "Quản trị", role: "owner" },
  { slug: "ho-so-giao-vien", title: "Hồ sơ giáo viên", route: "/quan-tri/giao-vien/[id]", group: "Quản trị", role: "owner" },
  { slug: "sua-giao-vien", title: "Sửa hồ sơ giáo viên", route: "/quan-tri/giao-vien/[id]/sua", group: "Quản trị", role: "owner" },
  { slug: "dong-y-phu-huynh", title: "Đồng ý của phụ huynh", route: "/quan-tri/dong-y-phu-huynh", group: "Quản trị", role: "staff" },
  { slug: "he-thong", title: "Tình trạng hệ thống", route: "/quan-tri/he-thong", group: "Quản trị", role: "owner" },
  { slug: "toi", title: "Trang Tôi", route: "/tai-khoan", group: "Cá nhân", role: "student" },
  { slug: "bao-mat", title: "Bảo mật tài khoản", route: "/tai-khoan/bao-mat", group: "Cá nhân", role: "owner" },
  { slug: "ho-so-cua-toi", title: "Hồ sơ giáo viên của tôi", route: "/tai-khoan/ho-so-giao-vien", group: "Cá nhân", role: "teacher" },
  { slug: "khong-tim-thay", title: "Không tìm thấy trang (404)", route: "*", group: "Khác", role: "guest" },
  { slug: "thoi-khoa-bieu", title: "Thời khóa biểu tuần", route: "G2-05", group: "Chưa có code · Lịch và điểm danh", role: "staff" },
  { slug: "diem-danh", title: "Điểm danh buổi học", route: "G2-06", group: "Chưa có code · Lịch và điểm danh", role: "teacher" },
  { slug: "xac-nhan-buoi", title: "Xác nhận buổi dạy", route: "G2-06", group: "Chưa có code · Lịch và điểm danh", role: "staff" },
  { slug: "ngay-nghi-le", title: "Ngày nghỉ lễ", route: "G2-19", group: "Chưa có code · Lịch và điểm danh", role: "owner" },
  { slug: "hoc-bu", title: "Chọn buổi học bù", route: "G2-20", group: "Chưa có code · Lịch và điểm danh", role: "student" },
  { slug: "cai-dat-hoc-phi", title: "Cài đặt học phí", route: "G2-12", group: "Chưa có code · Học phí", role: "owner" },
  { slug: "hoc-phi-cua-toi", title: "Học phí của tôi", route: "G2-10", group: "Chưa có code · Học phí", role: "student" },
  { slug: "thanh-toan", title: "Thanh toán chuyển khoản", route: "G2-15", group: "Chưa có code · Học phí", role: "student" },
  { slug: "giao-dich", title: "Giao dịch và đối soát", route: "G2-18", group: "Chưa có code · Học phí", role: "staff" },
  { slug: "chuyen-lop", title: "Chuyển lớp và bảo lưu", route: "G2-21", group: "Chưa có code · Học phí", role: "staff" },
  { slug: "tai-lieu", title: "Tài liệu lớp", route: "G2-08", group: "Chưa có code · Vận hành", role: "teacher" },
  { slug: "duyet-anh", title: "Duyệt ảnh đại diện", route: "G2-09", group: "Chưa có code · Vận hành", role: "staff" },
  { slug: "thong-bao", title: "Thông báo", route: "G2-13", group: "Chưa có code · Vận hành", role: "student" },
  { slug: "nhap-du-lieu", title: "Nhập dữ liệu từ Excel", route: "G2-22", group: "Chưa có code · Vận hành", role: "owner" },
  { slug: "tin-nhan", title: "Tin nhắn", route: "G3-14", group: "Chưa có code · Giai đoạn sau", role: "teacher" },
  { slug: "tin-gan-co", title: "Tin bị gắn cờ", route: "G3-12", group: "Chưa có code · Giai đoạn sau", role: "owner" },
  { slug: "phong-hoc", title: "Phòng học trực tuyến", route: "G4-02", group: "Chưa có code · Giai đoạn sau", role: "teacher" },
  { slug: "nhap-diem", title: "Nhập điểm và nhận xét", route: "G6-01", group: "Chưa có code · Giai đoạn sau", role: "teacher" },
  { slug: "bang-luong", title: "Bảng lương tháng", route: "G6-02", group: "Chưa có code · Giai đoạn sau", role: "owner" },
  { slug: "bao-cao", title: "Báo cáo", route: "G6-03", group: "Chưa có code · Giai đoạn sau", role: "owner" },
  { slug: "gui-thong-bao", title: "Gửi thông báo", route: "G6-05", group: "Chưa có code · Giai đoạn sau", role: "staff" },
];
