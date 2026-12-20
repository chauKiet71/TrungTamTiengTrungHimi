/**
 * [VI] Mã hóa bí mật nhỏ lưu trong DB (bí mật TOTP) bằng AES-256-GCM. Khóa 32 byte lấy từ biến môi trường, không nằm
 *      trong DB hay bản sao lưu (mục 9, cùng cách với bản gốc tin nhắn ở 6.5). Dữ liệu đi kèm (`aad`, ví dụ userId) được
 *      gắn vào bản mã, nên chép bản mã sang dòng của người khác sẽ không giải được.
 *      Dạng lưu: `v1.<base64url(iv 12 byte | tag 16 byte | bản mã)>`; tiền tố phiên bản để sau này đổi khóa.
 * [EN] Encrypts small secrets kept in the DB (TOTP secrets) with AES-256-GCM. The 32-byte key comes from an environment
 *      variable, never the DB or backups (section 9, like chat originals in 6.5). Associated data (`aad`, e.g. the
 *      userId) is bound to the ciphertext, so copying it onto another user's row makes it undecryptable.
 *      Stored form: `v1.<base64url(12-byte iv | 16-byte tag | ciphertext)>`; the version prefix allows key rotation.
 * @req 6.5, 9
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const VERSION = "v1";

/**
 * [VI] Đọc khóa từ chuỗi base64 trong biến môi trường; phải đúng 32 byte.
 * [EN] Reads a key from a base64 environment string; it must be exactly 32 bytes.
 * @req 9
 */
export function parseEncryptionKey(raw: string): Buffer {
  const key = Buffer.from(raw.trim(), "base64");
  if (key.length !== 32) {
    throw new Error(
      "[crypto] khóa mã hóa phải là 32 byte base64 / encryption key must be 32 bytes base64",
    );
  }
  return key;
}

/**
 * [VI] Đọc khóa từ biến môi trường hoặc từ file secret trên máy chủ (G3-04, mục 6.5). Có đường dẫn file thì đọc file
 *      (ví dụ /run/secrets/chat_key), không thì đọc giá trị. Thiếu cả hai hoặc sai dạng thì ném lỗi: không bao giờ chạy
 *      với khóa rỗng hay khóa mặc định.
 * [EN] Loads a key from an environment value or a secret file on the server (G3-04, section 6.5). A file path wins
 *      (e.g. /run/secrets/chat_key), otherwise the value is used. Missing both or malformed throws: it never runs with
 *      an empty or default key.
 * @req 6, 9
 */
export function loadEncryptionKey(
  source: { value?: string; file?: string },
  name: string,
  readFile: (path: string) => string = (path) => readFileSync(path, "utf8"),
): Buffer {
  const file = source.file?.trim();
  const raw = file ? readFile(file) : source.value;
  if (raw === undefined || raw.trim() === "") {
    throw new Error(`[crypto] thiếu khóa ${name} / missing key ${name}`);
  }
  return parseEncryptionKey(raw);
}

/**
 * [VI] Tạo khóa mới dạng base64 (dùng khi cài đặt máy chủ). / [EN] New base64 key (for server setup).
 * @req 9
 */
export function generateEncryptionKey(): string {
  return randomBytes(32).toString("base64");
}

/**
 * [VI] Mã hóa `plain`, gắn `aad` vào bản mã. / [EN] Encrypts `plain`, binding `aad` to the ciphertext.
 * @req 9
 */
export function sealSecret(plain: string, key: Buffer, aad: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")}`;
}

/**
 * [VI] Giải mã. Sai khóa, sai `aad` hay bản mã bị sửa thì ném lỗi, không bao giờ trả dữ liệu sai.
 * [EN] Decrypts. A wrong key, wrong `aad` or tampered ciphertext throws; it never returns wrong data.
 * @req 9
 */
export function openSecret(sealed: string, key: Buffer, aad: string): string {
  const [version, payload] = sealed.split(".");
  if (version !== VERSION || !payload) {
    throw new Error("[crypto] bản mã không đúng dạng / malformed sealed secret");
  }
  const raw = Buffer.from(payload, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
