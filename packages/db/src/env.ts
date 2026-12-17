/**
 * [VI] Nạp file .env ở gốc repo cho Prisma CLI, seed và test tích hợp. Prisma 7 không tự đọc .env nữa.
 *      Biến đã có sẵn trong môi trường (CI, VPS) luôn được giữ, file chỉ bổ sung biến còn thiếu.
 * [EN] Loads the repo-root .env for the Prisma CLI, the seed and integration tests. Prisma 7 no longer reads .env.
 *      Variables already present in the environment (CI, VPS) always win; the file only fills gaps.
 * @req 9
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** [VI] Đường dẫn tuyệt đối tới .env ở gốc repo. / [EN] Absolute path of the repo-root .env. */
export const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

/**
 * [VI] Nạp .env gốc nếu có. Trả về true khi đã nạp. Không ghi đè biến môi trường đang có.
 * [EN] Loads the root .env when present. Returns true when loaded. Never overrides existing variables.
 */
export function loadRootEnv(file: string = ROOT_ENV_FILE): boolean {
  if (!existsSync(file)) return false;
  process.loadEnvFile(file);
  return true;
}
