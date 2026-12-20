/**
 * [VI] Luật kết bạn thuần (mục 4N, G3-05), không đụng DB:
 *      - Chỉ GV ↔ HV và HV ↔ HV; GV ↔ GV không kết bạn được. Admin không kết bạn (dùng hộp thư Trung tâm).
 *      - Phải đang chung ít nhất một lớp còn chạy. HV học bù ở lớp khác không mở thêm quyền.
 *      - GV không kết bạn, không chat 1-1 với HV dưới ngưỡng tuổi (mặc định 16, Chủ TT đổi 10–25). Đủ tuổi thì tự hết.
 *      - Bị chặn một chiều nào cũng không mời, không nhắn được.
 * [EN] Pure friendship rules (section 4N, G3-05), no DB:
 *      - Teacher ↔ student and student ↔ student only; never teacher ↔ teacher. Admins never befriend (centre inbox).
 *      - The two must share at least one live class. A makeup elsewhere grants nothing.
 *      - Teachers may not befriend or chat 1-1 with students under the age threshold (default 16, owner sets 10–25).
 *        It lifts by itself once the student is old enough.
 *      - A block in either direction stops requests and messages.
 * @req 4N, 5
 */

/** [VI] Vai trò của một người trong chuyện kết bạn. / [EN] A person's role for friendships. */
export type PersonKind = "TEACHER" | "STUDENT";

/** [VI] Giới hạn. / [EN] Limits. */
export const FRIEND_LIMITS = {
  defaultAgeThreshold: 16,
  minAgeThreshold: 10,
  maxAgeThreshold: 25,
} as const;

/** [VI] Cặp đã sắp thứ tự (id nhỏ trước) để lưu một dòng cho mỗi cặp. / [EN] An ordered pair (smaller id first). */
export interface OrderedPair {
  low: string;
  high: string;
}

/**
 * [VI] Sắp cặp người theo id để mỗi cặp chỉ có một dòng quan hệ.
 * [EN] Orders a pair by id so each pair has a single friendship row.
 * @req 4N
 */
export function orderedPair(a: string, b: string): OrderedPair {
  return a < b ? { low: a, high: b } : { low: b, high: a };
}

/**
 * [VI] Tuổi tròn vào một ngày (cả hai là ngày lịch, 00:00 UTC). / [EN] Whole years of age on a calendar day.
 * @req 4N
 */
export function ageOn(dateOfBirth: Date, day: Date): number {
  let age = day.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    day.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (day.getUTCMonth() === dateOfBirth.getUTCMonth() &&
      day.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** [VI] Thông tin một người để xét. / [EN] One person's facts. */
export interface PersonFacts {
  kind: PersonKind;
  /** [VI] Ngày sinh nếu là HV. / [EN] Birth date when a student. */
  dateOfBirth: Date | null;
}

/**
 * [VI] Cặp GV ↔ HV mà HV dưới ngưỡng tuổi vào ngày `today`: cấm kết bạn và chat 1-1. HV không rõ ngày sinh coi như
 *      nhỏ tuổi (an toàn hơn).
 * [EN] A teacher ↔ student pair whose student is under the threshold on `today`: no friendship, no 1-1 chat. A student
 *      with no known birth date counts as a minor (the safer side).
 * @req 4N
 */
export function isAgeRestricted(
  a: PersonFacts,
  b: PersonFacts,
  threshold: number,
  today: Date,
): boolean {
  const student = a.kind === "STUDENT" ? a : b.kind === "STUDENT" ? b : null;
  const hasTeacher = a.kind === "TEACHER" || b.kind === "TEACHER";
  if (!student || !hasTeacher || a.kind === b.kind) return false;
  if (!student.dateOfBirth) return true;
  return ageOn(student.dateOfBirth, today) < threshold;
}

/** [VI] Vì sao không gửi/nhận được lời mời. / [EN] Why a request cannot be made or accepted. */
export type FriendBlocker =
  | "self"
  | "notMember"
  | "teacherPair"
  | "inactive"
  | "notSharingClass"
  | "ageRestricted"
  | "blocked"
  | "alreadyFriends";

/** [VI] Dữ kiện để xét một lời mời. / [EN] Facts to judge a request. */
export interface RequestFacts {
  fromUserId: string;
  toUserId: string;
  from: PersonFacts | null;
  to: PersonFacts | null;
  /** [VI] Cả hai tài khoản đang hoạt động. / [EN] Both accounts are active. */
  bothActive: boolean;
  sharesClass: boolean;
  ageRestricted: boolean;
  /** [VI] Có chặn ở một chiều bất kỳ. / [EN] A block exists either way. */
  blocked: boolean;
  alreadyFriends: boolean;
}

/**
 * [VI] Lý do chặn đầu tiên của một lời mời (theo thứ tự hiển thị), hoặc null nếu được.
 * [EN] The first blocker of a request (in display order), or null when allowed.
 * @req 4N, 5
 */
export function requestBlocker(facts: RequestFacts): FriendBlocker | null {
  if (facts.fromUserId === facts.toUserId) return "self";
  if (!facts.from || !facts.to) return "notMember";
  if (facts.from.kind === "TEACHER" && facts.to.kind === "TEACHER") return "teacherPair";
  if (!facts.bothActive) return "inactive";
  if (facts.blocked) return "blocked";
  if (facts.alreadyFriends) return "alreadyFriends";
  if (!facts.sharesClass) return "notSharingClass";
  if (facts.ageRestricted) return "ageRestricted";
  return null;
}

/** [VI] Câu giải thích tiếng Việt cho từng lý do. / [EN] Vietnamese wording per blocker. */
export const FRIEND_BLOCKER_TEXT: Record<FriendBlocker, string> = {
  self: "Bạn không thể tự kết bạn với chính mình.",
  notMember: "Chỉ GV và HV mới kết bạn được.",
  teacherPair: "Giáo viên không kết bạn với giáo viên.",
  inactive: "Tài khoản này không còn hoạt động.",
  notSharingClass: "Hai người phải đang chung ít nhất một lớp.",
  ageRestricted:
    "Theo quy định của trung tâm, GV không kết bạn và nhắn riêng với HV nhỏ tuổi. Hãy dùng nhóm chat lớp hoặc hộp thư Trung tâm.",
  blocked: "Không gửi được lời mời tới người này.",
  alreadyFriends: "Hai bạn đã là bạn bè.",
};

/**
 * [VI] Đọc ngưỡng tuổi Chủ TT nhập (số nguyên 10–25), sai thì null.
 * [EN] Parses the owner's age threshold (an integer 10–25); null when invalid.
 * @req 4N
 */
export function parseAgeThreshold(raw: unknown): number | null {
  const text = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  if (!/^\d{1,2}$/.test(text)) return null;
  const value = Number(text);
  return value >= FRIEND_LIMITS.minAgeThreshold && value <= FRIEND_LIMITS.maxAgeThreshold
    ? value
    : null;
}
