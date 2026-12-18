/**
 * [VI] Lệnh chạy trên máy chủ: đặt lại 2FA cho một tài khoản khi không còn Chủ TT nào đăng nhập được để làm việc này trên
 *      giao diện (ví dụ Chủ TT duy nhất mất cả điện thoại lẫn mã dự phòng). Chỉ người có quyền vào máy chủ chạy được;
 *      phải gõ tên đăng nhập hai lần để tránh nhầm. Ghi audit là tác vụ hệ thống `cli.resetTwoFactor`.
 *      Cách chạy: `pnpm account:reset-2fa <tên> --confirm <tên>`
 * [EN] Server-side command: resets 2FA for an account when no owner can sign in to do it in the UI (e.g. the only owner
 *      lost both phone and recovery codes). Only people with server access can run it; the username must be typed twice
 *      to avoid mistakes. Audited as the system job `cli.resetTwoFactor`.
 *      Usage: `pnpm account:reset-2fa <username> --confirm <username>`
 * @req 3A, 9
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { accountsRuntime, resetTwoFactorFromServer } from "./index";

const rootEnv = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const [username, flag, confirm] = process.argv.slice(2);
if (!username || flag !== "--confirm" || confirm !== username) {
  console.error(
    "Cách dùng / usage: pnpm account:reset-2fa <tên đăng nhập> --confirm <tên đăng nhập>",
  );
  process.exit(2);
}

const result = await resetTwoFactorFromServer(await accountsRuntime(), username);
if (result.ok) {
  console.info(
    `Đã đặt lại 2FA cho "${username}", kết thúc ${String(result.sessionsEnded)} phiên. Lần đăng nhập sau phải bật 2FA lại. / 2FA reset for "${username}".`,
  );
  process.exit(0);
}
console.error(
  result.reason === "not_found"
    ? `Không có tài khoản "${username}". / No such account.`
    : `Tài khoản "${username}" chưa bật 2FA. / 2FA is not enabled.`,
);
process.exit(1);
