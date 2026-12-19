/**
 * [VI] Trang "Bắt đầu" (3A): các bước bắt buộc trước khi vào app. Lần đầu đăng nhập: đặt mật khẩu mới, đồng ý điều
 *      khoản (G1-08), rồi Chủ TT/Giáo vụ bật xác thực hai lớp (G1-09). Đã bật 2FA thì mỗi lần đăng nhập nhập mã ở đây.
 *      Chưa xong thì mọi trang khác trong app đều đưa về đây (`requireSession`). Có thanh tiến trình 2-3 bước, nút đăng
 *      xuất, và hộp "Bạn còn ở đây không?" như mọi trang đã đăng nhập. Khi điều khoản có bản mới, người đã đổi mật khẩu
 *      chỉ thấy bước đồng ý, với tiêu đề "Điều khoản đã cập nhật".
 * [EN] The "Get started" page (3A): mandatory steps before using the app. First sign-in: set a new password, accept the
 *      terms (G1-08), then owner/staff set up two-factor sign-in (G1-09). With 2FA on, every sign-in enters the code here.
 *      Until done, every other page sends the user here (`requireSession`). It has a 2-3 step progress
 *      bar, a sign-out button and the "Are you still there?" dialog like every signed-in page. When the terms get a new
 *      version, users who already changed their password only see the acceptance step, titled "Terms updated".
 * @req 3A, 10
 */
import { requiresTwoFactor, TERMS } from "@ttt/domain/accounts";
import { Check, LogOut } from "lucide-react";
import type { Metadata } from "next";
import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IdleGuard } from "@/components/idle-guard";
import { TermsKeyPoints, TermsSections, termsVersionLabel } from "@/components/terms-content";
import { BrandSeal, Button, cx } from "@ttt/ui";
import { signOutAction } from "@/lib/auth-actions";
import { safeNextPath } from "@/lib/auth-messages";
import { loadTwoFactorSetup, requireOnboardingSession } from "@/lib/session";
import { PasswordStep } from "./password-step";
import { TermsStep } from "./terms-step";
import { TwoFactorSetupStep } from "./two-factor-setup-step";
import { TwoFactorVerifyStep } from "./two-factor-verify-step";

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
            <span className="truncate font-heading text-lg">
              <span className="text-brand">Himi</span> Chinese
            </span>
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

  if (step === "verify_two_factor") {
    return (
      <div className="rise">
        <h1 className="font-heading text-[1.75rem] leading-tight sm:text-[2rem]">
          Nhập mã xác thực
        </h1>
        <p className="mt-2 text-muted">
          Tài khoản <span className="font-semibold text-ink">{user.username}</span> có bật xác thực
          hai lớp.
        </p>
        <section
          aria-label="Mã xác thực"
          className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-7"
        >
          <TwoFactorVerifyStep next={next} isOwner={user.roles.includes("OWNER")} />
        </section>
        <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
      </div>
    );
  }

  // [VI] Chuỗi bước đầy đủ: HV/GV hai bước, Chủ TT/Giáo vụ thêm bước 2FA. Thanh tiến trình hiện khi đang làm cả chuỗi
  //      (tài khoản mới, hoặc `buoc` báo đang giữa chừng). Chỉ còn điều khoản mà không giữa chuỗi nghĩa là điều khoản
  //      có bản mới; chỉ còn 2FA nghĩa là admin cũ từ trước khi bắt buộc 2FA.
  // [EN] The full flow: students/teachers have two steps, owner/staff add the 2FA step. The progress bar shows while
  //      doing the whole flow (a new account, or `buoc` says mid-flow). Terms alone outside the flow means a new terms
  //      version; 2FA alone means an admin from before 2FA became mandatory.
  const flow: FlowStep[] = requiresTwoFactor(user.roles)
    ? ["change_password", "accept_terms", "setup_two_factor"]
    : ["change_password", "accept_terms"];
  const inFlow = user.pendingSteps.length === flow.length || first(params.buoc) === "2";
  const termsUpdated = step === "accept_terms" && !inFlow;
  const twoFactorOnly = step === "setup_two_factor" && !inFlow;
  const twoFactorSetup = step === "setup_two_factor" ? await loadTwoFactorSetup() : null;
  if (twoFactorSetup && !twoFactorSetup.ok) {
    if (twoFactorSetup.reason === "no_session") redirect("/dang-nhap");
    redirect(next);
  }

  return (
    <div className="rise">
      <h1 className="font-heading text-[1.75rem] leading-tight sm:text-[2rem]">
        {termsUpdated
          ? "Điều khoản sử dụng đã cập nhật"
          : twoFactorOnly
            ? "Bật xác thực hai lớp"
            : `Chào ${user.displayName}!`}
      </h1>
      <p className="mt-2 text-muted">
        {termsUpdated
          ? "Đọc bản mới và đồng ý để tiếp tục dùng ứng dụng."
          : twoFactorOnly
            ? "Tài khoản quản trị nay bắt buộc có xác thực hai lớp. Làm một lần, khoảng hai phút."
            : flow.length === 3
              ? "Trước khi vào làm việc, hãy thiết lập tài khoản. Ba bước, khoảng năm phút."
              : "Trước khi vào học, hãy thiết lập tài khoản. Chỉ hai bước, khoảng hai phút."}
      </p>

      {inFlow ? <Stepper flow={flow} pending={user.pendingSteps} /> : null}

      <section
        aria-labelledby="buoc-hien-tai"
        className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card sm:p-7"
      >
        {twoFactorSetup?.ok ? (
          <>
            <h2 id="buoc-hien-tai" className="font-heading text-xl">
              Bật xác thực hai lớp
            </h2>
            <p className="mt-1 mb-6 text-sm text-muted">
              Tài khoản quản trị xem được học phí và lương, nên ngoài mật khẩu cần thêm mã 6 số từ
              điện thoại của bạn. Lộ mật khẩu, người khác vẫn không vào được.
            </p>
            <TwoFactorSetupStep
              qrSvg={await QRCode.toString(twoFactorSetup.uri, {
                type: "svg",
                margin: 0,
                errorCorrectionLevel: "M",
              })}
              secret={twoFactorSetup.secret}
              account={twoFactorSetup.account}
              next={next}
            />
          </>
        ) : step === "change_password" ? (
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
              moreSteps={user.pendingSteps.includes("setup_two_factor")}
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

type FlowStep = "change_password" | "accept_terms" | "setup_two_factor";

const STEP_LABEL: Record<FlowStep, string> = {
  change_password: "Đặt mật khẩu mới",
  accept_terms: "Đồng ý điều khoản",
  setup_two_factor: "Bật xác thực hai lớp",
};

/**
 * [VI] Thanh tiến trình 2 hoặc 3 bước. Bước không còn trong danh sách chờ là đã xong (dấu tích); bước chờ đầu tiên là
 *      bước hiện tại (`aria-current`).
 * [EN] Two- or three-step progress bar. Steps no longer pending are done (tick); the first pending one is current
 *      (`aria-current`).
 */
function Stepper({ flow, pending }: { flow: FlowStep[]; pending: readonly string[] }) {
  const currentIndex = flow.findIndex((key) => pending.includes(key));
  return (
    <ol
      className={cx("mt-6 grid gap-3", flow.length === 3 ? "sm:grid-cols-3" : "grid-cols-2")}
      aria-label="Các bước thiết lập"
    >
      {flow.map((key, index) => {
        const item = { key, label: STEP_LABEL[key] };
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
              <span className="block text-xs text-muted">
                Bước {index + 1}/{flow.length}
              </span>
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
