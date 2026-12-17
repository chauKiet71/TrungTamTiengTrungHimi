/**
 * [VI] Trang chủ sau khi đăng nhập (bản G1-07): thanh trên có tên người dùng và nút đăng xuất, lời chào theo giờ
 *      Việt Nam, vai trò, thời gian tự đăng xuất. G1-10 thêm ô "Đồng ý của phụ huynh" (kèm số HV đang chờ) cho Chủ TT
 *      và Giáo vụ. Bảng điều khiển riêng từng vai trò thay phần giữa ở G1-12.
 * [EN] Signed-in home page (G1-07 version): top bar with the user's name and a sign-out button, a greeting by
 *      Vietnam time, roles and the idle sign-out time. G1-10 adds a "Parental consent" tile (with the waiting count)
 *      for owners and staff. Per-role dashboards replace the middle part in G1-12.
 * @req 3A, 10
 */
import { ROLE_LABEL_VI } from "@ttt/shared";
import { consentQueue, studentsRuntime } from "@ttt/domain/students";
import {
  CalendarDays,
  ChevronRight,
  MessagesSquare,
  ShieldCheck,
  UserRoundCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { IdleGuard } from "@/components/idle-guard";
import { requireSession } from "@/lib/session";

/**
 * [VI] Số HV đang chờ phụ huynh đồng ý; null khi người xem không phải admin.
 * [EN] Number of students awaiting parental consent; null when the viewer is not an admin.
 */
async function countAwaitingConsent(
  session: Awaited<ReturnType<typeof requireSession>>,
): Promise<number | null> {
  if (!session.user.roles.some((role) => role === "OWNER" || role === "STAFF")) return null;
  const queue = await consentQueue(await studentsRuntime(), session);
  return queue.ok ? queue.awaiting.length : null;
}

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
  // [VI] Chỉ admin thấy ô đồng ý phụ huynh (G1-10). / [EN] Only admins see the parental consent tile (G1-10).
  const consentWaiting = await countAwaitingConsent(session);
  const upcoming = [
    { icon: CalendarDays, title: "Lịch học", body: "Thời khóa biểu theo tuần và tháng." },
    { icon: MessagesSquare, title: "Tin nhắn", body: "Nhóm chat của lớp và tin nhắn riêng." },
    { icon: Wallet, title: "Học phí", body: "Khoản cần đóng, mã QR chuyển khoản." },
  ];

  return (
    <div className="min-h-dvh">
      <AppHeader displayName={user.displayName} />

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

        {consentWaiting !== null ? (
          <Link
            href="/quan-tri/dong-y-phu-huynh"
            className="group mt-8 flex items-center gap-4 rounded-card border border-line bg-surface p-5 shadow-card transition-colors duration-150 hover:border-brand/40"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
              <UserRoundCheck className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Đồng ý của phụ huynh</span>
              <span className="block text-sm text-muted">
                {consentWaiting === 0
                  ? "Không có HV dưới 18 tuổi nào đang chờ."
                  : `${String(consentWaiting)} HV dưới 18 tuổi đang chờ, chưa đăng nhập được.`}
              </span>
            </span>
            {consentWaiting > 0 ? (
              <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-sm font-bold text-warning">
                {consentWaiting}
              </span>
            ) : null}
            <ChevronRight
              className="size-5 text-muted transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
              aria-hidden
            />
          </Link>
        ) : null}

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
