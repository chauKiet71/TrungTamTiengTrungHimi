/**
 * [VI] Cảnh báo cho Chủ TT khi tài khoản Chủ TT/Giáo vụ bị khóa 15 phút vì sai mật khẩu 5 lần (review G1-07, làm ở
 *      G1-11). Hiện trên trang chủ và trang Tài khoản.
 * [EN] Owner warning when an owner/staff account is locked for 15 minutes after 5 wrong passwords (G1-07 review, built
 *      in G1-11). Shown on the home page and the Accounts page.
 * @req 3A, 9, 10
 */
import type { LockedAdmin } from "@ttt/domain/accounts";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { minutesLeft } from "@/lib/account-messages";

/**
 * [VI] Cảnh báo Chủ TT: tài khoản admin đang bị khóa do sai mật khẩu (có thể là người khác đang dò mật khẩu).
 * [EN] Owner warning: an admin account is locked by wrong passwords (someone may be guessing the password).
 * @req 3A, 9
 */
export function LockedAdminsBanner({
  admins,
  showLink = false,
}: {
  admins: LockedAdmin[];
  showLink?: boolean;
}) {
  return (
    <div
      role="alert"
      className="rise mt-6 flex items-start gap-3 rounded-card border border-danger/25 bg-danger-soft px-4 py-3 text-sm text-danger"
    >
      <ShieldAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">
          {admins.length === 1
            ? "Một tài khoản quản trị đang bị khóa vì nhập sai mật khẩu 5 lần."
            : `${String(admins.length)} tài khoản quản trị đang bị khóa vì nhập sai mật khẩu 5 lần.`}
        </p>
        <ul className="mt-1 space-y-0.5 text-ink/80">
          {admins.map((admin) => (
            <li key={admin.userId}>
              <span className="font-semibold text-ink">{admin.displayName}</span>{" "}
              <span className="font-mono text-xs">({admin.username})</span>, tự mở sau{" "}
              {minutesLeft(admin.secondsLeft)}.
            </li>
          ))}
        </ul>
        <p className="mt-1 text-ink/80">
          Gọi hỏi người đó. Nếu không phải họ nhập sai, có thể ai đó đang dò mật khẩu: đặt lại mật
          khẩu cho họ.
        </p>
        {showLink ? (
          <Link
            href="/quan-tri/tai-khoan"
            className="mt-1 inline-flex min-h-11 items-center font-semibold text-danger underline underline-offset-4"
          >
            Mở trang Tài khoản
          </Link>
        ) : null}
      </div>
    </div>
  );
}
