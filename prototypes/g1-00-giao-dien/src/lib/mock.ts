/**
 * [VI] Dữ liệu mẫu cho bản mẫu G1-00. Ngày "hôm nay" cố định là Thứ Năm 17/12/2026 để mọi ảnh chụp giống nhau.
 *      Tên người là tên giả. Không có kết nối cơ sở dữ liệu hay API.
 * [EN] Sample data for the G1-00 prototype. "Today" is fixed to Thursday 17/12/2026 so every screenshot matches.
 *      All names are fictional. No database or API connection.
 * @req 2A.2
 */

/**
 * [VI] Định dạng tiền Việt: 2250000 → "2.250.000đ".
 * [EN] Vietnamese currency format: 2250000 → "2.250.000đ".
 */
export function vnd(n: number): string {
  return n.toLocaleString("vi-VN") + "đ";
}

/**
 * [VI] Danh sách vai trò dùng được cả ở server và client (file này không có "use client").
 * [EN] Role list usable on both server and client (this file has no "use client").
 */
export const ROLE_LABELS = {
  "chu-trung-tam": "Chủ trung tâm",
  "giao-vu": "Giáo vụ",
  "giao-vien": "Giáo viên",
  "hoc-vien": "Học viên",
} as const;

export const today ={ label: "Thứ Năm, 17/12/2026", short: "17/12" };

export const owner = {
  name: "Phạm Thu Hoa",
  firstName: "Hoa",
  kpis: {
    revenue: 186_400_000,
    revenueDelta: "+12% so với tháng 11",
    debt: 24_750_000,
    debtStudents: 9,
    activeStudents: 168,
    studentsDelta: "+7 HV mới tháng này",
    attendance: 91,
  },
  // [VI] Doanh thu 6 tháng (triệu đồng). [EN] Revenue for 6 months (million VND).
  revenueMonths: [
    { m: "T7", v: 142 },
    { m: "T8", v: 151 },
    { m: "T9", v: 173 },
    { m: "T10", v: 168 },
    { m: "T11", v: 166 },
    { m: "T12", v: 186 },
  ],
  system: [
    { label: "Sao lưu đêm qua", value: "Thành công lúc 02:14", tone: "success" as const },
    { label: "Ổ đĩa", value: "64% đã dùng", tone: "success" as const },
    { label: "Thanh toán SePay", value: "Nhận giao dịch 2 giờ trước", tone: "success" as const },
    { label: "Nhắc học phí", value: "Đã chạy lúc 08:00", tone: "success" as const },
    { label: "Hóa đơn điện tử", value: "1 hóa đơn lỗi phát hành (3 giờ)", tone: "warning" as const },
    { label: "Chứng chỉ HTTPS", value: "Còn 62 ngày", tone: "success" as const },
  ],
  approvals: [
    {
      id: "ap1",
      kind: "Giảm giá vượt mức",
      who: "Nguyễn Minh Anh",
      cls: "HSK3 · K12",
      amount: 900_000,
      detail: "Giảm 20% (mức Giáo vụ được tự áp: 10%). Lý do: anh chị em ruột cùng học.",
      by: "Giáo vụ Trần Lan",
      when: "09:12",
    },
    {
      id: "ap2",
      kind: "Hoàn tiền",
      who: "Đỗ Quang Huy",
      cls: "Giao tiếp 2 · K05",
      amount: 1_800_000,
      detail: "Nghỉ giữa khóa, đã học 6/24 buổi. Gợi ý theo công thức: 1.800.000đ (phí hủy 0%).",
      by: "Giáo vụ Trần Lan",
      when: "Hôm qua",
    },
    {
      id: "ap3",
      kind: "Xóa khoản thu",
      who: "Vũ Thảo My",
      cls: "HSK1 · K20",
      amount: 3_200_000,
      detail: "Khoản thu tạo trùng khi nhập Excel lô #NK-0412.",
      by: "Giáo vụ Lê Hằng",
      when: "Hôm qua",
    },
  ],
  flagged: [
    { id: "f1", from: "GV Lý Văn Đức", to: "Nhóm HSK4 · K08", text: "Em nào cần tài liệu thì nhắn 098********21 nhé", flag: "Đã che SĐT", when: "10:41" },
    { id: "f2", from: "HV Hoàng Gia Bảo", to: "Chat 1-1", text: "zalo: ba******** add mình", flag: "Đã che ID", when: "Hôm qua" },
  ],
  classes: [
    { name: "HSK3 · K12", students: 18, max: 20, attendance: 94 },
    { name: "HSK4 · K08", students: 15, max: 18, attendance: 89 },
    { name: "Giao tiếp 2 · K05", students: 12, max: 16, attendance: 82 },
    { name: "HSK1 · K20", students: 20, max: 20, attendance: 96 },
    { name: "HSK2 · K15", students: 9, max: 16, attendance: 78 },
  ],
};

export const staff = {
  name: "Trần Thị Lan",
  firstName: "Lan",
  toConfirm: [
    { id: "s1", cls: "HSK4 · K08", teacher: "Lý Văn Đức", time: "Thứ Tư 16/12 · 18:00–19:30", present: "14/15", online: true, log: "Log cuộc gọi khớp 14 HV" },
    { id: "s2", cls: "HSK1 · K20", teacher: "Mai Ngọc Trâm", time: "Thứ Tư 16/12 · 19:45–21:15", present: "19/20", online: false, log: "Học tại phòng 102" },
    { id: "s3", cls: "Giao tiếp 2 · K05", teacher: "Chen Wei", time: "Thứ Ba 15/12 · 18:00–19:30", present: "10/12", online: true, log: "Log có 11 người vào, GV ghi 10" },
  ],
  unmatched: [
    {
      id: "u1",
      amount: 2_250_000,
      content: "CK HOC PHI MINH ANH",
      time: "08:47 hôm nay",
      suggest: { who: "Nguyễn Minh Anh", cls: "HSK3 · K12 · đợt 2", match: 92 },
    },
    {
      id: "u2",
      amount: 1_500_000,
      content: "HP7K3Q9 chuyen tien",
      time: "Hôm qua 21:03",
      suggest: { who: "Phan Bảo Ngọc", cls: "HSK2 · K15 · đợt 1", match: 78 },
    },
  ],
  overdue: [
    { id: "o1", who: "Lâm Tuấn Kiệt", cls: "HSK4 · K08 · đợt 2", amount: 2_400_000, days: 6 },
    { id: "o2", who: "Bùi Khánh Linh", cls: "HSK1 · K20 · đợt 1", amount: 1_600_000, days: 3 },
    { id: "o3", who: "Ngô Đức Thịnh", cls: "Giao tiếp 2 · K05 · đợt 2", amount: 2_100_000, days: 1 },
  ],
  leads: [
    { id: "l1", time: "10:30", who: "Đặng Thu Trang", what: "Gọi lại tư vấn HSK3", source: "Facebook" },
    { id: "l2", time: "14:00", who: "Trịnh Hoài Nam", what: "Test xếp lớp", source: "Người quen giới thiệu" },
    { id: "l3", time: "18:00", who: "Lê Thu", what: "Học thử lớp HSK3 · K12", source: "Đến trực tiếp" },
  ],
  holiday: { name: "Tết Dương lịch 01/01/2027", sessions: 3 },
  search: [
    { kind: "Học viên", label: "Nguyễn Minh Anh", sub: "HSK3 · K12 · còn nợ 2.250.000đ" },
    { kind: "Học viên", label: "Nguyễn Hải Đăng", sub: "HSK4 · K08 · đã đóng đủ" },
    { kind: "Lớp", label: "HSK3 · K12", sub: "18/20 HV · Thứ 3–5 · 18:00" },
    { kind: "Lead", label: "Nguyễn Thanh Tâm", sub: "Hẹn học thử 19/12" },
    { kind: "Giáo viên", label: "Nguyễn Văn Khoa", sub: "Dạy HSK2 · K15" },
  ],
};

export type AttendanceMark = "present" | "excused" | "absent" | "late";

export const teacher = {
  name: "Chen Wei",
  display: "Thầy Trần Vĩ (Chen Wei)",
  firstName: "Wei",
  today: [
    {
      id: "t1",
      cls: "HSK3 · K12",
      lesson: "Bài 14 · 把 字句",
      time: "18:00 – 19:30",
      place: "Online",
      online: true,
      opensAt: "17:45",
      students: 18,
      extra: [
        { who: "Trần Gia Bảo", kind: "Học bù", note: "từ lớp HSK3 · K11" },
        { who: "Lê Thu", kind: "Học thử", note: "chưa có tài khoản" },
      ],
    },
    {
      id: "t2",
      cls: "Giao tiếp 2 · K05",
      lesson: "Bài 9 · Đi khám bệnh",
      time: "19:45 – 21:15",
      place: "Phòng 201",
      online: false,
      opensAt: "",
      students: 12,
      extra: [] as { who: string; kind: string; note: string }[],
    },
  ],
  roster: [
    "Nguyễn Minh Anh", "Trần Bảo Châu", "Lê Hoàng Duy", "Phạm Ngọc Hân", "Vũ Đức Huy",
    "Đỗ Khánh Linh", "Hoàng Gia Long", "Bùi Thảo Mai", "Ngô Quang Minh", "Đặng Thu Ngân",
    "Phan Thanh Phong", "Lý Như Quỳnh", "Trịnh Minh Sơn", "Mai Phương Thảo", "Hồ Anh Tuấn",
    "Lâm Bảo Uyên", "Tạ Hải Vy", "Dương Gia Yến", "Trần Gia Bảo (học bù)", "Lê Thu (học thử)",
  ],
  messages: [
    { who: "Phạm Ngọc Hân", text: "Thầy ơi bài 14 phần 把 có bài tập thêm không ạ?", when: "16:02" },
    { who: "Vũ Đức Huy", text: "Em xin phép vào muộn 10 phút ạ", when: "15:40" },
    { who: "Giáo vụ Trần Lan", text: "Tối nay lớp có 1 bạn học thử, thầy ghi nhận xét giúp em nhé", when: "11:15" },
  ],
  week: [
    { d: "T2", n: 14, has: 1 },
    { d: "T3", n: 15, has: 2 },
    { d: "T4", n: 16, has: 1 },
    { d: "T5", n: 17, has: 2, today: true },
    { d: "T6", n: 18, has: 0 },
    { d: "T7", n: 19, has: 2 },
    { d: "CN", n: 20, has: 0 },
  ],
};

export const student = {
  name: "Nguyễn Minh Anh",
  firstName: "Minh Anh",
  next: {
    cls: "HSK3 · K12",
    lesson: "Bài 14 · 把 字句",
    teacher: "Thầy Trần Vĩ",
    day: "Hôm nay",
    time: "18:00 – 19:30",
    online: true,
    opensAt: "17:45",
  },
  fee: {
    cls: "HSK3",
    round: "đợt 2",
    remaining: 2_250_000,
    due: "20/12/2026",
    code: "HP7K3Q9X",
    bank: "Vietcombank",
    account: "1029 3847 56",
    holder: "TRUNG TAM TIENG TRUNG",
  },
  attendance: { pct: 92, attended: 23, total: 25, excusedLeft: 1 },
  materials: [
    { name: "Bài 14 – Từ vựng và ngữ pháp 把.pdf", size: "1,2 MB", when: "Hôm nay" },
    { name: "Đề luyện nghe HSK3 – số 6.mp3", size: "8,4 MB", when: "Thứ Ba" },
  ],
  scores: [
    { name: "Thi thử HSK3 lần 2", value: "245/300", note: "+18 điểm so với lần 1" },
    { name: "Kiểm tra giữa kỳ", value: "8,5/10", note: "GV nhận xét: phát âm tiến bộ rõ" },
  ],
  word: { hanzi: "坚持", pinyin: "jiānchí", meaning: "kiên trì, bền bỉ", example: "学习汉语要坚持。", exampleVi: "Học tiếng Trung cần kiên trì." },
};
