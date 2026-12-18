/**
 * [VI] Lệnh chạy trên máy chủ MỚI (G1-13): tạo tài khoản Chủ TT đầu tiên (và cơ sở đầu tiên nếu chưa có). Từ chối khi
 *      đã có Chủ TT. In mật khẩu tạm MỘT lần ra màn hình (không ghi log, không lưu file); lần đầu đăng nhập bắt đổi mật
 *      khẩu và cài 2FA. Cách chạy: `pnpm account:create-owner <tên đăng nhập> "<Họ và tên>" ["<Tên cơ sở>"]`
 * [EN] Command for a FRESH server (G1-13): creates the first owner account (and the first branch if none exists).
 *      Refuses once an owner exists. Prints the temporary password ONCE to the terminal (never logged or saved); the
 *      first sign-in forces a password change and 2FA setup.
 *      Usage: `pnpm account:create-owner <username> "<Full name>" ["<Branch name>"]`
 * @req 3A, 9
 */
import { accountsRuntime, bootstrapOwnerFromServer } from "./index";

// [VI] Máy dev: nạp .env gốc nếu chưa có biến (tsx chạy từ packages/domain). / [EN] Dev: load the root .env when unset.
if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile("../../.env");
  } catch {
    // [VI] Không có file thì dùng biến môi trường sẵn có. / [EN] No file: rely on the existing environment.
  }
}

const [username, displayName, branchName] = process.argv.slice(2);
if (!username || !displayName) {
  console.error(
    'Cách dùng / usage: pnpm account:create-owner <tên đăng nhập> "<Họ và tên>" ["<Tên cơ sở>"]',
  );
  process.exit(2);
}

const result = await bootstrapOwnerFromServer(await accountsRuntime(), {
  username,
  displayName,
  branchName,
});
if (result.ok) {
  console.info(
    [
      `Đã tạo Chủ TT "${result.username}"${result.branchCreated ? " và cơ sở đầu tiên" : ""}. / Owner created.`,
      `Mật khẩu tạm (chỉ hiện lần này) / temporary password (shown once): ${result.temporaryPassword}`,
      "Lần đầu đăng nhập sẽ bắt đổi mật khẩu và cài 2FA. / First sign-in forces a password change and 2FA.",
    ].join("\n"),
  );
  process.exit(0);
}
const messages = {
  owner_exists:
    "Đã có tài khoản Chủ TT; dùng trang Tài khoản để tạo thêm. / An owner already exists; use the Accounts page.",
  invalid_name: "Họ tên cần 2–80 ký tự. / The name needs 2–80 characters.",
  invalid_username: "Tên đăng nhập chỉ gồm chữ thường, số, dấu chấm hoặc gạch. / Invalid username.",
} as const;
console.error(messages[result.reason]);
process.exit(1);
