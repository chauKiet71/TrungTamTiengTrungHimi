/**
 * [VI] Trang chủ sau khi đăng nhập (bản G1-07): thanh trên có tên người dùng và nút đăng xuất, lời chào theo giờ
 *      Việt Nam, vai trò, thời gian tự đăng xuất. G1-10 thêm ô "Đồng ý của phụ huynh" (kèm số HV đang chờ) cho Chủ TT
 *      và Giáo vụ. G1-11 thêm ô "Tài khoản" và cảnh báo Chủ TT khi tài khoản quản trị bị khóa vì sai mật khẩu. Bảng
 *      điều khiển riêng từng vai trò thay phần giữa ở G1-12. G1-15: Chủ TT thấy thêm ô "Tình trạng hệ thống" (xanh/vàng/đỏ,
 *      mục đỏ hiện thành dòng cảnh báo).
 * [EN] Signed-in home page (G1-07 version): top bar with the user's name and a sign-out button, a greeting by
 *      Vietnam time, roles and the idle sign-out time. G1-10 adds a "Parental consent" tile (with the waiting count)
 *      for owners and staff. G1-11 adds an "Accounts" tile and warns owners when an admin account is locked by wrong
 *      passwords. Per-role dashboards replace the middle part in G1-12.
 *      G1-15: owners also see the "System health" tile (green/yellow/red, red items listed as an alert).
 * [VI] G2-07: Chủ TT, Giáo vụ có ô "Học phí" (còn phải thu, quá hạn, số yêu cầu chờ duyệt); HV có thẻ "Cần đóng" kèm
 *      đợt gần hạn nhất.
 * [EN] G2-07: owners and staff get a "Tuition" tile (owed, overdue, pending requests); students get a "To pay" card
 *      with the nearest installment.
 * [VI] G2-13: mọi vai trò thấy dòng nhắc thông báo chưa đọc (tối đa 3 tin mới nhất) ngay dưới lời chào.
 * [EN] G2-13: every role sees an unread-notifications reminder (up to the 3 newest) right under the greeting.
 * @req 3A, 10, 9.1, I.2, I.3, I.4, 3K
 */
import { ROLE_LABEL_VI } from "@ttt/shared";
import {
  attendanceRuntime,
  confirmationCounts,
  teachingToday,
  type TodaySession,
} from "@ttt/domain/attendance";
import {
  accountsRuntime,
  lockedAdminAccounts,
  pendingPhotoCount,
  photoRuntime,
} from "@ttt/domain/accounts";
import {
  homeNotices,
  notificationsRuntime,
  type NotificationView,
} from "@ttt/domain/notifications";
import { opsRuntime, systemHealth } from "@ttt/domain/ops";
import { consentQueue } from "@ttt/domain/students";
import { myTuition, tuitionCounts, tuitionRuntime, type MyTuitionView } from "@ttt/domain/tuition";
import {
  Bell,
  CalendarDays,
  ClipboardCheck,
  GraduationCap,
  ChevronRight,
  ImageIcon,
  MessagesSquare,
  Presentation,
  ShieldCheck,
  UserRoundCheck,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Badge, buttonClass } from "@ttt/ui";
import { LockedAdminsBanner } from "@/components/locked-admins-banner";
import { SystemHealthTile } from "@/components/system-health";
import { attendanceHref, CONFIRM_PAGE } from "@/lib/attendance-messages";
import { NOTIFICATIONS_PAGE, timeAgo } from "@/lib/notification-messages";
import { PHOTO_REVIEW_PAGE } from "@/lib/photo-messages";
import { sessionHref, timeRange, vnDay } from "@/lib/schedule-messages";
import {
  dueText,
  formatVnd,
  installmentLabel,
  MY_TUITION_PAGE,
  TUITION_PAGE,
} from "@/lib/tuition-messages";
import { requireSession } from "@/lib/session";
import { studentsDeps } from "@/lib/runtime";

/**
 * [VI] Số HV đang chờ phụ huynh đồng ý; null khi người xem không phải admin.
 * [EN] Number of students awaiting parental consent; null when the viewer is not an admin.
 */
async function countAwaitingConsent(
  session: Awaited<ReturnType<typeof requireSession>>,
): Promise<number | null> {
  if (!session.user.roles.some((role) => role === "OWNER" || role === "STAFF")) return null;
  const queue = await consentQueue(await studentsDeps(), session);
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
  // [VI] Chỉ Chủ TT nhận cảnh báo (G1-11); người khác nhận danh sách rỗng. / [EN] Owners only (G1-11); others get [].
  const lockedAdmins =
    consentWaiting !== null ? await lockedAdminAccounts(await accountsRuntime(), session) : [];
  // [VI] Chỉ Chủ TT nhận báo cáo (G1-15); người khác nhận null. / [EN] Owners only (G1-15); others get null.
  const health = await systemHealth(opsRuntime(), session);
  // [VI] G2-06: admin thấy số buổi chờ xác nhận, GV thấy buổi dạy hôm nay; người khác nhận null.
  // [EN] G2-06: admins see sessions awaiting confirmation, teachers see today's sessions; others get null.
  // [VI] G2-07: admin thấy số liệu học phí, HV thấy khoản cần đóng của mình. / [EN] G2-07: admins get tuition
  //      figures, students their own amount to pay.
  // [VI] G2-09: admin thấy số ảnh đại diện chờ duyệt. / [EN] G2-09: admins see avatars awaiting review.
  // [VI] G2-13: dòng nhắc thông báo chưa đọc. / [EN] G2-13: the unread notifications line.
  const [confirmCounts, today, tuition, mine, photos, notices] = await Promise.all([
    confirmationCounts(attendanceRuntime(), session),
    teachingToday(attendanceRuntime(), session),
    tuitionCounts(tuitionRuntime(), session),
    user.roles.includes("STUDENT") ? myTuition(tuitionRuntime(), session) : null,
    pendingPhotoCount(photoRuntime(), session),
    homeNotices(notificationsRuntime(), session).catch(() => null),
  ]);
  const upcoming = [
    { icon: CalendarDays, title: "Chuyển khoản QR", body: "Đóng học phí bằng mã VietQR." },
    { icon: MessagesSquare, title: "Tin nhắn", body: "Nhóm chat của lớp và tin nhắn riêng." },
  ];

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm font-semibold tracking-wide text-brand uppercase">
        {user.roles.map((role) => ROLE_LABEL_VI[role]).join(" · ")}
      </p>
      <h1 className="mt-2 font-heading text-3xl leading-tight sm:text-4xl">
        {greeting(new Date())}, {user.displayName}
      </h1>
      <p className="mt-2 max-w-prose text-muted">
        Bảng điều khiển của bạn đang được hoàn thiện. Các mục dưới đây sẽ lần lượt có mặt.
      </p>

      {notices && notices.unread > 0 ? (
        <UnreadNotices unread={notices.unread} latest={notices.latest} />
      ) : null}

      {lockedAdmins.length > 0 ? <LockedAdminsBanner admins={lockedAdmins} showLink /> : null}

      {health !== null ? <SystemHealthTile report={health} /> : null}

      {today !== null ? <TodayTeaching sessions={today} /> : null}

      {mine?.ok ? <StudentTuitionCard view={mine.view} /> : null}

      {consentWaiting !== null ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {tuition !== null ? (
            <AdminTile
              href={tuition.approvals > 0 ? `${TUITION_PAGE}?tab=cho-duyet` : TUITION_PAGE}
              icon={<Wallet className="size-5" aria-hidden />}
              title="Học phí"
              body={
                tuition.outstandingVnd === 0
                  ? "Không còn khoản nào phải thu."
                  : `Còn phải thu ${formatVnd(tuition.outstandingVnd)}${
                      tuition.overdue > 0 ? ` · ${String(tuition.overdue)} khoản quá hạn` : ""
                    }${tuition.approvals > 0 ? ` · ${String(tuition.approvals)} chờ duyệt` : ""}.`
              }
              count={tuition.approvals}
            />
          ) : null}
          {confirmCounts !== null ? (
            <AdminTile
              href={CONFIRM_PAGE}
              icon={<ClipboardCheck className="size-5" aria-hidden />}
              title="Xác nhận buổi dạy"
              body={
                confirmCounts.ready + confirmCounts.blocked === 0
                  ? "Không có buổi nào chờ xác nhận."
                  : `${String(confirmCounts.ready)} buổi chờ xác nhận${
                      confirmCounts.blocked > 0
                        ? ` · ${String(confirmCounts.blocked)} buổi GV chưa điểm danh`
                        : ""
                    }.`
              }
              count={confirmCounts.ready}
            />
          ) : null}
          {photos !== null && photos > 0 ? (
            <AdminTile
              href={PHOTO_REVIEW_PAGE}
              icon={<ImageIcon className="size-5" aria-hidden />}
              title="Duyệt ảnh đại diện"
              body={`${String(photos)} ảnh mới đang chờ duyệt.`}
              count={photos}
            />
          ) : null}
          <AdminTile
            href="/quan-tri/hoc-vien"
            icon={<GraduationCap className="size-5" aria-hidden />}
            title="Học viên"
            body="Hồ sơ, trạng thái học, liên lạc."
          />
          <AdminTile
            href="/quan-tri/giao-vien"
            icon={<Presentation className="size-5" aria-hidden />}
            title="Giáo viên"
            body="Hồ sơ, bằng cấp, hợp đồng."
          />
          <AdminTile
            href="/quan-tri/tai-khoan"
            icon={<Users className="size-5" aria-hidden />}
            title="Tài khoản"
            body="Tạo, khóa, đặt lại mật khẩu."
          />
          <AdminTile
            href="/quan-tri/dong-y-phu-huynh"
            icon={<UserRoundCheck className="size-5" aria-hidden />}
            title="Đồng ý của phụ huynh"
            body={
              consentWaiting === 0
                ? "Không có HV dưới 18 tuổi nào đang chờ."
                : `${String(consentWaiting)} HV dưới 18 tuổi đang chờ, chưa đăng nhập được.`
            }
            count={consentWaiting}
          />
        </div>
      ) : null}

      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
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
          <span className="font-semibold text-ink">Phiên đăng nhập an toàn.</span> Hệ thống tự đăng
          xuất sau {idleMinutes} phút không thao tác. Dùng máy chung thì nhớ bấm Đăng xuất khi xong
          việc.
        </p>
      </div>
    </div>
  );
}

/**
 * [VI] Dòng nhắc thông báo chưa đọc trên trang chủ (I.4, G2-13): số chưa đọc, tối đa 3 tin mới nhất, nút "Xem tất cả".
 *      HV thấy nhắc học phí ở đây ngay khi đăng nhập.
 * [EN] The home-page unread notifications line (I.4, G2-13): unread count, up to the 3 newest, and "See all". Students
 *      see tuition reminders here as soon as they sign in.
 * @req I.4, 3K
 */
function UnreadNotices({
  unread,
  latest,
}: {
  unread: number;
  latest: readonly NotificationView[];
}) {
  const now = new Date();
  return (
    <section
      aria-labelledby="thong-bao-moi"
      data-testid="home-notices"
      className="mt-6 rounded-card border border-brand/25 bg-brand-soft p-4 sm:p-5"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
          <Bell className="size-5" aria-hidden />
        </span>
        <h2 id="thong-bao-moi" className="min-w-0 flex-1 font-semibold">
          Bạn có {unread} thông báo chưa đọc
        </h2>
        <Link
          href={NOTIFICATIONS_PAGE}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          Xem tất cả
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <ul className="mt-3 space-y-1.5 sm:pl-[3.25rem]">
        {latest.map((item) => (
          <li key={item.id} className="text-sm">
            <span className="font-semibold">{item.title}</span>
            <span className="text-muted"> · {timeAgo(item.createdAt, now)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * [VI] Buổi dạy hôm nay của GV (mục 2A, G2-06): giờ, lớp, phòng, trạng thái điểm danh và nút "Điểm danh" khi buổi đã
 *      bắt đầu.
 * [EN] The teacher's sessions today (section 2A, G2-06): time, class, room, attendance state and an "Attendance" button
 *      once the session has started.
 * @req 3F, 3E
 */
function TodayTeaching({ sessions }: { sessions: readonly TodaySession[] }) {
  return (
    <section aria-labelledby="today-title" className="mt-8">
      <h2 id="today-title" className="font-heading text-xl">
        Buổi dạy hôm nay
      </h2>
      {sessions.length === 0 ? (
        <p className="mt-2 text-muted">Hôm nay bạn không có buổi dạy nào.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {sessions.map((item) => (
            <li
              key={item.sessionId}
              className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {item.className}{" "}
                  <span className="font-normal text-muted">· Bài {item.lessonNo}</span>
                </p>
                <p className="text-sm text-muted">
                  <span className="tabular-nums">{timeRange(item.startsAt, item.endsAt)}</span> ·{" "}
                  {item.online ? "Trực tuyến" : `Phòng ${item.room ?? "?"}`}
                </p>
              </div>
              {item.state === "cancelled" ? (
                <Badge tone="neutral">Đã nghỉ</Badge>
              ) : item.state === "confirmed" ? (
                <Badge tone="success">Đã xác nhận</Badge>
              ) : item.taken ? (
                <Badge tone="info">Đã điểm danh</Badge>
              ) : null}
              {item.state === "open" ? (
                <Link
                  href={attendanceHref(item.sessionId)}
                  className={buttonClass({
                    variant: item.taken ? "secondary" : "primary",
                    size: "sm",
                  })}
                >
                  {item.taken ? "Sửa điểm danh" : "Điểm danh"}
                </Link>
              ) : (
                <Link
                  href={sessionHref(item.sessionId)}
                  className={buttonClass({ variant: "ghost", size: "sm" })}
                >
                  Chi tiết
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * [VI] Thẻ "Cần đóng" của HV ở trang chủ (I.3): tổng còn phải đóng, đợt gần hạn nhất (đỏ khi quá hạn), lối vào trang
 *      Học phí. Đóng đủ thì báo xanh.
 * [EN] The student's "To pay" card on the home page (I.3): total owed, the nearest installment (red when overdue), a
 *      link to the Tuition page. Fully paid shows green.
 * @req I.3
 */
function StudentTuitionCard({ view }: { view: MyTuitionView }) {
  if (view.charges.length === 0) return null;
  const next = view.next;
  const overdue = view.overdueVnd > 0;
  return (
    <Link
      href={MY_TUITION_PAGE}
      className="group mt-8 flex items-center gap-4 rounded-card bg-ink p-5 text-surface shadow-card"
    >
      <span
        className={
          overdue
            ? "grid size-11 shrink-0 place-items-center rounded-full bg-danger text-white"
            : "grid size-11 shrink-0 place-items-center rounded-full bg-surface/15"
        }
      >
        <Wallet className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-surface/70">
          {view.dueVnd > 0 ? "Học phí cần đóng" : "Học phí"}
        </span>
        <span className="block font-heading text-2xl font-black tabular-nums">
          {view.dueVnd > 0 ? formatVnd(view.dueVnd) : "Đã đóng đủ"}
        </span>
        {next ? (
          <span
            className={overdue ? "block text-sm font-semibold" : "block text-sm text-surface/80"}
          >
            {installmentLabel(next.seq, next.count)} · {dueText(next.dueOn, vnDay(new Date()))}
          </span>
        ) : null}
      </span>
      <ChevronRight
        className="size-5 text-surface/70 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden
      />
    </Link>
  );
}

/**
 * [VI] Ô lối vào một màn hình quản trị, có số đếm nếu cần. / [EN] Entry tile for an admin screen, with an optional count.
 * @req 10
 */
function AdminTile({
  href,
  icon,
  title,
  body,
  count = 0,
}: {
  href: string;
  icon: ReactNode;
  title: string;
  body: string;
  count?: number;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-4 rounded-card border border-line bg-surface p-5 shadow-card transition-colors duration-150 hover:border-brand/40"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{body}</span>
      </span>
      {count > 0 ? (
        <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-sm font-bold text-warning">
          {count}
        </span>
      ) : null}
      <ChevronRight
        className="size-5 text-muted transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden
      />
    </Link>
  );
}

/**
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function HomeSkeleton() {
  return (
    <div aria-hidden>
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
