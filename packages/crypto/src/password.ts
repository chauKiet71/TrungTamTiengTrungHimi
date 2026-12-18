/**
 * [VI] Băm và kiểm mật khẩu bằng argon2id (mục 11: argon2). Tham số theo khuyến nghị OWASP, trùng với bộ
 *      seed dùng (packages/db/src/seed.ts). Hash cũ mang tham số khác thì đăng nhập đúng xong sẽ băm lại.
 * [EN] Password hashing and verification with argon2id (section 11: argon2). OWASP-recommended parameters,
 *      the same set the seed uses (packages/db/src/seed.ts). Hashes with older parameters are re-hashed after
 *      a successful sign-in.
 * @req 3A, 11
 */
import { hash, verify } from "@node-rs/argon2";
import { randomInt } from "node:crypto";

/**
 * [VI] Tham số argon2id: 19 MiB bộ nhớ, 2 vòng, 1 luồng (OWASP 2023+).
 * [EN] argon2id parameters: 19 MiB memory, 2 passes, 1 lane (OWASP 2023+).
 */
export const PASSWORD_HASH_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

// [VI] Mật khẩu dài hơn mức này bị từ chối trước khi băm, để không ai gửi chuỗi khổng lồ làm nghẽn CPU.
// [EN] Longer passwords are refused before hashing so nobody can burn CPU with a huge string.
const MAX_PASSWORD_LENGTH = 256;

/**
 * [VI] Băm mật khẩu. Kết quả dạng PHC (`$argon2id$v=19$m=...`) đã gồm muối và tham số.
 * [EN] Hashes a password. The PHC-format result (`$argon2id$v=19$m=...`) embeds the salt and parameters.
 * @req 3A
 */
export async function hashPassword(password: string): Promise<string> {
  if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new RangeError("[crypto] độ dài mật khẩu không hợp lệ / invalid password length");
  }
  return hash(password, PASSWORD_HASH_OPTIONS);
}

/**
 * [VI] Kiểm mật khẩu với hash đã lưu. Hash hỏng hoặc mật khẩu quá dài thì trả false, không ném lỗi.
 * [EN] Checks a password against a stored hash. A malformed hash or an over-long password yields false, never a throw.
 * @req 3A
 */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  if (password.length === 0 || password.length > MAX_PASSWORD_LENGTH) return false;
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}

/**
 * [VI] Hash có dùng đúng tham số hiện tại không. Sai tham số (hoặc không phải argon2id) thì nên băm lại.
 * [EN] Whether a hash uses the current parameters. A mismatch (or a non-argon2id hash) means it should be re-hashed.
 * @req 3A
 */
export function passwordNeedsRehash(storedHash: string): boolean {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(storedHash);
  if (!match) return true;
  const [, m, t, p] = match;
  return (
    Number(m) !== PASSWORD_HASH_OPTIONS.memoryCost ||
    Number(t) !== PASSWORD_HASH_OPTIONS.timeCost ||
    Number(p) !== PASSWORD_HASH_OPTIONS.parallelism
  );
}

// [VI] Bỏ ký tự dễ nhầm (0/o, 1/l/i) để đọc qua điện thoại hay chép tay không sai. / [EN] No look-alikes (0/o, 1/l/i).
const TEMPORARY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/**
 * [VI] Mật khẩu tạm khi admin tạo tài khoản hoặc reset (3A, G1-11): 12 ký tự ngẫu nhiên (khoảng 59 bit), chia 3 nhóm
 *      `xxxx-xxxx-xxxx` cho dễ đọc. Người dùng phải đổi ngay ở lần đăng nhập đầu.
 * [EN] Temporary password for admin-created or reset accounts (3A, G1-11): 12 random characters (about 59 bits) in
 *      three `xxxx-xxxx-xxxx` groups for easy reading. The user must change it on the first sign-in.
 * @req 3A, 9
 */
export function generateTemporaryPassword(): string {
  const groups: string[] = [];
  for (let group = 0; group < 3; group += 1) {
    let part = "";
    for (let index = 0; index < 4; index += 1) {
      part += TEMPORARY_ALPHABET.charAt(randomInt(TEMPORARY_ALPHABET.length));
    }
    groups.push(part);
  }
  return groups.join("-");
}
