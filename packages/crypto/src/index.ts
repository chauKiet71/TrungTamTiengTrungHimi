/**
 * [VI] Mật mã dùng chung: băm mật khẩu argon2id và token phiên (G1-07); TOTP, mã dự phòng và hộp mã hóa
 *      AES-256-GCM cho bí mật nhỏ (G1-09). Bản gốc tin nhắn (G3-04) sẽ dùng lại hộp mã hóa với khóa riêng.
 * [EN] Shared cryptography: argon2id password hashing and session tokens (G1-07); TOTP, recovery codes and an
 *      AES-256-GCM box for small secrets (G1-09). Chat originals (G3-04) will reuse the box with their own key.
 * @req 3A, 6.5
 */
export {
  PASSWORD_HASH_OPTIONS,
  generateTemporaryPassword,
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
} from "./password";
export { generateSessionToken, hashSessionToken, isWellFormedSessionToken } from "./token";
export {
  generateEncryptionKey,
  loadEncryptionKey,
  openSecret,
  parseEncryptionKey,
  sealSecret,
} from "./secret-box";
export {
  RECOVERY_CODE_COUNT,
  TOTP_DIGITS,
  TOTP_PERIOD_SECONDS,
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  totpCode,
  totpStep,
  totpUri,
  verifyTotp,
} from "./totp";
