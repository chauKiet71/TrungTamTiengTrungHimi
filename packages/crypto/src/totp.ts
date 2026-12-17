/**
 * [VI] Mã xác thực theo thời gian TOTP (RFC 6238, HMAC-SHA1, 6 chữ số, chu kỳ 30 giây) cho 2FA của Chủ TT và Giáo vụ
 *      (3A). Tự viết vì thuật toán ngắn và có bộ test chuẩn của RFC; không cần thêm thư viện. Kèm mã dự phòng dùng một
 *      lần khi mất điện thoại.
 * [EN] Time-based one-time codes (RFC 6238, HMAC-SHA1, 6 digits, 30-second period) for owner and staff 2FA (3A).
 *      Written here because the algorithm is short and the RFC ships test vectors; no extra library needed. Includes
 *      single-use recovery codes for a lost phone.
 * @req 3A, 9
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** [VI] Chu kỳ đổi mã (giây). / [EN] Code period in seconds. */
export const TOTP_PERIOD_SECONDS = 30;

/** [VI] Số chữ số của mã. / [EN] Number of digits per code. */
export const TOTP_DIGITS = 6;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * [VI] Mã hóa base32 (RFC 4648, không có dấu =), dạng mà ứng dụng xác thực nhận. / [EN] Base32 (RFC 4648, unpadded).
 * @req 3A
 */
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32.charAt((value << (5 - bits)) & 31);
  return out;
}

/**
 * [VI] Giải base32, bỏ khoảng trắng và dấu =, không phân biệt hoa thường. Ký tự lạ thì ném lỗi.
 * [EN] Decodes base32, ignoring spaces and padding, case-insensitive. Throws on foreign characters.
 * @req 3A
 */
export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("[crypto] base32 không hợp lệ / invalid base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/**
 * [VI] Tạo bí mật TOTP mới: 20 byte ngẫu nhiên (160 bit như RFC 4226 khuyên), dạng base32 32 ký tự.
 * [EN] New TOTP secret: 20 random bytes (160 bits as RFC 4226 recommends) as 32 base32 characters.
 * @req 3A
 */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/**
 * [VI] Số thứ tự chu kỳ 30 giây tại thời điểm `now`. / [EN] Index of the 30-second period at `now`.
 * @req 3A
 */
export function totpStep(now: Date): number {
  return Math.floor(now.getTime() / 1000 / TOTP_PERIOD_SECONDS);
}

/**
 * [VI] Mã của một chu kỳ (RFC 4226 mục 5.3: HMAC rồi cắt động). `digits` để chạy bộ test 8 chữ số của RFC.
 * [EN] The code for one period (RFC 4226 section 5.3: HMAC then dynamic truncation). `digits` allows the RFC's
 *      8-digit test vectors.
 * @req 3A
 */
export function totpCode(secret: string, step: number, digits: number = TOTP_DIGITS): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/**
 * [VI] Kiểm mã người dùng nhập, chấp nhận lệch ±1 chu kỳ (đồng hồ điện thoại hơi sai). Trả số chu kỳ khớp để lưu lại
 *      chống dùng lại mã; mã của chu kỳ ≤ `afterStep` bị từ chối. So sánh thời gian hằng.
 * [EN] Checks a user-entered code, allowing ±1 period of drift (phone clocks are a bit off). Returns the matching step
 *      so it can be stored against replay; codes for steps ≤ `afterStep` are refused. Constant-time comparison.
 * @req 3A, 9
 */
export function verifyTotp(
  secret: string,
  code: string,
  now: Date,
  options: { afterStep?: number | null; window?: number } = {},
): number | null {
  const entered = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(entered)) return null;
  const window = options.window ?? 1;
  const current = totpStep(now);
  let matched: number | null = null;
  for (let step = current - window; step <= current + window; step++) {
    const expected = totpCode(secret, step);
    // [VI] Luôn so hết các chu kỳ để thời gian không lộ chu kỳ nào khớp. / [EN] Compare all steps so timing reveals nothing.
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(entered)) && matched === null) {
      matched = step;
    }
  }
  if (matched === null) return null;
  if (
    options.afterStep !== undefined &&
    options.afterStep !== null &&
    matched <= options.afterStep
  ) {
    return null;
  }
  return matched;
}

/**
 * [VI] Đường dẫn `otpauth://` để vẽ mã QR cho ứng dụng xác thực. / [EN] `otpauth://` URI for the authenticator QR code.
 * @req 3A
 */
export function totpUri(input: { secret: string; account: string; issuer: string }): string {
  const label = `${encodeURIComponent(input.issuer)}:${encodeURIComponent(input.account)}`;
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// [VI] Bảng chữ cho mã dự phòng: bỏ 0/o, 1/l/i để đọc chép không nhầm. / [EN] No 0/o, 1/l/i, so codes copy cleanly.
const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** [VI] Số mã dự phòng mỗi lần tạo. / [EN] Recovery codes per batch. */
export const RECOVERY_CODE_COUNT = 10;

/**
 * [VI] Tạo mã dự phòng dạng `xxxx-xxxx-xxxx` (12 ký tự, khoảng 59 bit ngẫu nhiên mỗi mã).
 * [EN] Generates recovery codes shaped `xxxx-xxxx-xxxx` (12 characters, about 59 random bits each).
 * @req 3A
 */
export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    let raw = "";
    for (let i = 0; i < 12; i++)
      raw += RECOVERY_ALPHABET.charAt(randomInt(RECOVERY_ALPHABET.length));
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  });
}

/**
 * [VI] Chuẩn hóa mã dự phòng người dùng gõ (bỏ gạch, khoảng trắng, chữ hoa). Sai dạng thì trả null.
 * [EN] Normalises a typed recovery code (drops dashes, spaces, upper case). Returns null when malformed.
 * @req 3A
 */
export function normalizeRecoveryCode(input: string): string | null {
  const clean = input.toLowerCase().replace(/[\s-]/g, "");
  return new RegExp(`^[${RECOVERY_ALPHABET}]{12}$`).test(clean) ? clean : null;
}

/**
 * [VI] Hash SHA-256 của mã dự phòng để lưu DB. Mã đủ ngẫu nhiên nên không cần argon2.
 * [EN] SHA-256 of a recovery code for storage. The codes are random enough not to need argon2.
 * @req 3A, 9
 */
export function hashRecoveryCode(normalized: string): string {
  return createHash("sha256").update(normalized).digest("hex");
}
