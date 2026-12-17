/**
 * [VI] Trang chủ sau khi đăng nhập (bản G1-07): thanh trên có tên người dùng và nút đăng xuất, lời chào theo giờ
 *      Việt Nam, vai trò, thời gian tự đăng xuất. Bảng điều khiển riêng từng vai trò thay phần giữa ở G1-12.
 * [EN] Signed-in home page (G1-07 version): top bar with the user's name and a sign-out button, a greeting by
 *      Vietnam time, roles and the idle sign-out time. Per-role dashboards replace the middle part in G1-12.
 * @req 3A, 10
 */
import { ROLE_LABEL_VI } from "@ttt/shared";
import { CalendarDays, LogOut, MessagesSquare, ShieldCheck, Wallet } from "lucide-react";
import { Suspense } from "react";
import { IdleGuard } from "@/components/idle-guard";
import { BrandSeal, Button } from "@/components/ui";
import { signOutAction } from "@/lib/auth-actions";
import { requireSession } from "@/lib/session";

/**
 * [VI] Trang chủ: khung tĩnh hiện ngay, phần theo người dùng chạy trong Suspense.
 * [EN] Home page: the static frame shows at once; the per-user part streams in behind Suspense.
 * @req 3A, 10
 */
export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

/**
 * [VI] Lời chào theo giờ Việt Nam. / [EN] Greeting by Vietnam local time.
 */
function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(now),
  );
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  if (hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

/**
 * [VI] Nội dung theo người dùng. Hết phiên thì requireSession chuyển về trang đăng nhập.
 * [EN] Per-user content. An ended session makes requireSession redirect to sign-in.
 */
async function Home() {
  const session = await requireSession();
  const { user } = session;
  const idleMinutes = Math.round(session.idleTimeoutSeconds / 60);
  const upcoming = [
    { icon: CalendarDays, title: "Lịch học", body: "Thời khóa biểu theo tuần và tháng." },
    { icon: MessagesSquare, title: "Tin nhắn", body: "Nhóm chat của lớp và tin nhắn riêng." },
    { icon: Wallet, title: "Học phí", body: "Khoản cần đóng, mã QR chuyển khoản." },
  ];

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandSeal size={36} />
            <span className="truncate font-heading text-lg">Trung tâm tiếng Trung</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">{user.displayName}</span>
            <form action={signOutAction}>
              <Button type="submit" variant="ghost" aria-label="Đăng xuất">
                <LogOut className="size-5" aria-hidden />
                <span className="hidden sm:inline">Đăng xuất</span>
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <p className="text-sm font-semibold tracking-wide text-brand uppercase">
          {user.roles.map((role) => ROLE_LABEL_VI[role]).join(" · ")}
        </p>
        <h1 className="mt-2 font-heading text-3xl leading-tight sm:text-4xl">
          {greeting(new Date())}, {user.displayName}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          Bảng điều khiển của bạn đang được hoàn thiện. Các mục dưới đây sẽ lần lượt có mặt.
        </p>

        <ul className="mt-8 grid gap-4 sm:grid-cols-3">
          {upcoming.map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-card border border-line bg-surface p-5 shadow-card">
              <Icon className="size-6 text-brand" aria-hidden />
              <p className="mt-3 font-semibold">{title}</p>
              <p className="mt-1 text-sm text-muted">{body}</p>
              <p className="mt-3 inline-block rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-muted">
                Sắp có
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex items-start gap-3 rounded-card border border-line bg-surface-2 p-5">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink">Phiên đăng nhập an toàn.</span> Hệ thống tự
            đăng xuất sau {idleMinutes} phút không thao tác. Dùng máy chung thì nhớ bấm Đăng xuất
            khi xong việc.
          </p>
        </div>
      </main>

      <IdleGuard idleTimeoutSeconds={session.idleTimeoutSeconds} />
    </div>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function HomeSkeleton() {
  return (
    <div className="min-h-dvh" aria-hidden>
      <div className="h-16 border-b border-line bg-surface" />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-12 sm:px-6">
        <div className="skeleton h-4 w-32 rounded" />
        <div className="skeleton h-10 w-2/3 rounded" />
        <div className="grid gap-4 pt-4 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="skeleton h-36 rounded-card" />
          ))}
        </div>
      </div>
    </div>
  );
}
