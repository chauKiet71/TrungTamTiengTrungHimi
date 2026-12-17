/**
 * [VI] Luật mật khẩu mới (3A, G1-08), dạng hàm thuần để dùng chung cho máy chủ và form trên trình duyệt.
 *      Yêu cầu không nêu luật cụ thể. Chọn theo hướng NIST SP 800-63B: ưu tiên độ dài, không bắt trộn chữ hoa/số/ký
 *      hiệu (người dùng sẽ chỉ thêm "1!" vào cuối), chặn mật khẩu phổ biến và mật khẩu chứa tên đăng nhập.
 *      Tối thiểu 10 ký tự: đủ cho cụm từ dễ nhớ như "hoc tieng trung moi ngay", vừa sức HV nhỏ tuổi.
 * [EN] Rules for a new password (3A, G1-08) as pure functions shared by the server and the browser form.
 *      The requirements give no rules. Following NIST SP 800-63B: length first, no forced mix of upper case/digits/
 *      symbols (people just append "1!"), block common passwords and passwords containing the username.
 *      Minimum 10 characters: enough for a memorable phrase, still manageable for young students.
 * @req 3A, 9
 */

/** [VI] Số ký tự tối thiểu. / [EN] Minimum length in characters. */
export const MIN_PASSWORD_LENGTH = 10;

/** [VI] Số ký tự tối đa, chặn chuỗi cực dài làm chậm argon2. / [EN] Maximum length; stops huge inputs slowing argon2. */
export const MAX_PASSWORD_LENGTH = 128;

/** [VI] Lý do mật khẩu mới không đạt. / [EN] Why a new password is rejected. */
export type PasswordIssue = "too_short" | "too_long" | "contains_username" | "too_common";

// [VI] Mật khẩu hay gặp (đã bỏ số và ký hiệu ở hai đầu). Danh sách ngắn có chủ đích: chặn cái dễ đoán nhất.
// [EN] Frequently used passwords (leading/trailing digits and symbols stripped). Deliberately short: the most guessable.
const COMMON_BASES = new Set([
  "password",
  "passw0rd",
  "matkhau",
  "matkhaumoi",
  "doimatkhau",
  "qwerty",
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
  "abc",
  "abcd",
  "abcdef",
  "abcdefgh",
  "iloveyou",
  "anhyeuem",
  "emyeuanh",
  "yeuem",
  "yeuanh",
  "woaini",
  "trungtam",
  "tiengtrung",
  "hoctiengtrung",
  "trungtamtiengtrung",
  "hanngu",
  "hsk",
  "zhongwen",
  "nihao",
  "admin",
  "administrator",
  "welcome",
  "letmein",
  "giaovien",
  "hocvien",
  "giaovu",
  "vietnam",
  "hanoi",
  "saigon",
  "football",
  "dragon",
  "monkey",
  "sunshine",
  "princess",
  "superman",
  "batman",
]);

/**
 * [VI] Đếm ký tự theo điểm mã Unicode sau NFC, để "mật" là 3 ký tự dù gõ kiểu nào.
 * [EN] Counts Unicode code points after NFC, so "mật" is 3 characters however it was typed.
 * @req 3A
 */
export function passwordLength(password: string): number {
  // [VI] NIST đếm mỗi điểm mã Unicode là một ký tự. / [EN] NIST counts each Unicode code point as one character.
  return Array.from(password.normalize("NFC")).length;
}

/**
 * [VI] Bỏ dấu tiếng Việt, khoảng trắng, chữ hoa để so với danh sách. / [EN] Strips Vietnamese marks, spaces and case.
 */
function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, "");
}

/**
 * [VI] Mật khẩu có dễ đoán không: nằm trong danh sách sau khi bỏ số/ký hiệu ở hai đầu, chỉ gồm chữ số, hoặc một ký tự
 *      lặp lại.
 * [EN] Whether a password is guessable: on the list once leading/trailing digits and symbols are removed, digits
 *      only, or one repeated character.
 */
function isTooCommon(password: string): boolean {
  const folded = fold(password);
  if (/^\d+$/.test(folded)) return true;
  if (/^(.)\1+$/u.test(folded)) return true;
  const base = folded.replace(/[^a-z]+$/, "").replace(/^[^a-z]+/, "");
  return COMMON_BASES.has(base) || COMMON_BASES.has(folded);
}

/**
 * [VI] Kiểm mật khẩu mới, trả mọi lỗi tìm thấy (rỗng là đạt). Không so với mật khẩu cũ ở đây: việc đó cần hash,
 *      service làm.
 * [EN] Checks a new password and returns every issue found (empty means it passes). Comparing with the old password
 *      needs the hash, so the service does that.
 * @req 3A, 9
 */
export function checkNewPassword(password: string, username: string): PasswordIssue[] {
  const issues: PasswordIssue[] = [];
  const length = passwordLength(password);
  if (length < MIN_PASSWORD_LENGTH) issues.push("too_short");
  if (length > MAX_PASSWORD_LENGTH) issues.push("too_long");
  const name = fold(username).replace(/[^a-z0-9]/g, "");
  if (
    name.length >= 3 &&
    fold(password)
      .replace(/[^a-z0-9]/g, "")
      .includes(name)
  ) {
    issues.push("contains_username");
  }
  if (isTooCommon(password)) issues.push("too_common");
  return issues;
}
