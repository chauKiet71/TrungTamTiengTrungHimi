/**
 * [VI] Phần của module tài khoản chạy được trên trình duyệt: luật mật khẩu (để form báo lỗi ngay khi gõ) và nội dung
 *      điều khoản. Không import DB, Redis hay argon2. Máy chủ vẫn kiểm lại mọi thứ qua `index.ts`.
 * [EN] The slice of the accounts module that can run in the browser: password rules (so the form reports problems
 *      while typing) and the terms content. No DB, Redis or argon2 imports. The server re-checks everything via
 *      `index.ts`.
 * @req 3A
 * @see ADR-0002
 */
export {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  checkNewPassword,
  passwordLength,
  type PasswordIssue,
} from "./password-policy";
export { TERMS, TERMS_VERSION, type TermsDocument, type TermsSection } from "./terms";
