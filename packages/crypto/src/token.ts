/**
 * [VI] Token phiên đăng nhập: 32 byte ngẫu nhiên (256 bit) gửi cho trình duyệt, DB chỉ giữ SHA-256 của nó.
 *      Lộ bảng phiên cũng không dùng lại được token (ADR-0005).
 * [EN] Session tokens: 32 random bytes (256 bits) go to the browser; the DB keeps only their SHA-256.
 *      A leaked session table cannot be replayed as cookies (ADR-0005).
 * @req 3A
 * @see ADR-0005
 */
import { createHash, randomBytes } from "node:crypto";

// [VI] Token hợp lệ: đúng 43 ký tự base64url (32 byte, không đệm). / [EN] Valid token: exactly 43 base64url chars (32 bytes, no padding).
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * [VI] Sinh token mới từ bộ sinh số ngẫu nhiên an toàn của hệ điều hành.
 * [EN] Generates a fresh token from the OS cryptographic random source.
 * @req 3A
 */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * [VI] Token có đúng dạng không. Dùng để bỏ qua cookie rác trước khi chạm vào DB.
 * [EN] Whether a token is well formed. Lets callers drop junk cookies before touching the DB.
 * @req 3A
 */
export function isWellFormedSessionToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

/**
 * [VI] SHA-256 của token, dạng hex thường 64 ký tự (khớp CHECK trên cột AuthSession.tokenHash).
 *      Token có 256 bit ngẫu nhiên nên không cần muối hay hàm băm chậm.
 * [EN] SHA-256 of the token as 64 lowercase hex chars (matches the AuthSession.tokenHash CHECK).
 *      The token carries 256 random bits, so no salt or slow hash is needed.
 * @req 3A
 */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
