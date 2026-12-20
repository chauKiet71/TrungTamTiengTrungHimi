/**
 * [VI] Trang một buổi học (3E, G2-05). Ai xem được buổi thì mở được trang (admin mọi buổi, GV buổi mình dạy, HV buổi của
 *      lớp mình); người khác nhận 404. Hiện lớp, bài, ngày giờ, GV, phòng, trạng thái (sắp diễn ra, đã nghỉ, buổi bù,
 *      đã dời) và liên kết qua lại giữa buổi nghỉ và buổi bù. Chủ TT và Giáo vụ có nút Báo nghỉ, Dời buổi, Xếp dạy bù;
 *      lý do nghỉ chỉ admin thấy.
 * [EN] One session's page (3E, G2-05). Whoever may see the session can open it (admins all, teachers the ones they
 *      teach, students their classes'); anyone else gets a 404. Shows class, lesson, date and time, teacher, room,
 *      state (upcoming, cancelled, make-up, moved) and links between a cancelled session and its make-up. Owners and
 *      staff get Cancel, Move and Schedule make-up; only admins see the cancel reason.
 * [VI] G4-02: thẻ "Học trực tuyến" mở/vào/kết thúc phòng gọi video của buổi.
 * [EN] G4-02: the "Online class" card opens, joins and ends the session's video call.
 * @req 3E, 4P, 7, 10
 */
import {
  attendanceRuntime,
  sessionAttendanceSummary,
  type SessionAttendanceSummary,
} from "@ttt/domain/attendance";
import { callPanel, callsRuntime, type CallPanel } from "@ttt/domain/calls";
import { classesRuntime, sessionDetail, type SessionDetail } from "@ttt/domain/classes";
import { leadsRuntime, sessionTrials } from "@ttt/domain/leads";
import { Badge, NoticeBox, buttonClass } from "@ttt/ui";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  MapPin,
  School,
  UserRound,
  Video,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import {
  CancelSessionButton,
  SessionTimeButton,
  type SessionTimeDefaults,
} from "@/components/schedule/session-dialogs";
import { CallCard } from "@/components/calls/call-card";
import { CALL_DONE } from "@/lib/call-messages";
import { attendanceHref, breakdownLine, MARK_LOOK, presentLine } from "@/lib/attendance-messages";
import { CLASSES_PAGE, MY_CLASSES_PAGE, clock } from "@/lib/class-messages";
import {
  longWhen,
  SCHEDULE_DONE,
  sessionHref,
  shortWhen,
  timeRange,
  timetableHref,
  vnClock,
  vnDay,
} from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Buổi học" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang một buổi học. / [EN] One session's page.
 * @req 3E
 */
export default function SessionPage(props: PageProps<"/lich-hoc/[id]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-32 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-56 rounded-card" />
        </div>
      }
    >
      <SessionScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và buổi học (404 nếu không được xem). / [EN] Reads the session and the class session (404 if hidden).
 * @req 3E, 7
 */
async function SessionScreen({ params, searchParams }: PageProps<"/lich-hoc/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [result, attendance, call, trials] = await Promise.all([
    sessionDetail(classesRuntime(), session, id),
    sessionAttendanceSummary(attendanceRuntime(), session, id),
    loadCallPanel(session, id),
    sessionTrials(leadsRuntime(), session, id),
  ]);
  if (!result.ok) notFound();
  const detail = result.detail;
  const doneKey = first(query.xong) ?? "";
  const done = SCHEDULE_DONE[doneKey] ?? CALL_DONE[doneKey];
  const now = new Date();
  const isTeacher = !detail.canManage && session.user.roles.includes("TEACHER");
  const backLabel = detail.canManage ? "Thời khóa biểu" : isTeacher ? "Lịch dạy" : "Lịch học";
  const label = `${detail.className} · Bài ${String(detail.lessonNo)} · ${shortWhen(detail.startsAt)} ${timeRange(detail.startsAt, detail.endsAt)}`;

  return (
    <div className="rise mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <Link
          href={timetableHref({ view: "week", day: vnDay(detail.startsAt) })}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {backLabel}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StateBadges detail={detail} now={now} />
        </div>
        <h1 className="mt-2 font-heading text-3xl leading-tight">{detail.className}</h1>
        <p className="mt-1 text-muted">Bài {detail.lessonNo}</p>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      <section className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
        <dl className="grid gap-4 text-[15px] sm:grid-cols-2">
          <Item icon={<CalendarDays className="size-4" aria-hidden />} label="Ngày">
            {longWhen(detail.startsAt)}
          </Item>
          <Item icon={<Clock3 className="size-4" aria-hidden />} label="Giờ">
            <span className="tabular-nums">{timeRange(detail.startsAt, detail.endsAt)}</span>
          </Item>
          <Item icon={<UserRound className="size-4" aria-hidden />} label="Giáo viên">
            {detail.teacherName ?? "Chưa có GV"}
          </Item>
          <Item
            icon={
              detail.online ? (
                <Video className="size-4" aria-hidden />
              ) : (
                <MapPin className="size-4" aria-hidden />
              )
            }
            label="Địa điểm"
          >
            {detail.online ? "Trực tuyến" : `Phòng ${detail.room ?? "?"}`}
          </Item>
        </dl>
      </section>

      <Links detail={detail} />

      {call ? <CallCard panel={call} /> : null}

      {attendance ? <AttendanceCard sessionId={detail.id} summary={attendance} /> : null}

      {/* [VI] G2B-04: báo GV có người học thử (chỉ số lượng, tên xem ở trang điểm danh). */}
      {/* [EN] G2B-04: tells the teacher about trial guests (count only; names on the attendance page). */}
      {trials && trials.guests.length > 0 && detail.status !== "CANCELLED" ? (
        <Link
          href={`${attendanceHref(detail.id)}#hoc-thu`}
          className="flex min-h-11 items-center gap-3 rounded-card border border-brand/30 bg-brand/5 px-4 py-3 font-semibold hover:bg-brand/10"
        >
          <GraduationCap className="size-5 text-brand" aria-hidden />
          <span className="flex-1">Buổi này có {trials.guests.length} người học thử</span>
          <ChevronRight className="size-4 text-muted" aria-hidden />
        </Link>
      ) : null}

      {detail.canManage ? <AdminActions detail={detail} label={label} now={now} /> : null}

      <Link
        href={detail.canManage ? `${CLASSES_PAGE}/${detail.classId}` : MY_CLASSES_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-brand hover:underline"
      >
        <School className="size-4" aria-hidden />
        {detail.canManage ? "Mở trang lớp" : "Lớp của tôi"}
      </Link>
    </div>
  );
}

/**
 * [VI] Bảng gọi video của buổi; máy chủ video chưa cấu hình thì ẩn thẻ, không làm hỏng trang.
 * [EN] The session's call panel; without a configured video server the card hides instead of breaking the page.
 */
async function loadCallPanel(
  session: Awaited<ReturnType<typeof requireSession>>,
  id: string,
): Promise<CallPanel | null> {
  try {
    return await callPanel(callsRuntime(), session, id);
  } catch (error) {
    console.error("[web] call panel failed", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

/**
 * [VI] Khung điểm danh (G2-06): GV, admin thấy số có mặt và nút Điểm danh / Xem điểm danh; HV thấy trạng thái của mình.
 * [EN] Attendance box (G2-06): teachers and admins see the present count and an Attend / View button; students see
 *      their own mark.
 * @req 3F
 */
function AttendanceCard({
  sessionId,
  summary,
}: {
  sessionId: string;
  summary: SessionAttendanceSummary;
}) {
  if (summary.state === "cancelled") return null;
  if (summary.view === "own") {
    if (summary.state === "not_started") return null;
    return (
      <section
        aria-label="Điểm danh của bạn"
        className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
      >
        <ClipboardCheck className="size-5 text-muted" aria-hidden />
        <p className="flex-1 font-semibold">Điểm danh của bạn</p>
        {summary.status ? (
          <Badge tone={MARK_LOOK[summary.status].tone}>{MARK_LOOK[summary.status].label}</Badge>
        ) : (
          <span className="text-sm text-muted">GV chưa điểm danh</span>
        )}
      </section>
    );
  }
  const line =
    summary.state === "not_started"
      ? "Mở khi tới giờ học."
      : summary.taken
        ? `${presentLine(summary.counts, summary.counts.total)} · ${breakdownLine(summary.counts)}`
        : "Chưa điểm danh.";
  return (
    <section
      aria-label="Điểm danh"
      className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <ClipboardCheck className="size-5 text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          Điểm danh
          {summary.confirmedAt ? <Badge tone="success">Đã xác nhận</Badge> : null}
        </p>
        <p className="text-sm text-muted">{line}</p>
      </div>
      <Link
        href={attendanceHref(sessionId)}
        className={buttonClass({
          variant: summary.canRecord ? "primary" : "secondary",
          size: "sm",
        })}
      >
        {summary.canRecord ? (summary.taken ? "Sửa điểm danh" : "Điểm danh") : "Xem điểm danh"}
      </Link>
    </section>
  );
}

/** [VI] Nhãn trạng thái của buổi. / [EN] The session's state badges. */
function StateBadges({ detail, now }: { detail: SessionDetail; now: Date }) {
  return (
    <>
      {detail.status === "CANCELLED" ? (
        <Badge tone="neutral">Đã nghỉ</Badge>
      ) : detail.endsAt <= now ? (
        <Badge tone="success">Đã diễn ra</Badge>
      ) : (
        <Badge tone="info">Sắp diễn ra</Badge>
      )}
      {detail.kind === "MAKEUP" ? <Badge tone="warning">Buổi dạy bù</Badge> : null}
      {detail.moved ? <Badge tone="info">Đã dời giờ</Badge> : null}
      {detail.guest ? <Badge tone="success">Bạn học bù buổi này</Badge> : null}
    </>
  );
}

/** [VI] Một dòng thông tin. / [EN] One detail row. */
function Item({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div>
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="font-semibold">{children}</dd>
      </div>
    </div>
  );
}

/**
 * [VI] Buổi nghỉ ↔ buổi bù: lý do nghỉ (admin), buổi bù đã xếp, buổi được bù. / [EN] Cancelled ↔ make-up: the reason
 *      (admins), the scheduled make-up, the session it replaces.
 */
function Links({ detail }: { detail: SessionDetail }) {
  if (detail.status === "CANCELLED") {
    return (
      <NoticeBox
        tone="info"
        title={detail.makeup ? "Buổi này nghỉ, đã có buổi dạy bù." : "Buổi này nghỉ."}
      >
        {detail.canManage && detail.cancelReason ? <p>Lý do: {detail.cancelReason}</p> : null}
        {detail.makeup ? (
          <Link
            href={sessionHref(detail.makeup.id)}
            className="mt-1 inline-flex items-center gap-1 font-semibold text-brand hover:underline"
          >
            Buổi bù: {longWhen(detail.makeup.startsAt)} lúc {vnClock(detail.makeup.startsAt)}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : (
          <p>
            {detail.canManage
              ? "Chưa xếp buổi dạy bù. Bấm “Xếp dạy bù” bên dưới."
              : "Trung tâm sẽ xếp buổi học bù và cập nhật vào lịch."}
          </p>
        )}
      </NoticeBox>
    );
  }
  if (detail.makeupFor) {
    return (
      <p className="text-[15px]">
        Học bù cho buổi{" "}
        <Link
          href={sessionHref(detail.makeupFor.id)}
          className="font-semibold text-brand hover:underline"
        >
          {longWhen(detail.makeupFor.startsAt)}
        </Link>
        .
      </p>
    );
  }
  return null;
}

/**
 * [VI] Nút của admin theo trạng thái: báo nghỉ khi buổi chưa kết thúc, dời khi chưa bắt đầu, xếp bù khi đã nghỉ.
 * [EN] Admin buttons by state: cancel before it ends, move before it starts, make-up once cancelled.
 * @req 3E
 */
function AdminActions({ detail, label, now }: { detail: SessionDetail; label: string; now: Date }) {
  const minutes = Math.round((detail.endsAt.getTime() - detail.startsAt.getTime()) / 60_000);
  const today = vnDay(now);
  const current: SessionTimeDefaults = {
    date: vnDay(detail.startsAt),
    start: vnClock(detail.startsAt),
    duration: String(minutes),
    room: detail.room ?? "",
  };
  const canCancel = detail.status === "SCHEDULED" && detail.endsAt > now;
  const canMove = detail.status === "SCHEDULED" && detail.startsAt > now;
  const canMakeup = detail.status === "CANCELLED" && !detail.makeup;
  if (!canCancel && !canMove && !canMakeup) return null;
  const suggestion = detail.suggestion;
  const makeupDefaults: SessionTimeDefaults = suggestion
    ? {
        date: suggestion.date,
        start: clock(suggestion.start),
        duration: String(suggestion.duration),
        room: suggestion.room ?? "",
      }
    : { ...current, date: today };

  return (
    <section
      aria-label="Thao tác"
      className="flex flex-wrap gap-2 rounded-card border border-line bg-surface-2/60 p-4"
    >
      {canMakeup ? (
        <SessionTimeButton
          kind="makeup"
          sessionId={detail.id}
          label={label}
          online={detail.online}
          today={today}
          defaults={makeupDefaults}
          suggested={suggestion !== null}
        />
      ) : null}
      {canMove ? (
        <SessionTimeButton
          kind="move"
          sessionId={detail.id}
          label={label}
          online={detail.online}
          today={today}
          defaults={current}
        />
      ) : null}
      {canCancel ? <CancelSessionButton sessionId={detail.id} label={label} /> : null}
    </section>
  );
}
