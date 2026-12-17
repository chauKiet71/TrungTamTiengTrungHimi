/**
 * [VI] Trang "Bắt đầu" ở lần đăng nhập đầu (3A, G1-08): hai bước bắt buộc, đặt mật khẩu mới rồi đồng ý điều khoản.
 *      Chưa xong thì mọi trang khác trong app đều đưa về đây (`requireSession`). Có thanh tiến trình 2 bước, nút đăng
 *      xuất, và hộp "Bạn còn ở đây không?" như mọi trang đã đăng nhập. Khi điều khoản có bản mới, người đã đổi mật khẩu
 *      chỉ thấy bước đồng ý, với tiêu đề "Điều khoản đã cập nhật".
 * [EN] The "Get started" page on first sign-in (3A, G1-08): two mandatory steps, set a new password then accept the
 *      terms. Until both are done every other page sends the user here (`requireSession`). It has a 2-step progress
 *      bar, a sign-out button and the "Are you still there?" dialog like every signed-in page. When the terms get a new
 *      version, users who already changed their password only see the acceptance step, titled "Terms updated".
 * @req 3A, 10
 */
import { TERMS } from "@ttt/domain/accounts";
import { Check, LogOut } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IdleGuard } from "@/components/idle-guard";
import { TermsKeyPoints, TermsSections, termsVersionLabel } from "@/components/terms-content";
import { BrandSeal, Button, cx } from "@/components/ui";
import { signOutAction } from "@/lib/auth-actions";
import { safeNextPath } from "@/lib/auth-messages";
import { requireOnboardingSession } from "@/lib/session";
import { PasswordStep } from "./password-step";
import { TermsStep } from "./terms-step";

export const metadata: Metadata = { title: "Bắt đầu" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang bắt đầu: khung tĩnh hiện ngay, phần theo người dùng chạy trong Suspense.
 * [EN] Get-started page: static frame at once, per-user part behind Suspense.
 * @req 3A, 10
 */
export default function OnboardingPage({ searchParams }: PageProps<"/bat-dau">) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface/90">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandSeal size={36} />
            <span className="truncate font-heading text-lg">Trung tâm tiếng Trung</span>
          </div>
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" aria-label="Đăng xuất">
              <LogOut className="size-5" aria-hidden />
              <span className="hidden sm:inline">Đăng xuất</span>
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <Suspense fallback={<OnboardingSkeleton />}>
          <Onboarding searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

/**
 * [VI] Chọn bước hiện tại theo phiên; xong hết thì đi tiếp. / [EN] Picks the current step from the session; done → move on.
 */
async function Onboarding({ searchParams }: Pick<PageProps<"/bat-dau">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(first(params.tiep));
  const session = await requireOnboardingSession();
  const { user } = session;
  const step = user.pendingSteps[0];
  if (!step) redirect(next);

  // [VI] Hai bước khi mới tạo tài khoản, hoặc vừa xong bước 1. Chỉ còn điều khoản mà không vừa đổi mật khẩu nghĩa là
  //      điều khoản có bản mới. / [EN] Two steps for a new account or right after step 1. Terms alone without a just-made
  //      password change means the terms have a new version.
  const twoSteps = user.pendingSteps.length === 2 || first(params.buoc) === "2";
  const termsUpdated = step === "accept_terms" && !twoSteps;

  return (
    <div className="rise">
      <h1 className="font-heading text-[1.75rem] leading-tight sm:text-[2rem]">
        {termsUpdated ? "Điều khoản sử dụng đã cập nhật" : `Chào ${user.displayName}!`}
      </h1>
      <p className="mt-2 text-muted">
        {termsUpdated
          ? "Đọc bản mới và đồng ý để tiếp tục dùng ứng dụng."
          : "Trước khi vào học, hãy thiết lập tài khoản. Chỉ hai bước, khoảng hai phút."}
      </p>

      {twoSteps ? <Stepper current={step} /> : null}

      <section
        aria-labelledby="buoc-hien-tai"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-7"
      >
        {step === "change_password" ? (
          <>
            <h2 id="buoc-hien-tai" className="font-heading text-xl">
              Đặt mật khẩu của riêng bạn
            </h2>
            <p className="mt-1 mb-6 text-sm text-muted">
              Mật khẩu tạm chỉ dùng cho lần đầu. Mật khẩu mới chỉ mình bạn biết, trung tâm cũng
              không xem được.
            </p>
            <PasswordStep username={user.username} next={next} />
          </>
        ) : (
          <>
            <h2 id="buoc-hien-tai" className="font-heading text-xl">
              {TERMS.title}
            </h2>
            <p className="mt-1 mb-6 text-sm text-muted">
              Ba điều quan trọng nhất ở ngay dưới đây. Phần đầy đủ nằm trong khung bên dưới.
            </p>
            <TermsStep
              next={next}
              version={TERMS.version}
              versionLabel={termsVersionLabel()}
              keyPoints={<TermsKeyPoints layout="stack" />}
            >
              <TermsSections headingLevel={3} />
            </TermsStep>
          </>
        )}
      </section>

      <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
    </div>
  );
}

/**
 * [VI] Thanh tiến trình 2 bước. Bước đã xong có dấu tích, bước hiện tại có `aria-current`.
 * [EN] Two-step progress bar. Done steps get a tick; the current one gets `aria-current`.
 */
function Stepper({ current }: { current: "change_password" | "accept_terms" }) {
  const steps = [
    { key: "change_password", label: "Đặt mật khẩu mới" },
    { key: "accept_terms", label: "Đồng ý điều khoản" },
  ] as const;
  const currentIndex = steps.findIndex((item) => item.key === current);
  return (
    <ol className="mt-6 grid grid-cols-2 gap-3" aria-label="Các bước thiết lập">
      {steps.map((item, index) => {
        const done = index < currentIndex;
        const active = index === currentIndex;
        return (
          <li
            key={item.key}
            aria-current={active ? "step" : undefined}
            className={cx(
              "flex items-center gap-3 rounded-ctl border px-3 py-2.5",
              active ? "border-brand/40 bg-brand-soft" : "border-line bg-surface",
            )}
          >
            <span
              className={cx(
                "grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold",
                done && "bg-success text-primary-fg",
                active && "bg-brand text-primary-fg",
                !done && !active && "bg-surface-2 text-muted",
              )}
            >
              {done ? <Check className="size-4" aria-hidden /> : index + 1}
            </span>
            <span className="min-w-0 text-sm leading-tight">
              <span className="block text-xs text-muted">Bước {index + 1}/2</span>
              <span className={cx("font-semibold", !active && !done && "text-muted")}>
                {item.label}
              </span>
              {done ? <span className="sr-only"> (đã xong)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * [VI] Khung chờ cùng bố cục để trang không nhảy. / [EN] Placeholder with the same layout so nothing jumps.
 */
function OnboardingSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton h-9 w-56 rounded" />
      <div className="skeleton mt-3 h-5 w-80 max-w-full rounded" />
      <div className="mt-6 grid grid-cols-2 gap-3">
        <div className="skeleton h-14 rounded-ctl" />
        <div className="skeleton h-14 rounded-ctl" />
      </div>
      <div className="skeleton mt-6 h-96 rounded-card" />
    </div>
  );
}
