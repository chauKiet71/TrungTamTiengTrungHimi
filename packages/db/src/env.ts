/**
 * [VI] Nạp file .env ở gốc repo cho Prisma CLI, seed và test tích hợp. Prisma 7 không tự đọc .env nữa.
 *      Biến đã có sẵn trong môi trường (CI, VPS) luôn được giữ, file chỉ bổ sung biến còn thiếu.
 * [EN] Loads the repo-root .env for the Prisma CLI, the seed and integration tests. Prisma 7 no longer reads .env.
 *      Variables already present in the environment (CI, VPS) always win; the file only fills gaps.
 * @req 9
 */
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** [VI] File đánh dấu gốc monorepo. / [EN] File marking the monorepo root. */
const ROOT_MARKER = "pnpm-workspace.yaml";

/**
 * [VI] Đường dẫn tuyệt đối tới .env ở gốc repo: đi ngược từ thư mục đang chạy lên tới thư mục có pnpm-workspace.yaml.
 *      KHÔNG dùng `new URL("../.env", import.meta.url)`: Turbopack coi mẫu đó là tài nguyên cần đóng gói và chép
 *      .env (chứa bí mật) vào `.next/static/media`, nơi ai cũng tải được (lỗi phát hiện ở G1-13).
 * [EN] Absolute path of the repo-root .env: walks up from the working directory to the folder holding
 *      pnpm-workspace.yaml. Do NOT use `new URL("../.env", import.meta.url)`: Turbopack treats that as an asset and
 *      copies .env (secrets) into `.next/static/media`, which anyone can download (bug found in G1-13).
 * @req 9
 */
export function rootEnvFile(start: string = process.cwd()): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, ROOT_MARKER))) return join(dir, ".env");
    const parent = dirname(dir);
    if (parent === dir) return join(resolve(start), ".env");
    dir = parent;
  }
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
