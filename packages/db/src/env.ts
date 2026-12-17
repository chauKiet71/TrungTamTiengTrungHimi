/**
 * [VI] Nạp file .env ở gốc repo cho Prisma CLI, seed và test tích hợp. Prisma 7 không tự đọc .env nữa.
 *      Biến đã có sẵn trong môi trường (CI, VPS) luôn được giữ, file chỉ bổ sung biến còn thiếu.
 * [EN] Loads the repo-root .env for the Prisma CLI, the seed and integration tests. Prisma 7 no longer reads .env.
 *      Variables already present in the environment (CI, VPS) always win; the file only fills gaps.
 * @req 9
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * [VI] Đường dẫn tuyệt đối tới .env ở gốc repo. Tính khi gọi chứ không lúc nạp module: khi Next đóng gói gói này,
 *      `import.meta.url` không còn là URL file và phép tính ở cấp module làm hỏng build.
 * [EN] Absolute path of the repo-root .env. Computed on call, not at module load: once Next bundles this package,
 *      `import.meta.url` is no longer a file URL and a module-level computation breaks the build.
 */
export function rootEnvFile(): string {
  return fileURLToPath(new URL("../../../.env", import.meta.url));
}

/**
 * [VI] Nạp .env gốc nếu có. Trả về true khi đã nạp. Không ghi đè biến môi trường đang có.
 * [EN] Loads the root .env when present. Returns true when loaded. Never overrides existing variables.
 */
export function loadRootEnv(file: string = rootEnvFile()): boolean {
  if (!existsSync(file)) return false;
  process.loadEnvFile(file);
  return true;
}
