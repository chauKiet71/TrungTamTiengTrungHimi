/**
 * [VI] Menu điều hướng theo vai trò, một chỗ duy nhất: thanh bên (máy tính) và thanh dưới đáy (điện thoại) cùng đọc từ
 *      đây, ô tìm kiếm `Ctrl+K` cũng lấy danh sách "Đi tới" từ đây. Chỉ ghi trang đã có thật; task sau thêm trang nào
 *      thì thêm một dòng vào đây (G2-05 thêm "Lịch học"/"Lịch dạy"). Thanh dưới đáy hiện tối đa 5 nút; thừa thì gom vào
 *      "Thêm", nhưng "Tôi" (mục cuối) luôn hiện (G2-02).
 * [EN] Role-based navigation in one place: the sidebar (desktop) and bottom bar (phones) both read from here, and the
 *      `Ctrl+K` search takes its "Go to" list from here too. Only pages that exist are listed; a later task adds one
 *      line here for each new page (G2-05 added "Timetable"). The bottom bar shows at most 5 buttons; extra
 *      items go under "More", but "Me" (the last item) always stays visible (G2-02).
 * @req 10, 7
 * @see implementation-plan 2A.1, 2A.2
 */
import { isAdminRole, type Role } from "@ttt/shared";
import type { CommandItem } from "@ttt/ui";
import {
  Activity,
  ArrowLeftRight,
  Banknote,
  Bell,
  BellPlus,
  BookMarked,
  CalendarDays,
  CalendarHeart,
  CalendarOff,
  CalendarPlus,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FileSignature,
  FileText,
  GraduationCap,
  History,
  Home,
  ImageIcon,
  Library,
  type LucideIcon,
  Monitor,
  Moon,
  Presentation,
  Scale,
  School,
  Settings,
  ShieldCheck,
  Sun,
  UserPlus,
  Megaphone,
  UserRound,
  Users,
  Wallet,
  MessageCircle,
  ShieldAlert,
  UsersRound,
} from "lucide-react";

/** [VI] Một mục menu. / [EN] One menu item. */
export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** [VI] Số mục tối đa trên thanh dưới đáy. / [EN] Maximum items on the bottom bar. */
export const BOTTOM_NAV_MAX = 5;

const ME: NavItem = { href: "/tai-khoan", label: "Tôi", icon: UserRound };

// [VI] Menu admin (Chủ TT, Giáo vụ). Quyền thật vẫn kiểm ở từng trang (ma trận mục 7). G2-01 thêm "Học viên"; trang
//      "Đồng ý phụ huynh" chuyển thành lối tắt (thẻ việc ở trang chủ, nút trong trang Học viên, lệnh `Ctrl+K`) để
//      menu Chủ TT vẫn vừa 5 mục.
// [EN] Admin menu; each page still checks permissions (section 7 matrix). G2-01 adds "Students"; the parental consent
//      page becomes a shortcut (home task card, a button on the Students page, a `Ctrl+K` command) so the owner menu
//      still fits 5 items.
// [VI] G2-02 thêm "Giáo viên". G2-03 thêm "Lớp học" ngay sau Trang chủ (việc hằng ngày của Giáo vụ); trên điện thoại
//      "Giáo viên" và "Tài khoản" vào "Thêm".
// [EN] G2-02 adds "Teachers". G2-03 adds "Classes" right after Home (staff use it daily); on phones "Teachers" and
//      "Accounts" go under "More".
// [VI] G2-07 thêm "Học phí" sau "Học viên" (công nợ, thu tiền, duyệt giảm giá/hủy). / [EN] G2-07 adds "Tuition" after
//      "Students" (debts, cash, discount/void approvals).
const ADMIN_NAV: readonly NavItem[] = [
  { href: "/", label: "Trang chủ", icon: Home },
  { href: "/quan-tri/lop-hoc", label: "Lớp học", icon: School },
  { href: "/lich-hoc", label: "Lịch học", icon: CalendarDays },
  { href: "/quan-tri/hoc-vien", label: "Học viên", icon: GraduationCap },
  { href: "/quan-tri/hoc-phi", label: "Học phí", icon: Wallet },
  // [VI] G2B-01: "Tuyển sinh" (lead đang tư vấn); trên điện thoại nằm trong "Thêm".
  // [EN] G2B-01: "Enrolment" (leads being counselled); on phones it sits under "More".
  { href: "/quan-tri/tuyen-sinh", label: "Tuyển sinh", icon: Megaphone },
  { href: "/quan-tri/giao-vien", label: "Giáo viên", icon: Presentation },
  { href: "/quan-tri/tai-khoan", label: "Tài khoản", icon: Users },
  ME,
];

// [VI] Chủ TT có thêm "Lương" (G6-02) và "Hệ thống" (G1-15, chỉ Chủ TT xem). Trên điện thoại các mục cuối
//      vào "Thêm".
// [EN] Owners also get "Pay" (G6-02) and "System" (G1-15, owner only). On phones the last items go under
//      "More".
const OWNER_NAV: readonly NavItem[] = [
  ...ADMIN_NAV.slice(0, -1),
  // [VI] G6-02: "Lương" giáo viên theo tháng (chốt, mở lại). / [EN] G6-02: monthly teacher "Pay" (close, reopen).
  { href: "/quan-tri/luong", label: "Lương", icon: Banknote },
  { href: "/quan-tri/he-thong", label: "Hệ thống", icon: Activity },
  ME,
];

// [VI] G2-03: GV và HV có "Lớp của tôi". / [EN] G2-03: teachers and students get "My classes".
const MY_CLASSES: NavItem = { href: "/lop-cua-toi", label: "Lớp của tôi", icon: School };
// [VI] G2-08: GV có "Tài liệu" (tải lên cho lớp, vừa 5 nút). HV vào tài liệu từ "Lớp của tôi" hoặc `Ctrl+K` vì thanh
//      dưới đáy của HV đã đủ 5 nút.
// [EN] G2-08: teachers get "Materials" (uploads for their classes, still 5 buttons). Students reach materials from
//      "My classes" or `Ctrl+K` because their bottom bar is already full.
const MATERIALS: NavItem = { href: "/tai-lieu", label: "Tài liệu", icon: Library };
const TEACHER_NAV: readonly NavItem[] = [
  { href: "/", label: "Hôm nay", icon: Home },
  { href: "/lich-hoc", label: "Lịch dạy", icon: CalendarDays },
  MY_CLASSES,
  MATERIALS,
  ME,
];
// [VI] G2-07: HV có "Học phí" (vẫn vừa 5 nút dưới đáy). / [EN] G2-07: students get "Tuition" (still 5 bottom buttons).
const STUDENT_NAV: readonly NavItem[] = [
  { href: "/", label: "Trang chủ", icon: Home },
  { href: "/lich-hoc", label: "Lịch học", icon: CalendarDays },
  MY_CLASSES,
  { href: "/hoc-phi", label: "Học phí", icon: Wallet },
  ME,
];

/**
 * [VI] Menu của một người theo vai trò. Người nhiều vai trò lấy menu của vai trò cao nhất (Chủ TT > Giáo vụ > GV > HV).
 * [EN] A person's menu by role. Someone with several roles gets the highest role's menu (owner > staff > teacher > student).
 * @req 10, 7
 */
export function navFor(roles: readonly Role[]): readonly NavItem[] {
  if (roles.includes("OWNER")) return OWNER_NAV;
  if (roles.some(isAdminRole)) return ADMIN_NAV;
  if (roles.includes("TEACHER")) return TEACHER_NAV;
  return STUDENT_NAV;
}

/**
 * [VI] Mục có đang được mở không: trang chủ phải khớp đúng "/", mục khác khớp cả trang con ("/tai-khoan/bao-mat" thuộc
 *      "Tôi"), nhưng không khớp nửa chừng ("/tai-khoan-x" không thuộc "/tai-khoan").
 * [EN] Whether an item is the current one: home must match "/" exactly, others also match sub-pages
 *      ("/tai-khoan/bao-mat" belongs to "Tôi") but never a partial segment ("/tai-khoan-x" is not "/tai-khoan").
 * @req 10
 */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * [VI] Chia menu cho thanh dưới đáy: vừa thì hiện hết. Quá 5 mục thì hiện 3 mục đầu, nút "Thêm" chứa các mục giữa, và
 *      mục cuối ("Tôi") vẫn ở cuối thanh để luôn tìm thấy đăng xuất, bảo mật (G2-02).
 * [EN] Splits the menu for the bottom bar: show all when it fits. Over 5 items show the first 3, a "More" button with
 *      the middle items, and the last item ("Me") stays at the end so sign-out and security are always one tap away
 *      (G2-02).
 * @req 10
 */
export function splitForBottomNav(items: readonly NavItem[]): {
  shown: NavItem[];
  more: NavItem[];
  last: NavItem | null;
} {
  if (items.length <= BOTTOM_NAV_MAX) return { shown: [...items], more: [], last: null };
  const lastItem = items.at(-1) ?? null;
  return {
    shown: items.slice(0, BOTTOM_NAV_MAX - 2),
    more: items.slice(BOTTOM_NAV_MAX - 2, -1),
    last: lastItem,
  };
}

/** [VI] Mã lệnh đổi giao diện trong ô tìm kiếm. / [EN] Theme command ids in the search box. */
export const THEME_COMMANDS = {
  "theme:light": "light",
  "theme:dark": "dark",
  "theme:system": "system",
} as const;

/**
 * [VI] Lệnh có sẵn trong ô `Ctrl+K`: đi tới các trang trong menu, việc hay làm, đổi giao diện.
 * [EN] Built-in `Ctrl+K` commands: go to the menu pages, common actions, switch theme.
 * @req 10
 */
export function commandsFor(roles: readonly Role[]): CommandItem[] {
  const goTo = navFor(roles).map<CommandItem>((item) => ({
    id: `nav:${item.href}`,
    label: item.href === "/tai-khoan" ? "Tài khoản của tôi" : item.label,
    group: "Đi tới",
    icon: item.icon,
    href: item.href,
    keywords: item.href === "/" ? "trang chu hom nay" : item.href.replaceAll("-", " "),
  }));
  const actions: CommandItem[] = [
    ...(roles.some(isAdminRole)
      ? [
          {
            id: "action:create-account",
            label: "Tạo tài khoản",
            group: "Thao tác",
            icon: UserPlus,
            href: "/quan-tri/tai-khoan/tao-moi",
            keywords: "them nguoi dung hoc vien giao vien moi",
          },
          {
            id: "action:create-class",
            label: "Tạo lớp",
            group: "Thao tác",
            icon: CalendarPlus,
            href: "/quan-tri/lop-hoc/tao-moi",
            keywords: "mo lop moi tuyen sinh xep lop",
          },
          {
            id: "action:courses",
            label: "Khóa học",
            group: "Thao tác",
            icon: BookMarked,
            href: "/quan-tri/khoa-hoc",
            keywords: "khoa hoc hsk so buoi hoc phi",
          },
          {
            id: "action:create-teacher",
            label: "Thêm giáo viên",
            group: "Thao tác",
            icon: Presentation,
            href: "/quan-tri/tai-khoan/tao-moi?vai-tro=giao-vien",
            keywords: "tao tai khoan giao vien gv moi ho so",
          },
          {
            id: "action:confirm-sessions",
            label: "Xác nhận buổi dạy",
            group: "Thao tác",
            icon: ClipboardCheck,
            href: "/quan-tri/xac-nhan-buoi",
            keywords: "xac nhan buoi day diem danh luong giao vien",
          },
          {
            // [VI] G2-19: lịch nghỉ lễ, dời buổi rơi vào ngày nghỉ. / [EN] G2-19: days off, moving sessions on them.
            id: "action:holidays",
            label: "Ngày nghỉ lễ",
            group: "Thao tác",
            icon: CalendarOff,
            href: "/quan-tri/ngay-nghi",
            keywords: "ngay nghi le tet gio to am lich doi buoi hoc nghi rieng",
          },
          {
            // [VI] G2-20: xếp học bù cho HV vắng có phép. / [EN] G2-20: make-ups for excused absences.
            id: "action:makeups",
            label: "Học bù",
            group: "Thao tác",
            icon: CalendarHeart,
            href: "/quan-tri/hoc-bu",
            keywords: "hoc bu xep bu vang co phep buoi bu lop khac cung bai",
          },
          {
            // [VI] G2-21: chuyển lớp, bảo lưu, hoàn phí. / [EN] G2-21: transfers, reservations, refunds.
            id: "action:academic-desk",
            label: "Học vụ: hoàn phí, bảo lưu, chuyển lớp",
            group: "Thao tác",
            icon: ArrowLeftRight,
            href: "/quan-tri/hoc-vu",
            keywords:
              "hoc vu chuyen lop bao luu quay lai nghi hoc hoan phi hoan tien so du phieu hoan",
          },
          {
            // [VI] G2-22: nhập dữ liệu cũ từ Excel. / [EN] G2-22: importing legacy data from Excel.
            id: "action:imports",
            label: "Nhập dữ liệu từ Excel",
            group: "Thao tác",
            icon: FileSpreadsheet,
            href: "/quan-tri/nhap-du-lieu",
            keywords:
              "nhap du lieu excel xlsx file mau hoc vien giao vien khoa hoc lop ghi danh cong no dau ky lead",
          },
          {
            // [VI] G2B-01: ghi người vừa hỏi khóa học. / [EN] G2B-01: record someone who just asked about a course.
            id: "action:new-lead",
            label: "Thêm lead tuyển sinh",
            group: "Thao tác",
            icon: Megaphone,
            href: "/quan-tri/tuyen-sinh/moi",
            keywords: "them lead tuyen sinh tu van khach hoi khoa hoc hoc thu dang ky moi",
          },
          {
            id: "action:enrolment-report",
            label: "Báo cáo tuyển sinh",
            group: "Thao tác",
            icon: ChartColumn,
            href: "/quan-tri/tuyen-sinh/bao-cao",
            keywords: "bao cao tuyen sinh ty le chuyen doi nguon lead ly do khong dang ky thong ke",
          },
          {
            id: "action:academic-policy",
            label: "Quy định học vụ",
            group: "Thao tác",
            icon: Scale,
            href: "/quan-tri/quy-dinh-hoc-vu",
            keywords: "quy dinh hoc vu so buoi hoc bu bao luu phi huy hoan hoc phi",
          },
          {
            id: "action:tuition-approvals",
            label: "Duyệt giảm giá, hủy khoản thu",
            group: "Thao tác",
            icon: Wallet,
            href: "/quan-tri/hoc-phi?tab=cho-duyet",
            keywords: "hoc phi cong no giam gia huy khoan thu cho duyet",
          },
          {
            // [VI] G2-18: giao dịch ngân hàng chưa khớp, cần xử lý. / [EN] G2-18: unmatched/needs-review transactions.
            id: "action:bank-transactions",
            label: "Giao dịch ngân hàng",
            group: "Thao tác",
            icon: Banknote,
            href: "/quan-tri/hoc-phi/giao-dich",
            keywords:
              "giao dich ngan hang chua khop can xu ly chuyen khoan thua hoan tien sepay sao ke",
          },
          {
            // [VI] G2B-07: hóa đơn điện tử (nháp, lỗi, đã phát hành). / [EN] G2B-07: e-invoices.
            id: "action:invoices",
            label: "Hóa đơn điện tử",
            group: "Thao tác",
            icon: FileText,
            href: "/quan-tri/hoa-don",
            keywords: "hoa don dien tu xuat hoa don vat phat hanh lai loi misa viettel vnpt",
          },
          {
            id: "action:reminder-history",
            label: "Lịch sử nhắc học phí",
            group: "Thao tác",
            icon: History,
            href: "/quan-tri/hoc-phi/lich-su-nhac",
            keywords: "lich su nhac hoc phi da nhac ai luc nao",
          },
          {
            id: "action:parental-consent",
            label: "Đồng ý phụ huynh",
            group: "Thao tác",
            icon: FileSignature,
            href: "/quan-tri/dong-y-phu-huynh",
            keywords: "dong y phu huynh duoi 18 tuoi phieu giay ma sms",
          },
          {
            // [VI] G2-09: hàng đợi duyệt ảnh đại diện. / [EN] G2-09: avatar review queue.
            id: "action:photo-review",
            label: "Duyệt ảnh đại diện",
            group: "Thao tác",
            icon: ImageIcon,
            href: "/quan-tri/duyet-anh",
            keywords: "duyet anh dai dien avatar hinh tu choi",
          },
          {
            // [VI] G6-05: gửi thông báo cho trung tâm, lớp, người. / [EN] G6-05: notify the centre, a class, a person.
            id: "action:broadcast",
            label: "Gửi thông báo",
            group: "Thao tác",
            icon: BellPlus,
            href: "/quan-tri/thong-bao",
            keywords: "gui thong bao toan trung tam lop mot nguoi tin chung",
          },
        ]
      : []),
    // [VI] G2-12: chỉ Chủ TT có trang cài đặt học phí. / [EN] G2-12: only owners have the tuition settings page.
    ...(roles.includes("OWNER")
      ? [
          {
            id: "action:tuition-settings",
            label: "Cài đặt học phí",
            group: "Thao tác",
            icon: Settings,
            href: "/quan-tri/hoc-phi/cai-dat",
            keywords: "cai dat hoc phi bang gia tai khoan ngan hang nhac han chia dot giam gia",
          },
          {
            id: "action:invoice-settings",
            label: "Cài đặt hóa đơn điện tử",
            group: "Thao tác",
            icon: Settings,
            href: "/quan-tri/hoa-don/cai-dat",
            keywords:
              "cai dat hoa don dien tu nha cung cap ma so thue ky hieu thue suat tu phat hanh",
          },
        ]
      : []),
    // [VI] G2-08: HV mở tài liệu qua lệnh này (menu HV đã đủ 5 nút). / [EN] G2-08: students open materials from here.
    ...(roles.length > 0 && !roles.some(isAdminRole) && !roles.includes("TEACHER")
      ? [
          {
            id: "action:materials",
            label: "Tài liệu",
            group: "Đi tới",
            icon: MATERIALS.icon,
            href: MATERIALS.href,
            keywords: "tai lieu bai giang bai tap file nghe tai ve",
          },
        ]
      : []),
    // [VI] G2-13: mọi vai trò mở danh sách thông báo (chuông ở thanh trên). / [EN] G2-13: every role opens notifications.
    ...(roles.length > 0
      ? [
          {
            id: "action:notifications",
            label: "Thông báo",
            group: "Đi tới",
            icon: Bell,
            href: "/thong-bao",
            keywords: "thong bao chuong nhac hoc phi tin moi da doc",
          },
        ]
      : []),
    // [VI] G3-14: mọi vai trò mở Tin nhắn (nút ở thanh trên). / [EN] G3-14: every role opens Messages (top-bar button).
    ...(roles.length > 0
      ? [
          {
            id: "action:messages",
            label: "Tin nhắn",
            group: "Đi tới",
            icon: MessageCircle,
            href: "/tin-nhan",
            keywords: "tin nhan chat nhom lop hop thu trung tam nhan tin",
          },
        ]
      : []),
    // [VI] G3-14: GV/HV có trang Bạn bè. / [EN] G3-14: teachers/students have a Friends page.
    ...(roles.length > 0 && !roles.some(isAdminRole)
      ? [
          {
            id: "action:friends",
            label: "Bạn bè",
            group: "Đi tới",
            icon: UsersRound,
            href: "/ban-be",
            keywords: "ban be ket ban loi moi chan nguoi cung lop",
          },
        ]
      : []),
    // [VI] G6-01: GV chấm điểm, HV xem điểm của mình. / [EN] G6-01: teachers grade, students see their own grades.
    ...(roles.length > 0 && !roles.some(isAdminRole)
      ? [
          {
            id: "action:grades",
            label: roles.includes("TEACHER") ? "Chấm điểm" : "Điểm của tôi",
            group: "Đi tới",
            icon: ClipboardList,
            href: "/diem",
            keywords: "diem so nhan xet bai kiem tra thi thu hsk giua ky cuoi ky bang diem",
          },
        ]
      : []),
    // [VI] G6-02: GV xem lương theo tháng của mình. / [EN] G6-02: teachers see their own monthly pay.
    ...(roles.includes("TEACHER")
      ? [
          {
            id: "action:my-pay",
            label: "Lương của tôi",
            group: "Đi tới",
            icon: Banknote,
            href: "/tai-khoan/luong",
            keywords: "luong thu nhap buoi day da xac nhan chot luong thang",
          },
        ]
      : []),
    // [VI] G3-14: Chủ TT giám sát chat và quan hệ bạn bè. / [EN] G3-14: the owner oversees chats and friendships.
    ...(roles.includes("OWNER")
      ? [
          {
            id: "action:chat-oversight",
            label: "Giám sát chat",
            group: "Thao tác",
            icon: ShieldAlert,
            href: "/quan-tri/giam-sat-chat",
            keywords: "giam sat chat tin bi gan co vi pham khoa chat thu hoi ban goc",
          },
          {
            id: "action:friendship-admin",
            label: "Quan hệ bạn bè",
            group: "Thao tác",
            icon: UsersRound,
            href: "/quan-tri/ban-be",
            keywords: "quan he ban be huy ket ban nguong tuoi gv hv nho tuoi",
          },
        ]
      : []),
    {
      id: "action:security",
      label: "Bảo mật tài khoản",
      group: "Thao tác",
      icon: ShieldCheck,
      href: "/tai-khoan/bao-mat",
      keywords: "ma du phong 2fa xac thuc hai lop",
    },
  ];
  const theme: CommandItem[] = [
    {
      id: "theme:light",
      label: "Giao diện sáng",
      group: "Giao diện",
      icon: Sun,
      keywords: "che do nen sang",
    },
    {
      id: "theme:dark",
      label: "Giao diện tối",
      group: "Giao diện",
      icon: Moon,
      keywords: "che do nen toi dark",
    },
    {
      id: "theme:system",
      label: "Giao diện theo máy",
      group: "Giao diện",
      icon: Monitor,
      keywords: "che do he thong tu dong",
    },
  ];
  return [...goTo, ...actions, ...theme];
}
