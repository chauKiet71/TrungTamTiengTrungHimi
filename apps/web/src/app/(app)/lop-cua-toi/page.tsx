/**
 * [VI] Trang "Lớp của tôi" (3D, G2-03) cho GV và HV: các lớp đang tuyển/đang học mà GV đang phụ trách hoặc HV đang học.
 *      Mỗi lớp hiện khóa, lịch học hằng tuần, phòng hoặc trực tuyến, thời gian; GV thấy sĩ số, HV thấy tên GV. Không
 *      có số điện thoại hay dữ liệu riêng của người khác. Admin vào thì chuyển sang trang "Lớp học". G2-06: HV thấy tỷ lệ
 *      chuyên cần của mình ở từng lớp (số buổi có mặt, muộn, vắng và 5 buổi gần nhất).
 * [EN] The "My classes" page (3D, G2-03) for teachers and students: recruiting/active classes the teacher currently
 *      teaches or the student attends. Each class shows its course, weekly schedule, room or online, dates; teachers
 *      see the head count, students see the teacher's name. No phone numbers or other people's private data. Admins
 *      are sent to the "Classes" page. G2-06: students see their own attendance rate per class (present, late, absent
 *      counts and the 5 latest sessions).
 * [VI] G2-08: mỗi lớp có lối vào "Tài liệu của lớp". / [EN] G2-08: each class links to its materials.
 * [VI] G6-01: mỗi lớp có lối vào bảng điểm (GV) hoặc điểm của mình (HV). / [EN] G6-01: each class links to its
 *      gradebook (teachers) or the student's own grades.
 * @req 3D, 3F, 3H, 7, 10
 */
import { attendanceRuntime, myAttendance, type ClassAttendance } from "@ttt/domain/attendance";
import { classesRuntime, myClasses, type ClassRow } from "@ttt/domain/classes";
import { Badge, cx, TONE_SOFT } from "@ttt/ui";
import { formatCalendarDate, isAdminRole } from "@ttt/shared";
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  FolderOpen,
  MapPin,
  School,
  UserRound,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ClassStatusBadge, ScheduleLine } from "@/components/class/class-bits";
import { breakdownLine, MARK_LOOK, rateText, rateTone } from "@/lib/attendance-messages";
import { CLASS_MODE, CLASSES_PAGE } from "@/lib/class-messages";
import { GRADES_PAGE, gradebookHref } from "@/lib/grade-messages";
import { classMaterialsHref } from "@/lib/material-messages";
import { sessionHref, shortWhen, TIMETABLE_PAGE } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Lớp của tôi" };

/**
 * [VI] Trang lớp của tôi. / [EN] The my-classes page.
 * @req 3D
 */
export default function MyClassesPage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton mt-6 h-40 rounded-card" />
          <div className="skeleton h-40 rounded-card" />
        </div>
      }
    >
      <MyClassesScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và lớp của người đăng nhập. / [EN] Reads the session and the viewer's classes.
 * @req 3D, 7
 */
async function MyClassesScreen() {
  const session = await requireSession();
  if (session.user.roles.some(isAdminRole)) redirect(CLASSES_PAGE);
  const isTeacher = session.user.roles.includes("TEACHER");
  const [rows, attendance] = await Promise.all([
    myClasses(classesRuntime(), session),
    myAttendance(attendanceRuntime(), session),
  ]);
  const attendanceOf = new Map((attendance ?? []).map((item) => [item.classId, item]));

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {isTeacher ? "Hôm nay" : "Trang chủ"}
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Lớp của tôi</h1>
      <p className="mt-2 text-muted">
        {isTeacher ? "Các lớp bạn đang phụ trách. " : "Các lớp bạn đang học. "}
        <Link href={TIMETABLE_PAGE} className="font-semibold text-brand hover:underline">
          {isTeacher ? "Xem từng buổi ở Lịch dạy" : "Xem từng buổi ở Lịch học"}
        </Link>
        .
      </p>

      {rows.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <School className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">
            {isTeacher ? "Bạn chưa phụ trách lớp nào." : "Bạn chưa được xếp vào lớp nào."}
          </p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            {isTeacher
              ? "Khi Giáo vụ xếp bạn vào lớp, lớp sẽ hiện ở đây."
              : "Khi trung tâm xếp bạn vào lớp, lớp sẽ hiện ở đây."}
          </p>
        </div>
      ) : (
        <ul className="mt-8 space-y-4">
          {rows.map((row) => (
            <MyClassCard
              key={row.id}
              row={row}
              isTeacher={isTeacher}
              attendance={attendanceOf.get(row.id) ?? null}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * [VI] Thẻ một lớp. / [EN] One class card.
 * @req 3D
 */
function MyClassCard({
  row,
  isTeacher,
  attendance,
}: {
  row: ClassRow;
  isTeacher: boolean;
  attendance: ClassAttendance | null;
}) {
  return (
    <li className="rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-xl leading-tight">{row.name}</h2>
          <p className="mt-0.5 text-sm text-muted">{row.course ? row.course.name : "Lớp học"}</p>
        </div>
        <ClassStatusBadge status={row.status} />
      </div>
      <dl className="mt-4 grid gap-2.5 text-[15px] sm:grid-cols-2">
        <div className="sm:col-span-2">
          <dt className="sr-only">Lịch học</dt>
          <dd>
            <ScheduleLine slots={row.slots} />
          </dd>
        </div>
        <div>
          <dt className="sr-only">Địa điểm</dt>
          <dd className="inline-flex items-center gap-1.5">
            <MapPin className="size-4 shrink-0 text-muted" aria-hidden />
            {row.mode === "ONLINE" ? CLASS_MODE.ONLINE : `Phòng ${row.room ?? "?"}`}
          </dd>
        </div>
        <div>
          <dt className="sr-only">{isTeacher ? "Sĩ số" : "Giáo viên"}</dt>
          <dd className="inline-flex items-center gap-1.5">
            {isTeacher ? (
              <>
                <Users className="size-4 shrink-0 text-muted" aria-hidden />
                <span className="tabular-nums">{row.enrolledCount} HV</span>
              </>
            ) : (
              <>
                <UserRound className="size-4 shrink-0 text-muted" aria-hidden />
                {row.teacher ? `GV ${row.teacher.fullName}` : "Đang xếp GV"}
              </>
            )}
          </dd>
        </div>
        <div className="text-sm text-muted tabular-nums sm:col-span-2">
          <dt className="sr-only">Thời gian</dt>
          <dd>
            {formatCalendarDate(row.startsOn)} – {formatCalendarDate(row.endsOn)}
          </dd>
        </div>
      </dl>
      {attendance ? <AttendanceBox attendance={attendance} /> : null}
      <Link
        href={classMaterialsHref(row.id)}
        className="mt-4 flex min-h-11 items-center gap-2 border-t border-line pt-3 text-[15px] font-semibold text-brand hover:underline"
      >
        <FolderOpen className="size-5 shrink-0" aria-hidden />
        <span className="flex-1">
          {isTeacher ? "Tài liệu của lớp, tải lên" : "Tài liệu của lớp"}
        </span>
        <ChevronRight className="size-4 shrink-0" aria-hidden />
      </Link>
      <Link
        href={isTeacher ? gradebookHref(row.id) : GRADES_PAGE}
        className="flex min-h-11 items-center gap-2 border-t border-line pt-3 text-[15px] font-semibold text-brand hover:underline"
      >
        <ClipboardList className="size-5 shrink-0" aria-hidden />
        <span className="flex-1">{isTeacher ? "Bảng điểm, nhập điểm" : "Điểm và nhận xét"}</span>
        <ChevronRight className="size-4 shrink-0" aria-hidden />
      </Link>
    </li>
  );
}

/**
 * [VI] Chuyên cần của HV trong lớp (3F): tỷ lệ lớn có màu, số buổi theo trạng thái, 5 buổi gần nhất (bấm mở buổi).
 * [EN] The student's attendance in a class (3F): a coloured rate, counts by mark, the 5 latest sessions (linking to
 *      each session).
 * @req 3F
 */
function AttendanceBox({ attendance }: { attendance: ClassAttendance }) {
  const { counts, rate } = attendance;
  return (
    <section
      aria-label="Chuyên cần của bạn"
      className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-4"
    >
      <span
        className={cx(
          "grid min-w-16 place-items-center rounded-ctl px-3 py-1.5 text-lg font-bold tabular-nums",
          TONE_SOFT[rateTone(rate)],
        )}
      >
        {rateText(rate)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Chuyên cần</p>
        <p className="text-sm text-muted">
          {counts.total === 0
            ? "Chưa có buổi nào được điểm danh."
            : `${String(counts.present + counts.late)}/${String(counts.total)} buổi có mặt · ${breakdownLine(counts)}`}
        </p>
      </div>
      {attendance.recent.length > 0 ? (
        <ul aria-label="Các buổi gần nhất" className="flex w-full flex-wrap gap-1.5 sm:w-auto">
          {attendance.recent.map((item) => (
            <li key={item.sessionId}>
              <Link href={sessionHref(item.sessionId)} className="rounded-full">
                <Badge tone={MARK_LOOK[item.status].tone}>
                  {shortWhen(item.startsAt)} · {MARK_LOOK[item.status].short}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
