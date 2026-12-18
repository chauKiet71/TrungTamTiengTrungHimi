/**
 * [VI] Phần của module tài khoản chạy được trên trình duyệt: luật mật khẩu (để form báo lỗi ngay khi gõ), nội dung
 *      điều khoản, luật và gợi ý tên đăng nhập (form tạo tài khoản G1-11). Không import DB, Redis hay argon2. Máy
 *      chủ vẫn kiểm lại mọi thứ qua `index.ts`.
 * [EN] The slice of the accounts module that can run in the browser: password rules (so the form reports problems
 *      while typing), the terms content, and username rules and suggestions (the G1-11 create form). No DB, Redis or
 *      argon2 imports. The server re-checks everything via `index.ts`.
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
export {
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
  isValidUsername,
  suggestUsernameBase,
} from "./rules";
