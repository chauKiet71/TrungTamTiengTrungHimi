/**
 * [VI] Trang "Bảo mật tài khoản" của chính người dùng (3A, G1-11): trạng thái xác thực hai lớp, số mã dự phòng còn
 *      lại, tạo bộ mã dự phòng mới (cần mã 6 số hiện tại), và chỉ dẫn khi quên mật khẩu hay mất điện thoại.
 * [EN] The user's own "Account security" page (3A, G1-11): two-factor status, recovery codes left, generating a new set
 *      of recovery codes (needs the current 6-digit code), and what to do after forgetting the password or losing the
 *      phone.
 * @req 3A, 10
 */
import { accountsRuntime, securityOverview } from "@ttt/domain/accounts";
import { ArrowLeft, KeyRound, ShieldCheck, ShieldQuestion } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { IdleGuard } from "@/components/idle-guard";
import { cx } from "@/components/ui";
import { requireSession } from "@/lib/session";
import { RegenerateCodes } from "./regenerate-codes";

export const metadata: Metadata = { title: "Bảo mật tài khoản" };

// [VI] Còn ít mã thì nhắc tạo bộ mới. / [EN] Few codes left: suggest a new set.
const LOW_CODES = 3;

/**
 * [VI] Trang bảo mật. / [EN] The security page.
 * @req 3A, 10
 */
export default function SecurityPage() {
  return (
    <Suspense fallback={<SecuritySkeleton />}>
      <SecurityScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và tình trạng bảo mật. / [EN] Reads the session and the security state.
 * @req 3A
 */
async function SecurityScreen() {
  const session = await requireSession();
  const overview = await securityOverview(await accountsRuntime(), session);
  const owner = session.user.roles.includes("OWNER");
  const admin = owner || session.user.roles.includes("STAFF");
  const low = overview.twoFactorEnabled && overview.recoveryCodesLeft <= LOW_CODES;

  return (
    <div className="min-h-dvh">
      <AppHeader displayName={session.user.displayName} />

      <main className="rise mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Trang chủ
        </Link>
        <h1 className="mt-2 font-heading text-3xl leading-tight">Bảo mật tài khoản</h1>
        <p className="mt-2 text-muted">
          Tài khoản <span className="font-mono text-ink">{session.user.username}</span>
        </p>

        <section
          aria-labelledby="two-factor-title"
          className="mt-8 rounded-card border border-line bg-surface p-5 shadow-card sm:p-7"
        >
          <div className="flex items-start gap-3">
            <span
              className={cx(
                "grid size-11 shrink-0 place-items-center rounded-full",
                overview.twoFactorEnabled
                  ? "bg-success-soft text-success"
                  : "bg-surface-2 text-muted",
              )}
            >
              {overview.twoFactorEnabled ? (
                <ShieldCheck className="size-5" aria-hidden />
              ) : (
                <ShieldQuestion className="size-5" aria-hidden />
              )}
            </span>
            <div className="min-w-0">
              <h2 id="two-factor-title" className="font-heading text-xl">
                Xác thực hai lớp
              </h2>
              <p className="mt-1 text-sm text-muted">
                {overview.twoFactorEnabled
                  ? "Đang bật. Sau mật khẩu, bạn nhập thêm mã 6 số trong ứng dụng xác thực."
                  : overview.twoFactorRequired
                    ? "Bắt buộc với vai trò của bạn. Bạn sẽ được hướng dẫn bật ở lần đăng nhập tới."
                    : "Chưa cần với vai trò của bạn."}
              </p>
            </div>
          </div>

          {overview.twoFactorEnabled ? (
            <div className="mt-6 space-y-4 border-t border-line pt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">Mã dự phòng</h3>
                <span
                  className={cx(
                    "rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums",
                    low ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink",
                  )}
                >
                  Còn {overview.recoveryCodesLeft}/10 mã
                </span>
              </div>
              <p className="text-sm text-muted">
                {low
                  ? "Sắp hết mã dự phòng. Tạo bộ mới để không bị khóa ngoài khi mất điện thoại."
                  : "Dùng khi không có điện thoại. Tạo bộ mới nếu làm mất giấy ghi mã, hoặc nghi người khác đã thấy."}{" "}
                Tạo bộ mới thì các mã cũ hết dùng.
              </p>
              <RegenerateCodes account={session.user.username} />
            </div>
          ) : null}
        </section>

        <section
          aria-labelledby="help-title"
          className="mt-6 rounded-card border border-line bg-surface-2 p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
            <div className="space-y-2 text-sm text-muted">
              <h2 id="help-title" className="font-semibold text-ink">
                Khi gặp sự cố
              </h2>
              <p>
                <span className="font-semibold text-ink">Quên mật khẩu:</span>{" "}
                {owner
                  ? "nhờ một Chủ trung tâm khác đặt lại (nếu có), hoặc người quản trị kỹ thuật."
                  : admin
                    ? "nhờ Chủ trung tâm đặt lại; bạn nhận mật khẩu tạm và đặt mật khẩu mới khi đăng nhập."
                    : "nhờ Giáo vụ đặt lại; bạn nhận mật khẩu tạm và đặt mật khẩu mới khi đăng nhập."}
              </p>
              {overview.twoFactorEnabled ? (
                <p>
                  <span className="font-semibold text-ink">Mất điện thoại:</span> đăng nhập bằng một
                  mã dự phòng.{" "}
                  {owner
                    ? "Mất cả mã dự phòng thì nhờ người quản trị kỹ thuật đặt lại xác thực hai lớp trên máy chủ."
                    : "Mất cả mã dự phòng thì gặp Chủ trung tâm để đặt lại xác thực hai lớp."}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      </main>

      <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
    </div>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function SecuritySkeleton() {
  return (
    <div className="min-h-dvh" aria-hidden>
      <div className="h-16 border-b border-line bg-surface" />
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-24 rounded" />
        <div className="skeleton h-9 w-64 rounded" />
        <div className="skeleton mt-6 h-64 rounded-card" />
        <div className="skeleton h-28 rounded-card" />
      </div>
    </div>
  );
}
