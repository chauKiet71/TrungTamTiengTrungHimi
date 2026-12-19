/**
 * [VI] Các khối trang chủ của GV và HV (mục 2A.2, G2-10), thiết kế cho điện thoại 360px trước:
 *      - GV: buổi dạy hôm nay với nút "Điểm danh" (G2-06), các buổi sắp tới trong 14 ngày.
 *      - HV: buổi học tới (đang học / còn bao nhiêu phút / hôm nay / ngày mai), thẻ học phí với nút "Đóng học phí" mở
 *        thẳng trang mã QR (1 chạm tới QR, chỉ tiêu ≤ 2 chạm), chuyên cần gộp các lớp, tài liệu mới trong 7 ngày.
 *      Nút "Vào lớp" cho buổi online có ở G4-02 (phòng học LiveKit); trước đó nút mở trang buổi học.
 *      Chỉ hiển thị, dữ liệu do trang chủ đọc sẵn.
 * [EN] Teacher and student home blocks (section 2A.2, G2-10), designed for 360px phones first:
 *      - Teacher: today's sessions with "Attendance" (G2-06), upcoming sessions within 14 days.
 *      - Student: next lesson (running / minutes left / today / tomorrow), the tuition card whose "Pay tuition" button
 *        opens the QR page directly (1 tap to the QR, target ≤ 2), attendance across classes, materials from the last
 *        7 days.
 *      The "Join class" button for online lessons arrives with G4-02 (LiveKit rooms); until then the button opens the
 *      session page. Render only; the home page loads the data.
 * @req 10, 3E, 3F, 3H, I.3
 * @see implementation-plan 2A.2, 2A.4
 */
import type { ClassAttendance, TodaySession } from "@ttt/domain/attendance";
import type { TimetableEntry } from "@ttt/domain/classes";
import type { MaterialClassRow } from "@ttt/domain/materials";
import type { MyTuitionView } from "@ttt/domain/tuition";
import { Badge, buttonClass, cx, Progress, Section } from "@ttt/ui";
import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  FileText,
  MapPin,
  MonitorPlay,
  QrCode,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { attendanceHref } from "@/lib/attendance-messages";
import { MY_CLASSES_PAGE } from "@/lib/class-messages";
import { isFreshMaterial, lessonWhen, overallRate, rateText, rateTone } from "@/lib/home-messages";
import { classMaterialsHref, MATERIALS_PAGE } from "@/lib/material-messages";
import { transferHref } from "@/lib/payment-messages";
import { sessionHref, shortWhen, TIMETABLE_PAGE, timeRange, vnDay } from "@/lib/schedule-messages";
import { dueText, formatVnd, installmentLabel, MY_TUITION_PAGE } from "@/lib/tuition-messages";

/** [VI] Nơi học của một buổi. / [EN] Where a lesson takes place. */
function placeText(online: boolean, room: string | null): string {
  return online ? "Trực tuyến" : `Phòng ${room ?? "?"}`;
}

/**
 * [VI] Buổi dạy hôm nay của GV (mục 2A, G2-06): giờ, lớp, phòng, trạng thái điểm danh và nút "Điểm danh" khi buổi đã
 *      bắt đầu.
 * [EN] The teacher's sessions today (section 2A, G2-06): time, class, room, attendance state and an "Attendance" button
 *      once the session has started.
 * @req 3F, 3E
 */
export function TodayTeaching({ sessions }: { sessions: readonly TodaySession[] }) {
  return (
    <Section
      title="Buổi dạy hôm nay"
      icon={CalendarDays}
      count={sessions.length}
      className="mt-6"
      state={sessions.length === 0 ? "empty" : "ready"}
      empty={{
        illustration: "calendar",
        title: "Hôm nay bạn không có buổi dạy nào",
        hint: "Các buổi sắp tới hiện ngay bên dưới.",
      }}
    >
      <ul className="space-y-3">
        {sessions.map((item) => (
          <li
            key={item.sessionId}
            className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface-2/40 p-4"
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {item.className}{" "}
                <span className="font-normal text-muted">· Bài {item.lessonNo}</span>
              </p>
              <p className="text-sm text-muted">
                <span className="tabular-nums">{timeRange(item.startsAt, item.endsAt)}</span> ·{" "}
                {placeText(item.online, item.room)}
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
    </Section>
  );
}

/**
 * [VI] Danh sách buổi sắp tới (GV: sau hôm nay; HV: sau buổi đầu tiên). / [EN] Upcoming sessions list.
 * @req 3E
 */
export function UpcomingList({
  title,
  entries,
  showTeacher,
}: {
  title: string;
  entries: readonly TimetableEntry[];
  showTeacher: boolean;
}) {
  return (
    <Section
      title={title}
      icon={CalendarClock}
      className="mt-6"
      state={entries.length === 0 ? "empty" : "ready"}
      empty={{
        illustration: "calendar",
        title: "Không có buổi nào trong 14 ngày tới",
        hint: "Xem cả thời khóa biểu ở trang Lịch học.",
      }}
      action={
        <Link
          href={TIMETABLE_PAGE}
          className="inline-flex min-h-11 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          Lịch học
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      }
    >
      <ul className="divide-y divide-line">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link
              href={sessionHref(entry.id)}
              className="flex min-h-11 items-center gap-3 py-3 hover:bg-surface-2/60"
            >
              <span className="w-24 shrink-0 text-sm font-semibold tabular-nums">
                {shortWhen(entry.startsAt)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {entry.className}
                  <span className="font-normal text-muted"> · Bài {entry.lessonNo}</span>
                </span>
                <span className="block truncate text-sm text-muted">
                  {placeText(entry.online, entry.room)}
                  {showTeacher && entry.teacherName ? ` · ${entry.teacherName}` : ""}
                </span>
              </span>
              {entry.guest ? <Badge tone="success">Học bù</Badge> : null}
              {entry.moved ? <Badge tone="warning">Đã dời</Badge> : null}
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * [VI] Thẻ "Buổi học tới" nổi bật của HV, có nút mở buổi học. Không có buổi nào thì hướng dẫn xem lớp của tôi.
 * [EN] The student's prominent "Next lesson" card with a button to the session. With none, points to My classes.
 * @req 3E, 10
 */
export function NextLessonCard({ entry, now }: { entry: TimetableEntry | null; now: Date }) {
  if (!entry) {
    return (
      <section
        aria-labelledby="next-lesson"
        className="mt-6 rounded-card border border-dashed border-line bg-surface p-5"
      >
        <h2 id="next-lesson" className="font-heading text-lg">
          Buổi học tới
        </h2>
        <p className="mt-1 text-sm text-muted">
          Bạn chưa có buổi học nào trong 14 ngày tới. Khi lớp mở, lịch sẽ hiện ở đây.
        </p>
        <Link
          href={MY_CLASSES_PAGE}
          className={cx(buttonClass({ variant: "secondary", size: "sm" }), "mt-3")}
        >
          Lớp của tôi
        </Link>
      </section>
    );
  }
  const when = lessonWhen(entry.startsAt, entry.endsAt, now);
  const running = when === "Đang học";
  return (
    <section
      aria-labelledby="next-lesson"
      data-testid="home-next-lesson"
      className="mt-6 rounded-card border border-line bg-surface p-5 shadow-card"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="next-lesson" className="text-sm font-semibold tracking-wide text-muted uppercase">
          Buổi học tới
        </h2>
        {when ? <Badge tone={running ? "success" : "brand"}>{when}</Badge> : null}
      </div>
      <p className="mt-2 font-heading text-2xl leading-tight">{entry.className}</p>
      <p className="mt-1 text-muted">
        Bài {entry.lessonNo} ·{" "}
        <span className="tabular-nums">
          {shortWhen(entry.startsAt)}, {timeRange(entry.startsAt, entry.endsAt)}
        </span>
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
        {entry.online ? (
          <MonitorPlay className="size-4" aria-hidden />
        ) : (
          <MapPin className="size-4" aria-hidden />
        )}
        {placeText(entry.online, entry.room)}
        {entry.teacherName ? ` · GV ${entry.teacherName}` : ""}
      </p>
      <Link
        href={sessionHref(entry.id)}
        className={cx(
          buttonClass({ variant: running ? "primary" : "secondary" }),
          "mt-4 w-full sm:w-auto",
        )}
      >
        {entry.online ? "Mở buổi học trực tuyến" : "Xem buổi học"}
      </Link>
    </section>
  );
}

/**
 * [VI] Thẻ học phí của HV (I.3): tổng còn phải đóng, đợt gần hạn nhất (đỏ khi quá hạn); nút "Đóng học phí" mở thẳng
 *      trang mã QR khi trung tâm bật chuyển khoản, không thì mở trang Học phí. Đóng đủ thì báo xanh.
 * [EN] The student's tuition card (I.3): total owed, nearest installment (red when overdue); "Pay tuition" opens the
 *      QR page directly when transfers are on, otherwise the Tuition page. Fully paid shows green.
 * @req I.3, I.5
 */
export function StudentTuitionCard({
  view,
  canTransfer,
  now,
}: {
  view: MyTuitionView;
  canTransfer: boolean;
  now: Date;
}) {
  if (view.charges.length === 0) return null;
  const next = view.next;
  const overdue = view.overdueVnd > 0;
  const owing = view.dueVnd > 0 && next !== null && next.remainingVnd > 0;
  return (
    <section
      aria-labelledby="my-tuition"
      data-testid="home-tuition"
      className="mt-6 rounded-card bg-ink p-5 text-surface shadow-card"
    >
      <div className="flex items-center gap-4">
        <span
          className={cx(
            "grid size-11 shrink-0 place-items-center rounded-full",
            overdue ? "bg-danger text-white" : "bg-surface/15",
          )}
        >
          <Wallet className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="my-tuition" className="text-sm text-surface/70">
            {view.dueVnd > 0 ? "Học phí cần đóng" : "Học phí"}
          </h2>
          <p className="font-heading text-2xl font-black tabular-nums">
            {view.dueVnd > 0 ? formatVnd(view.dueVnd) : "Đã đóng đủ"}
          </p>
          {next ? (
            <p className={overdue ? "text-sm font-semibold" : "text-sm text-surface/80"}>
              {installmentLabel(next.seq, next.count)} · {dueText(next.dueOn, vnDay(now))}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {owing && canTransfer ? (
          <Link
            href={transferHref(next.id)}
            data-testid="home-pay"
            className={cx(buttonClass({ variant: "primary" }), "flex-1 sm:flex-none")}
          >
            <QrCode className="size-5" aria-hidden />
            Đóng học phí {formatVnd(next.remainingVnd)}
          </Link>
        ) : null}
        <Link
          href={MY_TUITION_PAGE}
          className="inline-flex min-h-11 items-center gap-1 rounded-ctl px-3 text-sm font-semibold text-surface/90 hover:text-surface hover:underline"
        >
          Chi tiết học phí
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

/** [VI] Màu thanh theo tỷ lệ. / [EN] Bar colour by rate. */
function barTone(rate: number | null): "brand" | "success" | "warning" | "danger" {
  const tone = rateTone(rate);
  return tone === "neutral" || tone === "info" || tone === "brand" ? "brand" : tone;
}

/**
 * [VI] Chuyên cần của HV: tỷ lệ gộp mọi lớp và thanh từng lớp (tối đa 3). / [EN] The student's attendance: overall
 *      rate and a bar per class (up to 3).
 * @req 3F
 */
export function AttendanceCard({ classes }: { classes: readonly ClassAttendance[] }) {
  const rate = overallRate(classes);
  return (
    <Section
      title="Chuyên cần"
      icon={TrendingUp}
      className="mt-6"
      state={classes.length === 0 ? "empty" : "ready"}
      empty={{ illustration: "calendar", title: "Bạn chưa vào lớp nào" }}
      action={<Badge tone={rateTone(rate)}>{rateText(rate)}</Badge>}
    >
      <ul className="space-y-3" data-testid="home-attendance">
        {classes.slice(0, 3).map((item) => (
          <li key={item.classId}>
            <Progress
              value={item.rate ?? 0}
              label={`${item.className}${item.rate === null ? " (chưa điểm danh)" : ""}`}
              tone={barTone(item.rate)}
            />
            <p className="mt-1 text-xs text-muted">
              Có mặt {item.counts.present + item.counts.late}/{item.counts.total} buổi
              {item.counts.excused > 0 ? ` · ${String(item.counts.excused)} buổi vắng có phép` : ""}
            </p>
          </li>
        ))}
      </ul>
      <Link
        href={MY_CLASSES_PAGE}
        className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand hover:underline"
      >
        Xem từng buổi
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </Section>
  );
}

/**
 * [VI] Tài liệu mới đăng trong 7 ngày qua theo lớp; không có thì vẫn có lối vào trang Tài liệu.
 * [EN] Materials posted in the last 7 days by class; with none, still links to the Materials page.
 * @req 3H
 */
export function NewMaterials({
  classes,
  now,
}: {
  classes: readonly MaterialClassRow[];
  now: Date;
}) {
  const fresh = classes.filter((row) => isFreshMaterial(row.latestAt, now));
  return (
    <Section
      title="Tài liệu mới"
      icon={BookOpen}
      count={fresh.length}
      className="mt-6"
      state={fresh.length === 0 ? "empty" : "ready"}
      empty={{
        illustration: "inbox",
        title: "Tuần này chưa có tài liệu mới",
        action: (
          <Link href={MATERIALS_PAGE} className={buttonClass({ variant: "secondary", size: "sm" })}>
            Mở trang Tài liệu
          </Link>
        ),
      }}
    >
      <ul className="divide-y divide-line">
        {fresh.map((row) => (
          <li key={row.id}>
            <Link
              href={classMaterialsHref(row.id)}
              className="flex min-h-11 items-center gap-3 py-3 hover:bg-surface-2/60"
            >
              <FileText className="size-5 shrink-0 text-brand" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{row.name}</span>
                <span className="block text-sm text-muted">
                  {row.count} tài liệu
                  {row.latestAt ? ` · mới đăng ${shortWhen(row.latestAt)}` : ""}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
