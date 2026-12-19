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
];
