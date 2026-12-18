/**
 * [VI] Lọc dữ liệu cá nhân khỏi lỗi trước khi ghi vào sổ lỗi (mục 9.1): email, số điện thoại, mã OTP, số CCCD, chuỗi
 *      trong ngoặc kép (thường là giá trị người dùng nhập), tên người có dấu tiếng Việt, mã định danh, chuỗi truy vấn URL.
 *      Lọc theo mẫu nên không bắt được mọi trường hợp; vì vậy code nghiệp vụ không được đưa dữ liệu cá nhân vào thông
 *      điệp lỗi ngay từ đầu. Thay số và mã định danh bằng nhãn cũng giúp gom các lỗi cùng loại thành một nhóm.
 * [EN] Scrubs personal data from errors before they reach the error log (section 9.1): emails, phone numbers, OTP
 *      codes, ID card numbers, quoted strings (usually user input), accented Vietnamese personal names, identifiers and
 *      URL query strings. Pattern-based, so it cannot catch everything; business code must keep personal data out of
 *      error messages in the first place. Replacing numbers and ids with labels also groups same-kind errors together.
 * @req 9.1, 8.1
 */
import { createHash } from "node:crypto";

/** [VI] Độ dài tối đa của thông điệp đã lọc. / [EN] Maximum length of a scrubbed message. */
export const MAX_ERROR_MESSAGE = 500;
/** [VI] Độ dài tối đa của stack đã lọc. / [EN] Maximum length of a scrubbed stack. */
export const MAX_ERROR_STACK = 4000;
/** [VI] Số dòng stack giữ lại. / [EN] Number of stack frames kept. */
export const MAX_STACK_FRAMES = 15;

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const QUERY = /(https?:\/\/[^\s?#"']+|\/[^\s?#"']*)\?[^\s"']*/g;
const QUOTED = /"[^"\n]{0,300}"|'[^'\n]{0,300}'|“[^”\n]{0,300}”|`[^`\n]{0,300}`/g;
// [VI] Dãy số có thể xen dấu cách, chấm, gạch (SĐT "0912 345 678", OTP, CCCD). / [EN] Digit runs with spaces, dots, dashes.
const DIGITS = /\+?\d[\d .-]*\d/g;
const NAME_WORD = "\\p{Lu}[\\p{Ll}\\p{M}]*";
// [VI] 2–5 từ viết hoa liền nhau. / [EN] 2–5 consecutive capitalised words.
const NAME_RUN = new RegExp(`(?<!\\p{L})${NAME_WORD}(?:\\s+${NAME_WORD}){1,4}(?!\\p{L})`, "gu");
const NON_ASCII = /[^\p{ASCII}]/u;

/**
 * [VI] Lọc một đoạn chữ: thay dữ liệu có thể là cá nhân bằng nhãn trong ngoặc vuông, gộp khoảng trắng, cắt ở `max`
 *      ký tự. Dãy từ 6 chữ số trở lên mới bị thay, nên số dòng, mã HTTP, số lần thử vẫn đọc được.
 * [EN] Scrubs a piece of text: replaces likely personal data with bracketed labels, collapses whitespace and cuts at
 *      `max` characters. Only runs of 6+ digits are replaced, so line numbers, HTTP codes and attempt counts stay.
 * @req 9.1
 */
export function scrubText(text: string, max: number = MAX_ERROR_MESSAGE): string {
  const scrubbed = text
    .replace(EMAIL, "[email]")
    .replace(UUID, "[id]")
    .replace(QUERY, "$1?[…]")
    .replace(QUOTED, "[chuỗi]")
    .replace(DIGITS, (run) => (run.replace(/\D/g, "").length >= 6 ? "[số]" : run))
    // [VI] Chỉ coi là tên khi có chữ có dấu, để "Invalid Input" vẫn giữ. / [EN] Names need an accented letter, so "Invalid Input" stays.
    .replace(NAME_RUN, (run) => (NON_ASCII.test(run) ? "[tên]" : run))
    .replace(/\s+/g, " ")
    .trim();
  return scrubbed.length > max ? `${scrubbed.slice(0, max - 1)}…` : scrubbed;
}

/**
 * [VI] Giữ phần "at ..." của stack (bỏ dòng thông điệp đầu vì đã lọc riêng), rút đường dẫn tuyệt đối về phần sau
 *      `node_modules/`, `.next/`, `apps/`, `packages/`, tối đa 15 dòng. Trả về null khi không có dòng nào.
 * [EN] Keeps the "at ..." frames of a stack (drops the leading message line, which is scrubbed separately), shortens
 *      absolute paths to the part after `node_modules/`, `.next/`, `apps/`, `packages/`, at most 15 frames. Returns
 *      null when there is no frame.
 * @req 9.1
 */
export function scrubStack(stack: string | undefined): string | null {
  if (stack === undefined) return null;
  const frames = stack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "))
    .slice(0, MAX_STACK_FRAMES)
    .map((line) =>
      line
        .replace(
          /(?:file:\/\/)?(?:[A-Za-z]:)?[^\s()]*?[\\/](node_modules|\.next|apps|packages)[\\/]/g,
          "$1/",
        )
        .replace(/\\/g, "/")
        .replace(QUERY, "$1?[…]"),
    );
  if (frames.length === 0) return null;
  const joined = frames.join("\n");
  return joined.length > MAX_ERROR_STACK ? joined.slice(0, MAX_ERROR_STACK) : joined;
}

/**
 * [VI] Dấu vân tay để gom lỗi: dịch vụ + tên lỗi + thông điệp đã lọc + chỗ xảy ra + dòng stack đầu tiên, băm SHA-256.
 * [EN] Grouping fingerprint: service + error name + scrubbed message + location + first stack frame, SHA-256 hashed.
 * @req 9.1
 */
export function errorFingerprint(parts: {
  service: string;
  name: string;
  message: string;
  location: string | null;
  stack: string | null;
}): string {
  const firstFrame = parts.stack?.split("\n")[0] ?? "";
  return createHash("sha256")
    .update(
      [parts.service, parts.name, parts.message, parts.location ?? "", firstFrame].join("\u0000"),
    )
    .digest("hex");
}

/** [VI] Lỗi đã lọc, sẵn sàng ghi. / [EN] A scrubbed error, ready to store. */
export interface ScrubbedError {
  fingerprint: string;
  service: string;
  name: string;
  message: string;
  location: string | null;
  stack: string | null;
}

/**
 * [VI] Chuyển một giá trị bị ném (Error hoặc bất cứ gì) thành lỗi đã lọc. Giá trị không phải Error chỉ giữ kiểu dữ
 *      liệu, không giữ nội dung, vì nội dung đó có thể là dữ liệu người dùng.
 * [EN] Turns any thrown value (Error or anything else) into a scrubbed error. Non-Error values keep only their type,
 *      never their content, because that content may be user data.
 * @req 9.1
 */
export function scrubError(
  error: unknown,
  context: { service: string; location?: string | null },
): ScrubbedError {
  const isError = error instanceof Error;
  const name = scrubText(isError ? error.name || "Error" : `Thrown ${typeof error}`, 120);
  const message = isError ? scrubText(error.message) : "";
  const location = context.location ? scrubText(context.location, 200) : null;
  const stack = isError ? scrubStack(error.stack) : null;
  const service = context.service.slice(0, 32);
  return {
    fingerprint: errorFingerprint({ service, name, message, location, stack }),
    service,
    name,
    message,
    location,
    stack,
  };
}
