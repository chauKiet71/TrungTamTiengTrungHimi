/**
 * [VI] Trang điểm danh một buổi (3F, G2-06). GV dạy buổi (và Chủ TT) điểm danh từ giờ vào lớp tới khi Giáo vụ xác nhận;
 *      GV của lớp, Chủ TT, Giáo vụ xem được. Giáo vụ, Chủ TT xác nhận buổi đã kết thúc và đã điểm danh, hoặc bỏ xác nhận.
 *      HV và người khác nhận 404 (HV xem trạng thái của mình ở trang buổi học). Buổi có phòng học trực tuyến thì có thêm
 *      thẻ gợi ý từ giờ vào/ra phòng cho Giáo vụ đối chiếu (G4-04).
 * [EN] One session's attendance page (3F, G2-06). The session's teacher (and owners) take attendance from the start
 *      time until staff confirm; the class's teachers, owners and staff can view it. Staff and owners confirm ended
 *      sessions with attendance, or unconfirm. Students and others get a 404 (students see their own mark on the
 *      session page). Sessions with an online room also show hints from room joins and leaves for staff (G4-04).
 *      G2B-04: thêm khối "Người học thử" (chỉ tên, GV ghi có đến và nhận xét).
 *      G2B-04: adds the "Trial guests" block (names only; the teacher records attendance and a comment).
 * @req 3F, 4P, 7, 10, Q
 */
import {
  attendanceRuntime,
  attendanceSheet,
  type AttendanceSheetView,
} from "@ttt/domain/attendance";
import { callAttendanceHints, callsRuntime } from "@ttt/domain/calls";
import { leadsRuntime, sessionTrials, type SessionTrialsView } from "@ttt/domain/leads";
import { Avatar, Badge, NoticeBox } from "@ttt/ui";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AttendanceForm } from "@/components/attendance/attendance-form";
import { ConfirmSheetButton, UnconfirmButton } from "@/components/attendance/confirm-controls";
import { CallHintsCard } from "@/components/calls/call-hints-card";
import { TrialReview } from "@/components/leads/trial-review";
import {
  ATTENDANCE_DONE,
  breakdownLine,
  CONFIRM_PAGE,
  lateLabel,
  MARK_LOOK,
  presentLine,
} from "@/lib/attendance-messages";
import { callHintRows } from "@/lib/call-hints";
import { TRIAL_REVIEW_DONE } from "@/lib/lead-messages";
import { longWhen, sessionHref, shortWhen, timeRange, vnClock } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Điểm danh" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang điểm danh. / [EN] The attendance page.
 * @req 3F
 */
export default function AttendancePage(props: PageProps<"/lich-hoc/[id]/diem-danh">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-32 rounded" />
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton mt-6 h-96 rounded-card" />
        </div>
      }
    >
      <AttendanceScreen {...props} />
    </Suspense>
  );
}

/** [VI] "lúc 19:22 T2 01/03". / [EN] "at 19:22 Mon 01/03". */
const at = (when: Date) => `${vnClock(when)} ${shortWhen(when)}`;

/**
 * [VI] Đọc phiên và phiếu điểm danh (404 nếu không được xem). / [EN] Reads the session and the sheet (404 if hidden).
 * @req 3F, 7
 */
async function AttendanceScreen({ params, searchParams }: PageProps<"/lich-hoc/[id]/diem-danh">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [result, hints, trials] = await Promise.all([
    attendanceSheet(attendanceRuntime(), session, id),
    // [VI] Gợi ý từ phòng học trực tuyến (G4-04); video chưa cấu hình thì bỏ qua.
    // [EN] Hints from the online room (G4-04); skipped when video is not configured.
    Promise.resolve()
      .then(() => callAttendanceHints(callsRuntime(), session, id))
      .catch(() => null),
    sessionTrials(leadsRuntime(), session, id),
  ]);
  if (!result.ok) notFound();
  const { sheet } = result;
  const info = sheet.session;
  const done =
    ATTENDANCE_DONE[first(query.xong) ?? ""] ?? TRIAL_REVIEW_DONE[first(query.xong) ?? ""];
  const admin = sheet.staffView;
  const place = info.online ? "Trực tuyến" : `Phòng ${info.room ?? "?"}`;

  return (
    <div className="rise mx-auto max-w-3xl space-y-5 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <Link
          href={sessionHref(info.id)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Buổi học
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StateBadge sheet={sheet} />
          {info.kind === "MAKEUP" ? <Badge tone="warning">Buổi dạy bù</Badge> : null}
        </div>
        <h1 className="mt-2 font-heading text-3xl leading-tight">Điểm danh</h1>
        <p className="mt-1 text-muted">
          {info.className} · Bài {info.lessonNo} · {longWhen(info.startsAt)} ·{" "}
          <span className="tabular-nums">{timeRange(info.startsAt, info.endsAt)}</span> · {place}
          {info.teacherName ? ` · GV ${info.teacherName}` : ""}
        </p>
      </div>

      {done ? (
        <NoticeBox tone="success" title={done} live>
          {first(query.xong) === "diem-danh" && sheet.savedAt && sheet.state === "open"
            ? `Lưu lúc ${vnClock(sheet.savedAt)}. Bạn sửa được tới khi Giáo vụ xác nhận buổi dạy.`
            : null}
        </NoticeBox>
      ) : null}

      <StatusPanel sheet={sheet} admin={admin} />

      {hints && sheet.state !== "cancelled" ? (
        <CallHintsCard
          openedAt={hints.openedAt}
          rows={callHintRows(sheet.students, hints.students)}
        />
      ) : null}

      {sheet.canRecord ? (
        <AttendanceForm
          sessionId={info.id}
          students={sheet.students.map((student) => ({
            studentId: student.studentId,
            fullName: student.fullName,
            code: student.code,
            status: student.status,
            left: student.left,
            guest: student.guest,
          }))}
        />
      ) : sheet.state !== "cancelled" ? (
        <ReadOnlySheet sheet={sheet} />
      ) : null}

      {trials && trials.guests.length > 0 ? <TrialGuests trials={trials} /> : null}

      {admin ? (
        <Link
          href={CONFIRM_PAGE}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-brand hover:underline"
        >
          Tất cả buổi chờ xác nhận
        </Link>
      ) : null}
    </div>
  );
}

/**
 * [VI] Người học thử của buổi (G2B-04): chỉ tên, GV ghi có đến và nhận xét. / [EN] Trial guests (G2B-04): names only.
 */
function TrialGuests({ trials }: { trials: SessionTrialsView }) {
  return (
    <section
      id="hoc-thu"
      aria-labelledby="dd-trials"
      className="scroll-mt-20 rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <h2 id="dd-trials" className="font-heading text-lg">
        Người học thử ({trials.guests.length})
      </h2>
      <p className="mt-1 mb-3 text-sm text-muted">
        Không điểm danh người học thử. Ghi có đến hay không và vài dòng nhận xét để Giáo vụ tư vấn
        tiếp.
      </p>
      <TrialReview guests={trials.guests} blocker={trials.blocker} />
    </section>
  );
}

/** [VI] Nhãn trạng thái điểm danh. / [EN] Attendance state badge. */
function StateBadge({ sheet }: { sheet: AttendanceSheetView }) {
  if (sheet.state === "confirmed") return <Badge tone="success">Đã xác nhận</Badge>;
  if (sheet.state === "cancelled") return <Badge tone="neutral">Buổi đã nghỉ</Badge>;
  if (sheet.state === "not_started") return <Badge tone="info">Chưa tới giờ học</Badge>;
  return sheet.taken ? (
    <Badge tone="info">Đã điểm danh · chờ xác nhận</Badge>
  ) : (
    <Badge tone="warning">Chưa điểm danh</Badge>
  );
}

/**
 * [VI] Khung trạng thái: buổi nghỉ, chưa tới giờ, đã xác nhận (kèm nút bỏ), chờ xác nhận (kèm nút xác nhận), GV chưa
 *      điểm danh, điểm danh trễ.
 * [EN] Status panel: cancelled, not started, confirmed (with unconfirm), awaiting confirmation (with confirm), no
 *      attendance yet, late attendance.
 */
function StatusPanel({ sheet, admin }: { sheet: AttendanceSheetView; admin: boolean }) {
  const info = sheet.session;
  const late =
    admin && sheet.taken?.lateMinutes != null
      ? `GV điểm danh lúc ${at(sheet.taken.at)}, ${lateLabel(sheet.taken.lateMinutes)} so với giờ tan lớp.`
      : null;

  if (sheet.state === "cancelled") {
    return <NoticeBox tone="info" title="Buổi này đã nghỉ, không điểm danh." />;
  }
  if (sheet.state === "not_started") {
    return (
      <NoticeBox
        tone="info"
        title={`Điểm danh mở lúc ${vnClock(info.startsAt)} ${shortWhen(info.startsAt)}.`}
      >
        Danh sách dưới đây là các học viên của lớp vào ngày học.
      </NoticeBox>
    );
  }
  if (sheet.state === "confirmed" && sheet.confirmedAt) {
    return (
      <section className="space-y-3 rounded-card border border-line bg-surface-2/60 p-4">
        <NoticeBox tone="success" title={`Đã xác nhận lúc ${at(sheet.confirmedAt)}.`}>
          {admin
            ? "Buổi này được tính vào lương GV. Bỏ xác nhận nếu cần cho GV sửa điểm danh."
            : "Buổi đã được tính vào lương. Muốn sửa điểm danh, nhờ Giáo vụ bỏ xác nhận."}
        </NoticeBox>
        {late ? <p className="text-sm font-semibold text-warning">{late}</p> : null}
        {sheet.canUnconfirm ? <UnconfirmButton sessionId={info.id} /> : null}
      </section>
    );
  }
  if (sheet.canConfirm) {
    return (
      <section className="space-y-3 rounded-card border border-line bg-surface-2/60 p-4">
        <p className="text-[15px]">
          Buổi đã kết thúc và đã có điểm danh ({presentLine(sheet.counts, sheet.counts.total)}). Xác
          nhận để buổi được tính vào lương GV.
        </p>
        {late ? <p className="text-sm font-semibold text-warning">{late}</p> : null}
        <ConfirmSheetButton sessionId={info.id} />
      </section>
    );
  }
  if (admin && sheet.blocker === "not_taken") {
    return (
      <NoticeBox tone="warning" title="GV chưa điểm danh buổi này.">
        Buổi chưa điểm danh thì chưa xác nhận được và chưa tính vào lương.
      </NoticeBox>
    );
  }
  return null;
}

/**
 * [VI] Danh sách chỉ xem (Giáo vụ, buổi đã xác nhận, buổi chưa tới giờ). / [EN] Read-only list (staff, confirmed or
 *      upcoming sessions).
 */
function ReadOnlySheet({ sheet }: { sheet: AttendanceSheetView }) {
  const size = sheet.students.length;
  return (
    <section
      aria-labelledby="dd-list"
      className="overflow-hidden rounded-card border border-line bg-surface shadow-card"
    >
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h2 id="dd-list" className="font-heading text-lg">
          {size} học viên
        </h2>
        {sheet.taken ? (
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink tabular-nums">
              {presentLine(sheet.counts, sheet.counts.total)}
            </span>{" "}
            · {breakdownLine(sheet.counts)}
          </p>
        ) : null}
      </header>
      {size === 0 ? (
        <p className="px-4 py-6 text-[15px] text-muted">
          Lớp chưa có học viên nào vào ngày học này.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {sheet.students.map((student) => (
            <li key={student.studentId} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={student.fullName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{student.fullName}</p>
                <p className="text-xs text-muted">
                  {student.code}
                  {student.left ? " · Đã rời lớp" : ""}
                  {student.guest ? " · Học bù" : ""}
                </p>
              </div>
              {student.status ? (
                <Badge tone={MARK_LOOK[student.status].tone}>
                  {MARK_LOOK[student.status].label}
                </Badge>
              ) : (
                <span className="text-sm text-muted">Chưa điểm danh</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
