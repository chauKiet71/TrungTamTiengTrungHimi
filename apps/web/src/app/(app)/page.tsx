/**
 * [VI] Trang chủ "việc cần làm" của cả 4 vai trò (mục 2A.2, G2-10). Mở app là thấy việc của mình hôm nay, mỗi thẻ có
 *      sẵn nút hành động:
 *      - Chủ TT: ô Tình trạng hệ thống (G1-15), hàng số liệu (đã thu tháng này so tháng trước, còn phải thu, quá hạn,
 *        lớp đang học), "Việc chờ duyệt" duyệt ngay trên thẻ, "Việc hôm nay", "Các lớp đang học", lối tắt.
 *      - Giáo vụ: hàng số liệu, "Việc hôm nay" (buổi chờ xác nhận, giao dịch chưa khớp/cần xử lý, công nợ quá hạn, ảnh
 *        chờ duyệt, phụ huynh chưa đồng ý), "Các lớp đang học", lối tắt. Lịch hẹn lead (G2B) và buổi dời vì nghỉ lễ
 *        (G2-19) thêm thẻ vào cùng danh sách.
 *      - GV: buổi dạy hôm nay với nút "Điểm danh", các buổi sắp tới.
 *      - HV: buổi học tới, thẻ học phí có nút "Đóng học phí" mở thẳng mã QR, chuyên cần, tài liệu mới.
 *      Mọi vai trò: dòng nhắc thông báo chưa đọc (G2-13), cảnh báo tài khoản quản trị bị khóa (G1-11, Chủ TT).
 *      Người có nhiều vai trò thấy đủ các khối của từng vai trò.
 * [EN] The "to-do" home page for all 4 roles (section 2A.2, G2-10). Opening the app shows today's own work; every
 *      card carries its action:
 *      - Owner: System health tile (G1-15), figures row (collected this month vs last, still owed, overdue, running
 *        classes), "Awaiting approval" decided on the card, "Today", "Running classes", shortcuts.
 *      - Staff: figures row, "Today" (sessions to confirm, unmatched/needs-review transfers, overdue debts, avatars to
 *        review, parental consent), "Running classes", shortcuts. Lead appointments (G2B) and holiday-moved sessions
 *        (G2-19) add cards to the same list.
 *      - Teacher: today's sessions with "Attendance", upcoming sessions.
 *      - Student: next lesson, the tuition card whose "Pay tuition" opens the QR directly, attendance, new materials.
 *      Everyone: the unread notifications line (G2-13); owners also see locked admin accounts (G1-11).
 *      People with several roles see every role's blocks.
 * @req 3A, 10, 9.1, I.1, I.2, I.3, I.4, I.5, 3E, 3F, 3H, 3K
 * @see implementation-plan 2A.2, 2A.4
 */
import { ROLE_LABEL_VI } from "@ttt/shared";
import {
  attendanceRuntime,
  classOverview,
  confirmationCounts,
  myAttendance,
  teachingToday,
} from "@ttt/domain/attendance";
import {
  accountsRuntime,
  lockedAdminAccounts,
  pendingPhotoCount,
  photoRuntime,
} from "@ttt/domain/accounts";
import { classesRuntime, upcomingSessions } from "@ttt/domain/classes";
import { holidayImpactCount, scheduleRuntime } from "@ttt/domain/schedule";
import { academicRuntime, expiringReservationCount, makeupTaskCounts } from "@ttt/domain/academic";
import { leadsRuntime, myAppointmentsToday, myNewLeadCount } from "@ttt/domain/leads";
import { materialsRuntime, myMaterialClasses } from "@ttt/domain/materials";
import {
  homeNotices,
  notificationsRuntime,
  type NotificationView,
} from "@ttt/domain/notifications";
import { opsRuntime, systemHealth } from "@ttt/domain/ops";
import { bankReviewCounts, bankTransactionList, paymentsRuntime } from "@ttt/domain/payments";
import { consentQueue } from "@ttt/domain/students";
import {
  approvalQueue,
  myTuition,
  paymentOptions,
  refundTaskCounts,
  tuitionCounts,
  tuitionRuntime,
} from "@ttt/domain/tuition";
import { NoticeBox } from "@ttt/ui";
import { Bell, ChevronRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  ApprovalsSection,
  ClassesSection,
  FiguresRow,
  ShortcutsRow,
  TodaySection,
  todayTasks,
} from "@/components/home/admin-sections";
import {
  AttendanceCard,
  NewMaterials,
  NextLessonCard,
  StudentTuitionCard,
  TodayTeaching,
  UpcomingList,
} from "@/components/home/personal-sections";
import { LockedAdminsBanner } from "@/components/locked-admins-banner";
import { SystemHealthTile } from "@/components/system-health";
import { HOME_DONE, vnLongDate } from "@/lib/home-messages";
import { NOTIFICATIONS_PAGE, timeAgo } from "@/lib/notification-messages";
import { vnDay } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";
import { studentsDeps } from "@/lib/runtime";

type Session = Awaited<ReturnType<typeof requireSession>>;

/**
 * [VI] Số HV đang chờ phụ huynh đồng ý; null khi người xem không phải admin.
 * [EN] Number of students awaiting parental consent; null when the viewer is not an admin.
 */
async function countAwaitingConsent(session: Session): Promise<number | null> {
  if (!session.user.roles.some((role) => role === "OWNER" || role === "STAFF")) return null;
  const queue = await consentQueue(await studentsDeps(), session);
  return queue.ok ? queue.awaiting.length : null;
}

/**
 * [VI] Trang chủ: khung tĩnh hiện ngay, phần theo người dùng chạy trong Suspense. `?xong=` hiện lời báo sau khi Chủ TT
 *      duyệt ngay trên trang chủ.
 * [EN] Home page: the static frame shows at once; the per-user part streams in behind Suspense. `?xong=` shows a notice
 *      after an owner decides right on the home page.
 * @req 3A, 10
 */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const doneKey = typeof query.xong === "string" ? query.xong : undefined;
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home done={doneKey ? (HOME_DONE[doneKey] ?? null) : null} />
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
 * [VI] Nội dung theo người dùng. Hết phiên thì requireSession chuyển về trang đăng nhập. Mỗi hàm domain tự kiểm quyền
 *      và trả null khi người xem không được thấy; trang chỉ bỏ qua lời gọi không cần cho vai trò để đỡ truy vấn.
 * [EN] Per-user content. An ended session makes requireSession redirect to sign-in. Each domain function checks
 *      rights itself and returns null when the viewer may not see it; the page only skips calls a role never needs.
 */
async function Home({ done }: { done: string | null }) {
  const session = await requireSession();
  const { user } = session;
  const roles = user.roles;
  const isOwner = roles.includes("OWNER");
  const isAdmin = isOwner || roles.includes("STAFF");
  const isTeacher = roles.includes("TEACHER");
  const isStudent = roles.includes("STUDENT");
  const now = new Date();
  const idleMinutes = Math.round(session.idleTimeoutSeconds / 60);

  const [
    consentWaiting,
    health,
    confirmCounts,
    today,
    tuition,
    mine,
    photos,
    notices,
    bank,
    approvals,
    refunds,
    classes,
    upcoming,
    attendance,
    materials,
    options,
    holidayCount,
    makeupCounts,
    refundCounts,
    expiringCount,
    leadAppointments,
    freshLeads,
  ] = await Promise.all([
    countAwaitingConsent(session),
    systemHealth(opsRuntime(), session),
    isAdmin ? confirmationCounts(attendanceRuntime(), session) : null,
    isTeacher ? teachingToday(attendanceRuntime(), session) : null,
    isAdmin ? tuitionCounts(tuitionRuntime(), session) : null,
    isStudent ? myTuition(tuitionRuntime(), session) : null,
    isAdmin ? pendingPhotoCount(photoRuntime(), session) : null,
    homeNotices(notificationsRuntime(), session).catch(() => null),
    isAdmin ? bankReviewCounts(paymentsRuntime(), session) : null,
    isOwner ? approvalQueue(tuitionRuntime(), session) : null,
    isOwner ? bankTransactionList(paymentsRuntime(), session, "review") : null,
    isAdmin ? classOverview(attendanceRuntime(), session) : null,
    isTeacher || isStudent ? upcomingSessions(classesRuntime(), session, 6) : [],
    isStudent ? myAttendance(attendanceRuntime(), session) : null,
    isStudent ? myMaterialClasses(materialsRuntime(), session) : null,
    isStudent ? paymentOptions(tuitionRuntime()) : null,
    isAdmin ? holidayImpactCount(scheduleRuntime(), session).catch(() => null) : null,
    isAdmin ? makeupTaskCounts(academicRuntime(), session).catch(() => null) : null,
    isAdmin ? refundTaskCounts(tuitionRuntime().db).catch(() => null) : null,
    isAdmin ? expiringReservationCount(academicRuntime().db, now).catch(() => null) : null,
    // [VI] G2B-02: lịch hẹn và lead mới của tôi. / [EN] G2B-02: my appointments and new leads.
    isAdmin ? myAppointmentsToday(leadsRuntime(), session).catch(() => null) : null,
    isAdmin ? myNewLeadCount(leadsRuntime(), session).catch(() => null) : null,
  ]);
  // [VI] Chủ TT nhận danh sách (G1-11); người khác nhận rỗng. / [EN] Owners get the list (G1-11); others [].
  const lockedAdmins = isAdmin ? await lockedAdminAccounts(await accountsRuntime(), session) : [];

  const tasks = todayTasks({
    confirm: confirmCounts,
    bank,
    overdue: tuition?.overdue ?? null,
    photos,
    consent: consentWaiting,
    holidays: holidayCount,
    makeups: makeupCounts,
    leads:
      leadAppointments || freshLeads
        ? {
            appointments: leadAppointments?.length ?? 0,
            overdue: leadAppointments?.filter((item) => item.overdue).length ?? 0,
            fresh: freshLeads ?? 0,
          }
        : null,
    academic:
      refundCounts || expiringCount
        ? {
            // [VI] Chỉ Chủ TT duyệt hoàn phí. / [EN] Only owners approve refunds.
            refundsToDecide: isOwner ? (refundCounts?.proposed ?? 0) : 0,
            refundsToPay: refundCounts?.approved ?? 0,
            expiring: expiringCount ?? 0,
          }
        : null,
  });
  const decidable = approvals?.ok && approvals.canDecide ? approvals.rows : [];
  const refundRows = refunds?.ok
    ? refunds.rows.filter((row) => row.tx.resolution === "REFUND_PROPOSED")
    : [];
  // [VI] GV: buổi sắp tới không tính hôm nay (đã có khối riêng). / [EN] Teachers: upcoming excludes today (own block).
  const todayKey = vnDay(now);
  const teacherUpcoming = upcoming.filter((entry) => vnDay(entry.startsAt) !== todayKey);

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <p className="text-sm font-semibold tracking-wide text-brand uppercase">
        {roles.map((role) => ROLE_LABEL_VI[role]).join(" · ")}
      </p>
      <h1 className="mt-2 font-heading text-3xl leading-tight sm:text-4xl">
        {greeting(now)}, {user.displayName}
      </h1>
      <p className="mt-1 text-muted">{vnLongDate(now)}</p>

      {done ? (
        <div className="mt-5">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}

      {notices && notices.unread > 0 ? (
        <UnreadNotices unread={notices.unread} latest={notices.latest} />
      ) : null}

      {lockedAdmins.length > 0 ? <LockedAdminsBanner admins={lockedAdmins} showLink /> : null}

      {health !== null ? <SystemHealthTile report={health} /> : null}

      {isAdmin && tuition ? (
        <FiguresRow tuition={tuition} activeClasses={classes?.total ?? null} now={now} />
      ) : null}

      {isOwner && approvals?.ok ? (
        <ApprovalsSection approvals={decidable} refunds={refundRows} />
      ) : null}

      {isAdmin ? <TodaySection tasks={tasks} /> : null}

      {isAdmin && classes ? <ClassesSection rows={classes.rows} total={classes.total} /> : null}

      {isAdmin ? <ShortcutsRow owner={isOwner} /> : null}

      {today !== null ? <TodayTeaching sessions={today} /> : null}
      {isTeacher ? (
        <UpcomingList title="Buổi dạy sắp tới" entries={teacherUpcoming} showTeacher={false} />
      ) : null}

      {isStudent && !isTeacher ? <NextLessonCard entry={upcoming[0] ?? null} now={now} /> : null}
      {mine?.ok ? (
        <StudentTuitionCard view={mine.view} canTransfer={options?.bank != null} now={now} />
      ) : null}
      {isStudent && !isTeacher && upcoming.length > 1 ? (
        <UpcomingList title="Các buổi tiếp theo" entries={upcoming.slice(1)} showTeacher />
      ) : null}
      {attendance ? <AttendanceCard classes={attendance} /> : null}
      {materials ? <NewMaterials classes={materials} now={now} /> : null}

      <div className="mt-8 flex items-start gap-3 rounded-card border border-line bg-surface-2 p-5">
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
 * [VI] Khung chờ giống bố cục thật. / [EN] Placeholder matching the real layout.
 */
function HomeSkeleton() {
  return (
    <div aria-hidden>
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
        <div className="skeleton h-4 w-32 rounded" />
        <div className="skeleton h-10 w-2/3 rounded" />
        <div className="grid gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="skeleton h-28 rounded-card" />
          ))}
        </div>
        <div className="skeleton h-48 rounded-card" />
      </div>
    </div>
  );
}
