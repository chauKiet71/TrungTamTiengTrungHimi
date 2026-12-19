/**
 * [VI] Dữ liệu mẫu trang chủ Chủ trung tâm. Hôm nay cố định Thứ Bảy 19/12/2026 để ảnh chụp giống nhau. Tên người là tên giả.
 * [EN] Sample data for the owner home. Today is fixed to Saturday 19/12/2026 so screenshots match. All names are fictional.
 */

/** [VI] 2250000 → "2.250.000đ". [EN] Vietnamese currency format. */
export function vnd(n: number): string {
  return n.toLocaleString("vi-VN") + "đ";
}

/** [VI] 186400000 → "186,4 tr". [EN] Short million format. */
export function trieu(n: number): string {
  return (n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tr";
}

export const today = { label: "Thứ Bảy, 19/12/2026", short: "19/12", month: "tháng 12" };

export const me = { name: "Phạm Thu Hoa", firstName: "Hoa", initials: "TH" };

export const kpis = {
  revenue: 186_400_000,
  revenueDelta: "+12% so với tháng 11",
  revenueTrend: [142, 151, 173, 168, 166, 186],
  debt: 24_750_000,
  debtStudents: 9,
  debtOverdue: 3,
  activeStudents: 168,
  studentsDelta: "+7 HV mới tháng này",
  studentsTrend: [141, 148, 152, 157, 161, 168],
  attendance: 91,
  attendanceTrend: [88, 90, 89, 92, 90, 91],
};

export const revenueMonths = [
  { m: "T7", v: 142 },
  { m: "T8", v: 151 },
  { m: "T9", v: 173 },
  { m: "T10", v: 168 },
  { m: "T11", v: 166 },
  { m: "T12", v: 186 },
];

export type ApprovalKind = "Giảm giá vượt mức" | "Hoàn tiền" | "Xóa khoản thu";

export type Approval = {
  id: string;
  kind: ApprovalKind;
  who: string;
  code: string;
  cls: string;
  amount: number;
  detail: string;
  facts: { k: string; v: string }[];
  by: string;
  when: string;
};

export const approvals: Approval[] = [
  {
    id: "ap1",
    kind: "Hoàn tiền",
    who: "Đỗ Quang Huy",
    code: "HV0112",
    cls: "Giao tiếp 2 · K05",
    amount: 1_800_000,
    detail: "Nghỉ giữa khóa vì chuyển công tác. Đã học 6/24 buổi.",
    facts: [
      { k: "Đã đóng", v: "7.200.000đ" },
      { k: "Đã học", v: "6/24 buổi" },
      { k: "Công thức", v: "18 buổi × 100.000đ − phí hủy 0%" },
      { k: "Hoàn về", v: "Chuyển khoản, TK của HV" },
    ],
    by: "Giáo vụ Trần Lan",
    when: "09:12",
  },
  {
    id: "ap2",
    kind: "Giảm giá vượt mức",
    who: "Nguyễn Minh Anh",
    code: "HV0087",
    cls: "HSK3 · K12",
    amount: 900_000,
    detail: "Giảm 20% vì anh chị em ruột cùng học. Mức Giáo vụ được tự áp là 10%.",
    facts: [
      { k: "Học phí gốc", v: "4.500.000đ" },
      { k: "Đề xuất giảm", v: "20% (900.000đ)" },
      { k: "Mức tự áp tối đa", v: "10%" },
      { k: "Anh/chị em", v: "Nguyễn Minh Khoa · HSK2 · K09" },
    ],
    by: "Giáo vụ Trần Lan",
    when: "08:40",
  },
  {
    id: "ap3",
    kind: "Xóa khoản thu",
    who: "Vũ Thảo My",
    code: "HV0154",
    cls: "HSK1 · K20",
    amount: 3_200_000,
    detail: "Khoản thu tạo trùng khi nhập Excel lô NK-0412.",
    facts: [
      { k: "Khoản bị trùng", v: "KT-2291 và KT-2307" },
      { k: "Đã thu", v: "0đ trên khoản cần xóa" },
      { k: "Lô nhập", v: "NK-0412 · 16/12" },
    ],
    by: "Giáo vụ Lê Hằng",
    when: "Hôm qua",
  },
];

export type HealthTone = "ok" | "warn" | "bad";

export const system: { label: string; value: string; tone: HealthTone }[] = [
  { label: "Sao lưu đêm qua", value: "Thành công lúc 02:34", tone: "ok" },
  { label: "Ổ đĩa", value: "64% đã dùng", tone: "ok" },
  { label: "Bộ nhớ và CPU", value: "RAM 58%, CPU 22%", tone: "ok" },
  { label: "Hàng đợi việc nền", value: "0 việc tồn", tone: "ok" },
  { label: "Thanh toán SePay", value: "Nhận giao dịch 2 giờ trước", tone: "ok" },
  { label: "Hóa đơn điện tử", value: "1 hóa đơn lỗi phát hành (3 giờ)", tone: "warn" },
  { label: "Chứng chỉ HTTPS", value: "Còn 62 ngày", tone: "ok" },
  { label: "Nhật ký hệ thống", value: "Đã tạo sẵn tới 15/02/2027", tone: "ok" },
];

export const flagged = [
  {
    id: "f1",
    from: "Lý Gia Hân",
    fromRole: "HV",
    to: "Thầy Trần Văn Nam",
    when: "10:05",
    text: "thầy ơi kết bạn zalo em nhé, số em là không chín ●●● ●●● ●●●",
    flag: "Số điện thoại viết bằng chữ",
  },
  {
    id: "f2",
    from: "Phan Đức Long",
    fromRole: "HV",
    to: "Nhóm HSK2 · K09",
    when: "Hôm qua",
    text: "ai cần tài liệu thì ib mình qua ●●●●●●●● nha",
    flag: "ID liên lạc ngoài",
  },
];

export const classes = [
  { name: "HSK3 · K12", teacher: "Cô Lưu Mai", students: 18, max: 20, attendance: 94 },
  { name: "Giao tiếp 2 · K05", teacher: "Thầy Trần Văn Nam", students: 14, max: 16, attendance: 89 },
  { name: "HSK1 · K20", teacher: "Cô Hà Linh", students: 20, max: 20, attendance: 96 },
  { name: "Thiếu nhi · K03", teacher: "Cô Lưu Mai", students: 11, max: 15, attendance: 78 },
  { name: "HSK2 · K09", teacher: "Thầy Chu Bình", students: 16, max: 18, attendance: 91 },
];

/** [VI] Việc nhỏ khác ngoài duyệt tiền (đã có ở G1). [EN] Other small items besides money approvals (exist since G1). */
export const otherWork = {
  consentWaiting: 2,
  lockedAdmin: { name: "Giáo vụ Lê Hằng", user: "giaovu.hang", when: "08:15" },
  overdue: [
    { who: "Trịnh Bảo Ngọc", cls: "HSK2 · K09", amount: 2_250_000, days: 12 },
    { who: "Mạc Tuấn Kiệt", cls: "Giao tiếp 2 · K05", amount: 1_800_000, days: 6 },
    { who: "Đặng Thu Trang", cls: "HSK1 · K20", amount: 1_600_000, days: 3 },
  ],
};

export const todaySessions = { total: 9, running: 2, done: 4, unconfirmed: 3 };

export const nav = [
  { key: "home", label: "Trang chủ" },
  { key: "classes", label: "Lớp & lịch" },
  { key: "students", label: "Học viên" },
  { key: "teachers", label: "Giáo viên" },
  { key: "tuition", label: "Học phí" },
  { key: "chat", label: "Tin nhắn" },
  { key: "reports", label: "Báo cáo" },
  { key: "accounts", label: "Tài khoản" },
  { key: "system", label: "Hệ thống" },
] as const;

export type NavKey = (typeof nav)[number]["key"];

/** [VI] 4 phiên bản của bản mẫu. [EN] The 4 prototype versions. */
export const VERSIONS = [
  { n: 1, name: "Trắng sáng", hint: "Nền trắng, thẻ bo tròn, linh vật chào. Bám sát trang ứng dụng trong cẩm nang." },
  { n: 2, name: "Bảng điều hành", hint: "Thanh bên đen mascot, dày số liệu, duyệt trong bảng. Hợp máy tính." },
  { n: 3, name: "Hộp việc", hint: "Mọi việc gom một danh sách, chi tiết và nút duyệt ở khung phải." },
  { n: 4, name: "Bento vui", hint: "Ô to nhỏ xen kẽ, dải khăn đỏ cam, số to. Đậm chất thương hiệu nhất." },
] as const;
