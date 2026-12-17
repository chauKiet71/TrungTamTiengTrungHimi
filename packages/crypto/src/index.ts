/**
 * [VI] Mật mã dùng chung: băm mật khẩu argon2id và token phiên (G1-07). Mã hóa AES-256-GCM cho bản gốc
 *      tin nhắn thêm ở G3-04, khóa nằm ngoài DB và ngoài backup.
 * [EN] Shared cryptography: argon2id password hashing and session tokens (G1-07). AES-256-GCM encryption
 *      of original messages arrives in G3-04, with keys outside the DB and outside backups.
 * @req 3A, 6.5
 */
export {
  PASSWORD_HASH_OPTIONS,
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
} from "./password";
export { generateSessionToken, hashSessionToken, isWellFormedSessionToken } from "./token";
