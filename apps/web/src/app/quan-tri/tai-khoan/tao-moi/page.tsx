/**
 * [VI] Trang "Tạo tài khoản" (3A, G1-11). Chủ TT tạo được mọi vai trò; Giáo vụ chỉ tạo GV và HV (chốt 17/12/2026). Tài
 *      khoản HV kèm hồ sơ tối thiểu: ngày sinh, phụ huynh (bắt buộc nếu dưới 18 tuổi). Người khác vào thì 404.
 * [EN] The "Create account" page (3A, G1-11). Owners create any role; staff create teachers and students only (decided
 *      17/12/2026). Student accounts come with a minimal profile: birth date and a guardian (required under 18). Anyone
 *      else gets a 404.
 * @req 3A, 3B, 7, 10
 */
import { accountFormOptions, accountsRuntime } from "@ttt/domain/accounts";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { IdleGuard } from "@/components/idle-guard";
import { requireSession } from "@/lib/session";
import { CreateAccountForm } from "./create-account-form";

export const metadata: Metadata = { title: "Tạo tài khoản" };

const VN_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

/**
 * [VI] Trang tạo tài khoản. / [EN] The create-account page.
 * @req 3A, 10
 */
export default function CreateAccountPage() {
  return (
    <Suspense fallback={<CreateSkeleton />}>
      <CreateScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và lựa chọn của form. / [EN] Reads the session and the form choices.
 * @req 3A, 7
 */
async function CreateScreen() {
  const session = await requireSession();
  const options = await accountFormOptions(await accountsRuntime(), session);
  if (!options.ok) notFound();
  // [VI] Ngày hôm nay theo giờ VN, để tính tuổi trên form. / [EN] Today in VN time, for the age shown on the form.
  const today = VN_DATE.format(new Date());

  return (
    <div className="min-h-dvh">
      <AppHeader displayName={session.user.displayName} />

      <main className="rise mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-10">
        <Link
          href="/quan-tri/tai-khoan"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Tài khoản
        </Link>
        <h1 className="mt-2 font-heading text-3xl leading-tight">Tạo tài khoản</h1>
        <p className="mt-2 max-w-prose text-muted">
          Hệ thống tạo mật khẩu tạm và chỉ hiện một lần. Người dùng phải đổi mật khẩu ở lần đăng
          nhập đầu.
        </p>

        <CreateAccountForm roles={options.roles} branches={options.branches} today={today} />
      </main>

      <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
    </div>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function CreateSkeleton() {
  return (
    <div className="min-h-dvh" aria-hidden>
      <div className="h-16 border-b border-line bg-surface" />
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-24 rounded" />
        <div className="skeleton h-9 w-56 rounded" />
        <div className="skeleton h-4 w-full rounded" />
        <div className="skeleton mt-6 h-[28rem] rounded-card" />
      </div>
    </div>
  );
}
