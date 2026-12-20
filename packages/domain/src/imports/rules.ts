/**
 * [VI] Luật thuần của module imports (mục I.2, G2-22): 5 loại file mẫu và cột của từng loại, đọc ô Excel (chữ, số, ngày,
 *      công thức) thành chữ, đọc ngày dd/mm/yyyy, đọc lịch học "T2 18:00-19:30; T5 18:00-19:30", mã lô NL-000012,
 *      hạn hủy lô 7 ngày. Không đụng DB nên chạy được cả trên trình duyệt.
 * [EN] Pure rules of the imports module (section I.2, G2-22): the 5 template kinds and their columns, turning Excel cells
 *      (text, numbers, dates, formulas) into text, dd/mm/yyyy dates, class schedules like "T2 18:00-19:30; T5 18:00-19:30",
 *      NL-000012 batch codes and the 7-day undo window. No DB access, so it also runs in the browser.
 * @req I.2
 */

/** [VI] Loại dữ liệu nhập được. / [EN] What can be imported. */
export const IMPORT_KINDS = [
  "STUDENTS",
  "TEACHERS",
  "COURSES",
  "CLASSES",
  "ENROLLMENTS",
  "LEADS",
] as const;
export type ImportKindId = (typeof IMPORT_KINDS)[number];

/** [VI] Gặp bản ghi trùng thì bỏ qua hay cập nhật. / [EN] Skip or update rows matching an existing record. */
export const DUPLICATE_MODES = ["SKIP", "UPDATE"] as const;
export type DuplicateModeId = (typeof DUPLICATE_MODES)[number];

/** [VI] Trạng thái lô. / [EN] Batch states. */
export type ImportStatusId = "PREVIEW" | "COMMITTED" | "UNDONE";

/**
 * [VI] Giới hạn: file ≤5 MB, ≤1000 dòng; hủy lô trong 7 ngày; file gốc giữ 30 ngày; lô chỉ xem trước bỏ sau 1 ngày.
 * [EN] Limits: files ≤5 MB and ≤1000 rows; undo within 7 days; originals kept 30 days; preview-only batches dropped after 1 day.
 */
export const IMPORT_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxRows: 1000,
  undoDays: 7,
  fileDays: 30,
  previewDays: 1,
  fileNameLength: 200,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** [VI] Một cột của file mẫu. / [EN] One template column. */
export interface ImportColumn {
  /** [VI] Khóa nội bộ. / [EN] Internal key. */
  key: string;
  /** [VI] Tiêu đề in ở dòng 1 của file mẫu. / [EN] Header printed in row 1 of the template. */
  header: string;
  required: boolean;
  /** [VI] Cách điền, in ở trang Hướng dẫn. / [EN] How to fill it, printed on the guide sheet. */
  hint: string;
  example: string;
  /** [VI] Ô kiểu chữ để Excel không mất số 0 đầu hay tự đổi ngày. / [EN] Text cells keep leading zeros and dates as typed. */
  text?: boolean;
}

/** [VI] Mô tả một loại file mẫu. / [EN] One template kind. */
export interface ImportKindSpec {
  kind: ImportKindId;
  label: string;
  description: string;
  fileName: string;
  /** [VI] Có chế độ cập nhật khi trùng không. / [EN] Whether "update on duplicate" applies. */
  updatable: boolean;
  columns: readonly ImportColumn[];
}

const LEVEL_HINT = "HSK1 … HSK6 hoặc CONVERSATION, có thể để trống";

/**
 * [VI] 6 loại file mẫu. Thứ tự nên nhập: Giáo viên → Khóa học → Lớp → Học viên → Ghi danh (kèm công nợ đầu kỳ). Lead
 *      đang tư vấn (G2B-01) nhập lúc nào cũng được.
 * [EN] The 6 templates. Suggested order: teachers → courses → classes → students → enrollments (with opening debt).
 *      Leads in progress (G2B-01) can be imported any time.
 */
export const IMPORT_SPECS: Readonly<Record<ImportKindId, ImportKindSpec>> = {
  STUDENTS: {
    kind: "STUDENTS",
    label: "Học viên",
    description:
      "Hồ sơ học viên. Dưới 18 tuổi phải có phụ huynh. Trùng SĐT hoặc email thì bỏ qua hay cập nhật tùy chọn.",
    fileName: "mau-nhap-hoc-vien.xlsx",
    updatable: true,
    columns: [
      {
        key: "fullName",
        header: "Họ và tên",
        required: true,
        hint: "2–80 ký tự",
        example: "Nguyễn Văn An",
      },
      {
        key: "dateOfBirth",
        header: "Ngày sinh",
        required: true,
        hint: "dd/mm/yyyy",
        example: "15/08/2008",
        text: true,
      },
      {
        key: "phone",
        header: "Số điện thoại",
        required: false,
        hint: "Di động VN, ví dụ 0912345678",
        example: "0912345678",
        text: true,
      },
      {
        key: "email",
        header: "Email",
        required: false,
        hint: "Có thể để trống",
        example: "an@example.com",
      },
      {
        key: "address",
        header: "Địa chỉ",
        required: false,
        hint: "Có thể để trống",
        example: "12 Lê Lợi, Q.1",
      },
      { key: "level", header: "Trình độ", required: false, hint: LEVEL_HINT, example: "HSK2" },
      { key: "note", header: "Ghi chú", required: false, hint: "Có thể để trống", example: "" },
      {
        key: "guardianName",
        header: "Họ tên phụ huynh",
        required: false,
        hint: "Bắt buộc nếu dưới 18 tuổi",
        example: "Nguyễn Văn Bình",
      },
      {
        key: "guardianRelationship",
        header: "Quan hệ",
        required: false,
        hint: "Bố, Mẹ, Ông, Bà…",
        example: "Bố",
      },
      {
        key: "guardianPhone",
        header: "SĐT phụ huynh",
        required: false,
        hint: "Di động VN",
        example: "0987654321",
        text: true,
      },
    ],
  },
  TEACHERS: {
    kind: "TEACHERS",
    label: "Giáo viên",
    description: "Hồ sơ giáo viên. Trùng SĐT hoặc email thì bỏ qua hay cập nhật tùy chọn.",
    fileName: "mau-nhap-giao-vien.xlsx",
    updatable: true,
    columns: [
      {
        key: "fullName",
        header: "Họ và tên",
        required: true,
        hint: "2–80 ký tự",
        example: "Trần Thị Mai",
      },
      {
        key: "phone",
        header: "Số điện thoại",
        required: false,
        hint: "Di động VN; dùng để gán GV cho lớp",
        example: "0901234567",
        text: true,
      },
      {
        key: "email",
        header: "Email",
        required: false,
        hint: "Có thể để trống",
        example: "mai@example.com",
      },
      {
        key: "specialization",
        header: "Chuyên môn",
        required: false,
        hint: "Tối đa 200 ký tự",
        example: "HSK, giao tiếp",
      },
      {
        key: "startedOn",
        header: "Ngày vào làm",
        required: false,
        hint: "dd/mm/yyyy",
        example: "01/03/2024",
        text: true,
      },
    ],
  },
  COURSES: {
    kind: "COURSES",
    label: "Khóa học",
    description:
      "Danh mục khóa học. Trùng mã khóa thì bỏ qua. Giáo vụ nhập thì học phí để Chủ TT đặt sau.",
    fileName: "mau-nhap-khoa-hoc.xlsx",
    updatable: false,
    columns: [
      {
        key: "code",
        header: "Mã khóa",
        required: true,
        hint: "Chữ và số, không trùng",
        example: "HSK2-K01",
      },
      {
        key: "name",
        header: "Tên khóa",
        required: true,
        hint: "Tên hiển thị",
        example: "HSK 2 cơ bản",
      },
      { key: "level", header: "Trình độ", required: false, hint: LEVEL_HINT, example: "HSK2" },
      { key: "sessionCount", header: "Số buổi", required: true, hint: "Số nguyên", example: "24" },
      {
        key: "sessionMinutes",
        header: "Phút mỗi buổi",
        required: true,
        hint: "Số nguyên",
        example: "90",
      },
      {
        key: "tuition",
        header: "Học phí (đ)",
        required: false,
        hint: "Ví dụ 3.600.000",
        example: "3600000",
      },
      {
        key: "priceUnit",
        header: "Tính phí theo",
        required: false,
        hint: "khóa, tháng hoặc buổi (trống = khóa)",
        example: "khóa",
      },
      {
        key: "description",
        header: "Mô tả",
        required: false,
        hint: "Có thể để trống",
        example: "",
      },
    ],
  },
  CLASSES: {
    kind: "CLASSES",
    label: "Lớp học",
    description:
      "Lớp mới ở trạng thái Đang tuyển, hệ thống tự sinh buổi học. Trùng tên lớp thì bỏ qua.",
    fileName: "mau-nhap-lop-hoc.xlsx",
    updatable: false,
    columns: [
      {
        key: "name",
        header: "Tên lớp",
        required: true,
        hint: "Không trùng lớp đang có",
        example: "HSK2 tối 2-5",
      },
      {
        key: "courseCode",
        header: "Mã khóa",
        required: true,
        hint: "Mã khóa đã có trên hệ thống",
        example: "HSK2-K01",
      },
      {
        key: "mode",
        header: "Hình thức",
        required: false,
        hint: "Trực tiếp hoặc Online (trống = Trực tiếp)",
        example: "Trực tiếp",
      },
      { key: "room", header: "Phòng", required: false, hint: "Có thể để trống", example: "P201" },
      {
        key: "startsOn",
        header: "Ngày bắt đầu",
        required: true,
        hint: "dd/mm/yyyy",
        example: "05/01/2027",
        text: true,
      },
      {
        key: "endsOn",
        header: "Ngày kết thúc",
        required: true,
        hint: "dd/mm/yyyy",
        example: "30/04/2027",
        text: true,
      },
      {
        key: "minStudents",
        header: "Sĩ số tối thiểu",
        required: true,
        hint: "Số nguyên",
        example: "5",
      },
      {
        key: "maxStudents",
        header: "Sĩ số tối đa",
        required: true,
        hint: "Số nguyên",
        example: "12",
      },
      {
        key: "tuition",
        header: "Học phí (đ)",
        required: true,
        hint: "Học phí cả khóa của lớp",
        example: "3600000",
      },
      {
        key: "schedule",
        header: "Lịch học",
        required: true,
        hint: "Thứ + giờ, cách nhau bởi dấu ;  ví dụ T2 18:00-19:30; T5 18:00-19:30 (CN = Chủ nhật)",
        example: "T2 18:00-19:30; T5 18:00-19:30",
      },
      {
        key: "teacher",
        header: "SĐT hoặc email GV",
        required: false,
        hint: "GV đã có trên hệ thống",
        example: "0901234567",
        text: true,
      },
      { key: "note", header: "Ghi chú", required: false, hint: "Có thể để trống", example: "" },
    ],
  },
  ENROLLMENTS: {
    kind: "ENROLLMENTS",
    label: "Ghi danh và công nợ đầu kỳ",
    description:
      "Xếp học viên đã có vào lớp đã có, kèm số tiền còn nợ từ sổ cũ. Đã ở trong lớp thì bỏ qua.",
    fileName: "mau-nhap-ghi-danh.xlsx",
    updatable: false,
    columns: [
      {
        key: "student",
        header: "SĐT hoặc email học viên",
        required: true,
        hint: "Học viên đã có trên hệ thống",
        example: "0912345678",
        text: true,
      },
      {
        key: "className",
        header: "Tên lớp",
        required: true,
        hint: "Lớp đang tuyển hoặc đang học",
        example: "HSK2 tối 2-5",
      },
      {
        key: "joinedOn",
        header: "Ngày vào lớp",
        required: false,
        hint: "dd/mm/yyyy (trống = hôm nay)",
        example: "05/01/2027",
        text: true,
      },
      {
        key: "debt",
        header: "Còn nợ (đ)",
        required: false,
        hint: "Trống = tự thu theo lớp; 0 = đã đóng đủ; số > 0 = công nợ đầu kỳ",
        example: "1800000",
      },
      {
        key: "dueOn",
        header: "Hạn đóng",
        required: false,
        hint: "dd/mm/yyyy, cho công nợ đầu kỳ (trống = hôm nay)",
        example: "15/01/2027",
        text: true,
      },
    ],
  },
  LEADS: {
    kind: "LEADS",
    label: "Lead đang tư vấn",
    description:
      "Người đang tư vấn chưa đăng ký học. Phải có SĐT hoặc email và cách đã đồng ý cho lưu thông tin. Trùng SĐT hoặc email thì bỏ qua hay cập nhật tùy chọn.",
    fileName: "mau-nhap-lead.xlsx",
    updatable: true,
    columns: [
      {
        key: "fullName",
        header: "Họ và tên",
        required: true,
        hint: "2–80 ký tự",
        example: "Trần Thị Mai",
      },
      {
        key: "phone",
        header: "Số điện thoại",
        required: false,
        hint: "Di động VN; bắt buộc nếu không có email",
        example: "0912345678",
        text: true,
      },
      {
        key: "email",
        header: "Email",
        required: false,
        hint: "Bắt buộc nếu không có SĐT",
        example: "mai@example.com",
      },
      {
        key: "birthYear",
        header: "Năm sinh",
        required: false,
        hint: "4 chữ số, có thể để trống",
        example: "1998",
        text: true,
      },
      {
        key: "source",
        header: "Nguồn",
        required: true,
        hint: "Facebook, Zalo, TikTok, Website, Người quen giới thiệu, Đến trực tiếp, Khác",
        example: "Facebook",
      },
      {
        key: "need",
        header: "Nhu cầu",
        required: true,
        hint: "Thi HSK, Giao tiếp, Du học, Công việc, Khác",
        example: "Giao tiếp",
      },
      {
        key: "preferredTime",
        header: "Khung giờ mong muốn",
        required: false,
        hint: "Tối đa 120 ký tự",
        example: "Tối T3, T5 sau 19h",
      },
      { key: "note", header: "Ghi chú", required: false, hint: "Có thể để trống", example: "" },
      {
        key: "assignee",
        header: "Người phụ trách",
        required: false,
        hint: "Họ tên Chủ TT hoặc Giáo vụ như trong danh sách tài khoản; trống = chưa giao",
        example: "",
      },
      {
        key: "consentMethod",
        header: "Cách đồng ý lưu thông tin",
        required: true,
        hint: "Điện thoại, Trực tiếp, Form online, Ký phiếu",
        example: "Điện thoại",
      },
    ],
  },
};

/**
 * [VI] Có phải loại nhập hợp lệ không. / [EN] Whether a value is a known import kind.
 * @req I.2
 */
export function isImportKind(value: string): value is ImportKindId {
  return (IMPORT_KINDS as readonly string[]).includes(value);
}

/**
 * [VI] Mã lô hiển thị, ví dụ NL-000012. / [EN] The displayed batch code, e.g. NL-000012.
 * @req I.2
 */
export function batchCode(number: number): string {
  return `NL-${String(number).padStart(6, "0")}`;
}

/**
 * [VI] Hạn cuối được hủy lô (7 ngày sau lúc nhập). / [EN] The last moment a batch can be undone (7 days after commit).
 * @req I.2
 */
export function undoDeadline(committedAt: Date): Date {
  return new Date(committedAt.getTime() + IMPORT_LIMITS.undoDays * DAY_MS);
}

/**
 * [VI] Lô còn hủy được không: đã nhập, chưa hủy, chưa quá 7 ngày. / [EN] Whether a batch can still be undone.
 * @req I.2
 */
export function canUndo(
  batch: { status: ImportStatusId; committedAt: Date | null },
  now: Date,
): boolean {
  return (
    batch.status === "COMMITTED" &&
    batch.committedAt !== null &&
    now.getTime() <= undoDeadline(batch.committedAt).getTime()
  );
}

/**
 * [VI] Chuẩn hóa tiêu đề cột để so khớp: bỏ dấu, chữ thường, bỏ dấu * và khoảng trắng thừa.
 * [EN] Normalises a column header for matching: no diacritics, lower case, no "*" or extra spaces.
 * @req I.2
 */
export function normalizeHeader(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * [VI] Gắn tiêu đề trong file với khóa cột. Trả các cột bắt buộc còn thiếu nếu file không đúng mẫu.
 * [EN] Maps the file's headers to column keys. Reports missing required columns when the file is not the template.
 * @req I.2
 */
export function matchHeaders(
  kind: ImportKindId,
  headers: readonly string[],
): { ok: true; columns: Map<number, string> } | { ok: false; missing: string[] } {
  const byHeader = new Map(
    IMPORT_SPECS[kind].columns.map((c) => [normalizeHeader(c.header), c.key]),
  );
  const columns = new Map<number, string>();
  headers.forEach((header, index) => {
    const key = byHeader.get(normalizeHeader(header));
    if (key && ![...columns.values()].includes(key)) columns.set(index, key);
  });
  const found = new Set(columns.values());
  const missing = IMPORT_SPECS[kind].columns
    .filter((c) => c.required && !found.has(c.key))
    .map((c) => c.header);
  return missing.length > 0 ? { ok: false, missing } : { ok: true, columns };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** [VI] Ngày (UTC) thành yyyy-mm-dd. / [EN] A UTC date as yyyy-mm-dd. */
function isoOf(date: Date): string {
  return `${String(date.getUTCFullYear())}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** [VI] Ngày có thật không (31/02 là sai). / [EN] Whether y-m-d is a real calendar date. */
function realDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? isoOf(date) : null;
}

/**
 * [VI] Đọc ngày người dùng gõ: dd/mm/yyyy, d-m-yyyy, yyyy-mm-dd, hoặc số ngày kiểu Excel. Trống → "" (để luật của
 *      module kiểm bắt buộc); sai → null.
 * [EN] Reads a typed date: dd/mm/yyyy, d-m-yyyy, yyyy-mm-dd, or an Excel serial number. Blank → "" (module rules check
 *      required); invalid → null.
 * @req I.2
 */
export function parseCellDate(text: string): string | null {
  const value = text.trim();
  if (value === "") return "";
  let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (match) return realDate(Number(match[3]), Number(match[2]), Number(match[1]));
  match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (match) return realDate(Number(match[1]), Number(match[2]), Number(match[3]));
  // [VI] Số ngày Excel: 1 = 01/01/1900, mốc thực tế 30/12/1899. / [EN] Excel serial: epoch is 30/12/1899.
  if (/^\d{4,5}$/.test(value)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Number(value) * DAY_MS);
    return realDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  return null;
}

/**
 * [VI] Đổi giá trị ô ExcelJS (chữ, số, ngày, công thức, chữ định dạng, liên kết) thành chữ đã cắt khoảng trắng.
 *      Ô ngày thành dd/mm/yyyy để đi qua cùng một luật đọc ngày.
 * [EN] Turns an ExcelJS cell value (text, number, date, formula, rich text, hyperlink) into trimmed text. Date cells
 *      become dd/mm/yyyy so they go through the same date rule.
 * @req I.2
 */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return `${pad2(value.getUTCDate())}/${pad2(value.getUTCMonth() + 1)}/${String(value.getUTCFullYear())}`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.richText)) {
      return (record.richText as { text?: unknown }[])
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("")
        .trim();
    }
    if ("result" in record) return cellText(record.result);
    if ("text" in record) return cellText(record.text);
  }
  return "";
}

/**
 * [VI] SĐT bị Excel đổi thành số (mất số 0 đầu, 9 chữ số) thì thêm lại số 0.
 * [EN] Restores the leading zero Excel drops when a phone number is stored as a 9-digit number.
 * @req I.2
 */
export function restorePhone(text: string): string {
  const value = text.replace(/[\s.]/g, "");
  return /^[1-9]\d{8}$/.test(value) ? `0${value}` : text.trim();
}

/**
 * [VI] Đọc "SĐT hoặc email": có @ là email, còn lại là SĐT. / [EN] Reads "phone or email": "@" means email.
 * @req I.2
 */
export function contactOf(text: string): { phone: string | null; email: string | null } {
  const value = text.trim();
  if (value === "") return { phone: null, email: null };
  if (value.includes("@")) return { phone: null, email: value.toLowerCase() };
  return { phone: restorePhone(value), email: null };
}

const WEEKDAY_WORDS: Readonly<Record<string, number>> = {
  t2: 1,
  t3: 2,
  t4: 3,
  t5: 4,
  t6: 5,
  t7: 6,
  cn: 7,
  "thu 2": 1,
  "thu 3": 2,
  "thu 4": 3,
  "thu 5": 4,
  "thu 6": 5,
  "thu 7": 6,
  "chu nhat": 7,
};

/** [VI] Một buổi trong tuần đọc từ file. / [EN] One weekly slot read from a file. */
export interface ScheduleSlot {
  weekday: string;
  start: string;
  duration: string;
}

const toMinutes = (h: string, m: string) => Number(h) * 60 + Number(m);

/**
 * [VI] Đọc lịch học "T2 18:00-19:30; T5 18:00-19:30" (cũng nhận "Thứ 2", "CN", dấu phẩy, "18h00"). Sai → null.
 *      Kết quả là chữ để luật của module lớp kiểm tiếp (giới hạn phút, trùng buổi).
 * [EN] Reads a schedule like "T2 18:00-19:30; T5 18:00-19:30" (also "Thứ 2", "CN", commas, "18h00"). Invalid → null.
 *      Returns text so the classes rules still check durations and overlaps.
 * @req I.2
 */
export function parseSchedule(text: string): ScheduleSlot[] | null {
  const parts = normalizeHeader(text)
    .split(/[;,\n]+/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  if (parts.length === 0) return null;
  const slots: ScheduleSlot[] = [];
  for (const part of parts) {
    const match =
      /^(t[2-7]|cn|thu [2-7]|chu nhat)\s+(\d{1,2})[:h](\d{2})\s*-\s*(\d{1,2})[:h](\d{2})$/.exec(
        part,
      );
    if (!match) return null;
    const weekday = WEEKDAY_WORDS[match[1] ?? ""];
    const startH = match[2] ?? "";
    const startM = match[3] ?? "";
    const from = toMinutes(startH, startM);
    const to = toMinutes(match[4] ?? "", match[5] ?? "");
    if (weekday === undefined || to <= from) return null;
    slots.push({
      weekday: String(weekday),
      start: `${pad2(Number(startH))}:${startM}`,
      duration: String(to - from),
    });
  }
  return slots;
}

/**
 * [VI] Đọc "Tính phí theo": khóa / tháng / buổi (trống = khóa). Sai → null.
 * [EN] Reads the price unit: khóa / tháng / buổi (blank = per course). Invalid → null.
 * @req I.2
 */
export function parsePriceUnit(text: string): "COURSE" | "MONTH" | "SESSION" | null {
  const value = normalizeHeader(text);
  if (value === "" || value === "khoa" || value === "course") return "COURSE";
  if (value === "thang" || value === "month") return "MONTH";
  if (value === "buoi" || value === "session") return "SESSION";
  return null;
}

/**
 * [VI] Đọc "Hình thức": Trực tiếp / Online (trống = Trực tiếp). Sai → null.
 * [EN] Reads the class mode: in person / online (blank = in person). Invalid → null.
 * @req I.2
 */
export function parseMode(text: string): "OFFLINE" | "ONLINE" | null {
  const value = normalizeHeader(text);
  if (value === "" || value === "truc tiep" || value === "offline" || value === "tai trung tam")
    return "OFFLINE";
  if (value === "online" || value === "truc tuyen") return "ONLINE";
  return null;
}

/** [VI] Kết quả xem trước một dòng. / [EN] One row's preview outcome. */
export type RowOutcome = "create" | "update" | "skip" | "error";

/** [VI] Một dòng trong bảng xem trước. / [EN] One row of the preview table. */
export interface RowResult {
  rowNo: number;
  outcome: RowOutcome;
  /** [VI] Tên hiển thị của dòng (họ tên, mã khóa, tên lớp…). / [EN] The row's display label. */
  label: string;
  /** [VI] Lỗi hoặc lý do bỏ qua, tiếng Việt. / [EN] Errors or the skip reason, in Vietnamese. */
  messages: string[];
}

/** [VI] Đếm kết quả theo loại. / [EN] Outcome tallies. */
export interface RowTally {
  create: number;
  update: number;
  skip: number;
  error: number;
}

/**
 * [VI] Đếm số dòng tạo mới, cập nhật, bỏ qua, lỗi. / [EN] Counts created, updated, skipped and failed rows.
 * @req I.2
 */
export function tallyRows(rows: readonly RowResult[]): RowTally {
  const tally: RowTally = { create: 0, update: 0, skip: 0, error: 0 };
  for (const row of rows) tally[row.outcome] += 1;
  return tally;
}

const ISSUE_TEXT: Readonly<Record<string, string>> = {
  required: "chưa điền",
  too_short: "quá ngắn",
  too_long: "quá dài",
  invalid: "không hợp lệ",
  range: "ngoài khoảng cho phép",
  unavailable: "không dùng được",
  guardian_required: "dưới 18 tuổi phải có phụ huynh",
  overlap: "trùng giờ",
  order: "sai thứ tự",
  contact_required: "cần SĐT hoặc email",
};

/**
 * [VI] Câu lỗi tiếng Việt cho một ô: "Ngày sinh: không hợp lệ". / [EN] A Vietnamese message for one cell issue.
 * @req I.2
 */
export function issueText(kind: ImportKindId, field: string, issue: string): string {
  const column = IMPORT_SPECS[kind].columns.find((c) => c.key === field);
  const label = column?.header ?? field;
  return `${label}: ${ISSUE_TEXT[issue] ?? "không hợp lệ"}`;
}
