/**
 * [VI] Trang một lớp (3D, Q, G2-03) cho Chủ TT và Giáo vụ. Đầu trang: tên, trạng thái, nút Sửa/Mở/Kết thúc/Hủy theo
 *      trạng thái. Lớp đang tuyển có thẻ "Việc cần làm để mở lớp" (GV, sĩ số tối thiểu). Thẻ "Học viên" (thước sĩ số,
 *      thêm HV, rút HV), "Đã rời lớp", "Thông tin lớp", "GV phụ trách" (chọn/đổi/bỏ, lịch sử phụ trách). Lớp đã kết
 *      thúc/đã hủy chỉ xem. Người khác vào thì 404. G2-06: mỗi HV hiện tỷ lệ chuyên cần.
 * [EN] One class (3D, Q, G2-03) for owners and staff. Header: name, status, Edit/Open/End/Cancel buttons by status.
 *      Recruiting classes get a "To open this class" card (teacher, minimum size). Cards: "Students" (seat meter, add,
 *      remove), "Left the class", "Class details", "Teacher" (pick/change/remove, assignment history). Ended/cancelled
 *      classes are read-only. Anyone else gets a 404. G2-06: each student shows their attendance rate.
 * [VI] G2-08: thẻ "Tài liệu" với 3 tài liệu mới nhất. / [EN] G2-08: a "Materials" card with the 3 newest materials.
 * @req 3D, 3F, 3H, Q, 5, 10
 */
import {
  classDetail,
  classesRuntime,
  classFormOptions,
  classScheduleSummary,
  type ClassDetailView,
  type ClassScheduleSummary,
} from "@ttt/domain/classes";
import { attendanceRuntime, classAttendanceRates } from "@ttt/domain/attendance";
import { classWaitlist, leadsRuntime, type ClassWaitlistView } from "@ttt/domain/leads";
import { classMaterials, materialsRuntime, type MaterialView } from "@ttt/domain/materials";
import { formatCalendarDate } from "@ttt/shared";
import { Avatar, Badge, buttonClass, cx, NoticeBox, TONE_SOFT } from "@ttt/ui";
import {
  ArrowLeft,
  BellPlus,
  ArrowLeftRight,
  CalendarDays,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Clock,
  FolderOpen,
  History,
  Info,
  Pencil,
  Presentation,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ClassStatusBadge, SeatMeter } from "@/components/class/class-bits";
import { ClassWaitlist } from "@/components/leads/class-waitlist";
import {
  AddStudentsButton,
  ClassStatusButton,
  RemoveStudentButton,
  TeacherAssignButton,
} from "@/components/class/class-dialogs";
import {
  CLASS_DONE,
  CLASS_MODE,
  CLASS_STATUS,
  CLASSES_PAGE,
  COURSE_LEVEL,
  formatSlot,
  LEFT_REASON_LABEL,
} from "@/lib/class-messages";
import {
  entryLook,
  sessionHref,
  shortWhen,
  timeRange,
  timetableHref,
  vnDay,
} from "@/lib/schedule-messages";
import { moveHref } from "@/lib/academic-messages";
import { rateTone } from "@/lib/attendance-messages";
import { broadcastHref } from "@/lib/broadcast-messages";
import { gradebookHref } from "@/lib/grade-messages";
import { classMaterialsHref, KIND_LOOK } from "@/lib/material-messages";
import { requireSession } from "@/lib/session";
import { STUDENT_STATUS } from "@/lib/student-messages";
import { formatVnd, TEACHERS_PAGE } from "@/lib/teacher-messages";

export const metadata: Metadata = { title: "Lớp học" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const STUDENTS_PAGE = "/quan-tri/hoc-vien";

/**
 * [VI] Trang một lớp. / [EN] The class page.
 * @req 3D
 */
export default function ClassPage(props: PageProps<"/quan-tri/lop-hoc/[id]">) {
  return (
    <Suspense fallback={<ClassSkeleton />}>
      <ClassScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, lớp, GV có thể chọn, lời báo. / [EN] Reads the session, class, teacher options and notice.
 * @req 3D, 7
 */
async function ClassScreen({ params, searchParams }: PageProps<"/quan-tri/lop-hoc/[id]">) {
  const session = await requireSession();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const deps = classesRuntime();
  const result = await classDetail(deps, session, id);
  if (!result.ok) notFound();
  const detail = result.detail;
  const open = detail.status === "RECRUITING" || detail.status === "ACTIVE";
  const options = open ? await classFormOptions(deps, session) : null;
  const teachers = options?.ok ? options.teachers : [];
  const done = CLASS_DONE[first(query.xong) ?? ""];
  const [schedule, rates, materials, waitlist] = await Promise.all([
    detail.course
      ? classScheduleSummary(deps, session, { classId: detail.id, courseId: detail.course.id })
      : Promise.resolve(null),
    classAttendanceRates(attendanceRuntime(), session, detail.id),
    classMaterials(materialsRuntime(), session, detail.id),
    open ? classWaitlist(leadsRuntime(), session, detail.id) : Promise.resolve(null),
  ]);

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={CLASSES_PAGE}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Lớp học
      </Link>

      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-3xl leading-tight break-words">{detail.name}</h1>
            <ClassStatusBadge status={detail.status} />
          </div>
          <p className="mt-1.5 text-muted">
            {detail.course ? `${detail.course.code} · ${detail.course.name}` : "Chưa rõ khóa học"}
            {" · "}
            {detail.mode === "ONLINE" ? CLASS_MODE.ONLINE : `Phòng ${detail.room ?? "?"}`}
          </p>
        </div>
        {open ? (
          <div className="flex flex-wrap gap-2">
            {detail.status === "RECRUITING" ? (
              <ClassStatusButton
                classId={detail.id}
                className={detail.name}
                to="cancel"
                enrolled={detail.enrolledCount}
                variant="ghost"
              />
            ) : (
              <ClassStatusButton classId={detail.id} className={detail.name} to="end" />
            )}
            <Link
              href={broadcastHref(detail.id)}
              className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold transition-colors duration-150 hover:bg-surface-2"
            >
              <BellPlus className="size-5" aria-hidden />
              Gửi thông báo
            </Link>
            <Link
              href={`${CLASSES_PAGE}/${detail.id}/sua`}
              className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-line bg-surface px-4 text-[15px] font-semibold transition-colors duration-150 hover:bg-surface-2"
            >
              <Pencil className="size-5" aria-hidden />
              Sửa lớp
            </Link>
            {detail.status === "RECRUITING" ? (
              <ClassStatusButton
                classId={detail.id}
                className={detail.name}
                to="open"
                blockers={detail.openBlockers}
              />
            ) : null}
          </div>
        ) : null}
      </header>

      {done ? (
        <div className="mt-6">
          <NoticeBox tone="success" title={done} live />
        </div>
      ) : null}
      {!open ? (
        <p className="mt-6 flex items-start gap-2 rounded-card border border-line bg-surface-2 px-4 py-3 text-[15px]">
          <Info className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
          {CLASS_STATUS[detail.status].hint}
        </p>
      ) : null}

      <div className="mt-8 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-5">
          {detail.status === "RECRUITING" ? <ReadinessCard detail={detail} /> : null}
          <StudentsCard detail={detail} open={open} rates={rates} />
          {waitlist && (waitlist.items.length > 0 || waitlist.seatsLeft === 0) ? (
            <WaitlistCard waitlist={waitlist} />
          ) : null}
          {detail.formerStudents.length > 0 ? <FormerCard detail={detail} /> : null}
        </div>
        <div className="space-y-5">
          {schedule ? <ScheduleCard detail={detail} schedule={schedule} /> : null}
          <TeacherCard detail={detail} open={open} teachers={teachers} />
          {materials.ok ? <MaterialsCard classId={detail.id} items={materials.view.items} /> : null}
          <GradesCard classId={detail.id} />
          <InfoCard detail={detail} />
        </div>
      </div>
    </div>
  );
}

/**
 * [VI] Thẻ "Danh sách chờ" (G2B-05): hiện khi lớp đầy hoặc có người chờ. / [EN] The "Waiting list" card (G2B-05).
 * @req Q
 */
function WaitlistCard({ waitlist }: { waitlist: ClassWaitlistView }) {
  return (
    <Card
      id="danh-sach-cho"
      title={
        <>
          Danh sách chờ
          <span className="text-base font-normal text-muted tabular-nums">
            ({waitlist.items.length})
          </span>
        </>
      }
      icon={<Clock className="size-5 text-muted" aria-hidden />}
    >
      <ClassWaitlist items={waitlist.items} seatsLeft={waitlist.seatsLeft} />
    </Card>
  );
}

/**
 * [VI] Thẻ "Lịch học" (G2-05): bao nhiêu bài đã có buổi, đã học, buổi nghỉ chờ dạy bù, 5 buổi sắp tới và link sang thời
 *      khóa biểu lọc theo lớp. Thiếu buổi (ngày kết thúc quá sớm) thì nhắc sửa lớp.
 * [EN] The "Schedule" card (G2-05): lessons with a session, sessions done, cancellations awaiting a make-up, the next 5
 *      sessions and a link to the timetable filtered by class. Missing sessions (end date too early) prompt an edit.
 * @req 3E
 */
function ScheduleCard({
  detail,
  schedule,
}: {
  detail: ClassDetailView;
  schedule: ClassScheduleSummary;
}) {
  const missing = schedule.sessionCount - schedule.planned;
  const next = schedule.upcoming[0];
  const open = detail.status === "RECRUITING" || detail.status === "ACTIVE";
  return (
    <Card
      id="lich-hoc"
      title="Lịch học"
      icon={<CalendarDays className="size-5 text-muted" aria-hidden />}
      action={
        <Link
          href={timetableHref({
            view: "week",
            classId: detail.id,
            ...(next ? { day: vnDay(next.startsAt) } : {}),
          })}
          className="inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          Xem thời khóa biểu
        </Link>
      }
    >
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          ["Có lịch", `${String(schedule.planned)}/${String(schedule.sessionCount)}`],
          ["Đã học", String(schedule.done)],
          ["Chờ dạy bù", String(schedule.awaitingMakeup)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-ctl bg-surface-2 px-2 py-2.5">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-heading text-xl tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {missing > 0 && open ? (
        <p className="mt-3 text-sm text-warning">
          Còn {missing} bài chưa có buổi vì ngày kết thúc quá sớm hoặc chưa có lịch hằng tuần. Sửa
          lớp để thêm.
        </p>
      ) : null}
      {schedule.upcoming.length > 0 ? (
        <ul className="mt-4 divide-y divide-line">
          {schedule.upcoming.map((entry) => {
            const look = entryLook(entry);
            return (
              <li key={entry.id}>
                <Link
                  href={sessionHref(entry.id)}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-[15px] hover:text-brand"
                >
                  <span className="tabular-nums">
                    {shortWhen(entry.startsAt)} · {timeRange(entry.startsAt, entry.endsAt)}
                  </span>
                  <span className="text-sm text-muted">
                    Bài {entry.lessonNo}
                    {look.note ? ` · ${look.note}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted">Không còn buổi nào sắp tới.</p>
      )}
    </Card>
  );
}

/**
 * [VI] Thẻ "Điểm" (G6-01): lối vào bảng điểm của lớp (Chủ TT nhập được, Giáo vụ xem).
 * [EN] The "Grades" card (G6-01): a link to the class gradebook (owners enter scores, staff view them).
 * @req 3G
 */
function GradesCard({ classId }: { classId: string }) {
  return (
    <Card
      id="diem"
      title="Điểm"
      icon={<ClipboardList className="size-5 text-muted" aria-hidden />}
      action={
        <Link
          href={gradebookHref(classId)}
          className="inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          Mở bảng điểm
        </Link>
      }
    >
      <p className="text-sm text-muted">
        Bài kiểm tra, thi thử HSK, điểm và nhận xét của từng học viên.
      </p>
    </Card>
  );
}

/**
 * [VI] Thẻ "Tài liệu" (G2-08): số tài liệu, 3 tài liệu mới nhất và link sang trang tài liệu của lớp (tải lên, xóa).
 * [EN] The "Materials" card (G2-08): the count, the 3 newest materials and a link to the class materials page.
 * @req 3H
 */
function MaterialsCard({ classId, items }: { classId: string; items: readonly MaterialView[] }) {
  return (
    <Card
      id="tai-lieu"
      title="Tài liệu"
      icon={<FolderOpen className="size-5 text-muted" aria-hidden />}
      action={
        <Link
          href={classMaterialsHref(classId)}
          className="inline-flex min-h-11 items-center rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
        >
          {items.length === 0 ? "Mở trang tài liệu" : `Xem cả ${String(items.length)}`}
        </Link>
      }
    >
      {items.length === 0 ? (
        <p className="text-sm text-muted">Lớp chưa có tài liệu.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.slice(0, 3).map((item) => (
            <li key={item.id} className="flex min-h-11 items-start gap-2 py-2 text-[15px]">
              <Badge tone={KIND_LOOK[item.kind].tone} className="mt-0.5 shrink-0">
                {KIND_LOOK[item.kind].label}
              </Badge>
              {/* [VI] Xuống dòng thay vì cắt: chữ không xuống dòng làm cột lưới tràn ngang trên điện thoại.
                  [EN] Wrap instead of truncating: unwrapped text widens the grid column on phones. */}
              <span className="min-w-0 break-words">{item.title}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** [VI] Khung thẻ có tiêu đề và nút. / [EN] A titled card with an action. */
function Card({
  id,
  title,
  icon,
  action,
  children,
}: {
  id: string;
  title: ReactNode;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="flex items-center gap-2 font-heading text-xl">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * [VI] Việc cần làm để mở lớp: từng điều kiện có dấu xong/chưa. / [EN] What is needed to open: each condition ticked.
 * @req Q
 */
function ReadinessCard({ detail }: { detail: ClassDetailView }) {
  const hasTeacher = !detail.openBlockers.includes("need_teacher");
  const enough = !detail.openBlockers.includes("need_students");
  const items = [
    {
      done: hasTeacher,
      text: hasTeacher
        ? `Có GV phụ trách: ${detail.teacher?.fullName ?? ""}`
        : "Chọn GV phụ trách (GV đang dạy)",
    },
    {
      done: enough,
      text: enough
        ? `Đủ sĩ số tối thiểu (${String(detail.enrolledCount)}/${String(detail.minStudents)})`
        : `Thêm HV: còn thiếu ${String(detail.minStudents - detail.enrolledCount)} để đủ ${String(detail.minStudents)}`,
    },
  ];
  const ready = items.every((item) => item.done);
  return (
    <section
      aria-labelledby="ready-title"
      className={cx(
        "rounded-card border p-5 sm:p-6",
        ready ? "border-success/40 bg-success-soft" : "border-warning/40 bg-warning-soft",
      )}
    >
      <h2 id="ready-title" className="flex items-center gap-2 font-heading text-xl">
        <ClipboardList
          className={cx("size-5", ready ? "text-success" : "text-warning")}
          aria-hidden
        />
        {ready ? "Sẵn sàng mở lớp" : "Việc cần làm để mở lớp"}
      </h2>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.text} className="flex items-start gap-2 text-[15px]">
            {item.done ? (
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            ) : (
              <CircleDashed className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
            )}
            <span>
              <span className="sr-only">{item.done ? "Xong: " : "Chưa xong: "}</span>
              {item.text}
            </span>
          </li>
        ))}
      </ul>
      {ready ? (
        <p className="mt-3 text-sm text-muted">Bấm “Mở lớp” ở đầu trang khi bắt đầu học.</p>
      ) : null}
    </section>
  );
}

/**
 * [VI] Danh sách HV đang học trong lớp. / [EN] The students currently in the class.
 * @req 3D, Q
 */
function StudentsCard({
  detail,
  open,
  rates,
}: {
  detail: ClassDetailView;
  open: boolean;
  rates: ReadonlyMap<string, { rate: number | null }> | null;
}) {
  const seatsLeft = Math.max(0, detail.maxStudents - detail.enrolledCount);
  return (
    <Card
      id="students-title"
      title={
        <>
          Học viên
          <span className="text-base font-normal text-muted tabular-nums">
            ({detail.enrolledCount})
          </span>
        </>
      }
      icon={<Users className="size-5 text-brand" aria-hidden />}
      action={open ? <AddStudentsButton classId={detail.id} seatsLeft={seatsLeft} /> : null}
    >
      <SeatMeter
        enrolled={detail.enrolledCount}
        min={detail.minStudents}
        max={detail.maxStudents}
      />
      {detail.students.length === 0 ? (
        <div className="mt-4 rounded-ctl border border-dashed border-line px-4 py-6 text-center">
          <p className="font-semibold">Lớp chưa có HV.</p>
          {open ? (
            <p className="mt-1 text-sm text-muted">Bấm “Thêm HV” để tìm theo tên hoặc mã HV.</p>
          ) : null}
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {detail.students.map((student) => {
            const status = STUDENT_STATUS[student.studentStatus];
            const rate = rates?.get(student.studentId)?.rate ?? null;
            return (
              <li key={student.enrollmentId} className="flex items-center gap-3 py-2.5">
                <Avatar name={student.fullName} size="sm" />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`${STUDENTS_PAGE}/${student.studentId}`}
                    className="font-semibold underline-offset-4 hover:underline"
                  >
                    {student.fullName}
                  </Link>
                  <p className="text-xs text-muted">
                    <span className="font-mono">{student.code}</span>
                    {student.level ? ` · ${COURSE_LEVEL[student.level] ?? student.level}` : ""}
                    {` · vào ${formatCalendarDate(student.joinedOn)}`}
                  </p>
                </div>
                {rate !== null ? (
                  <span
                    title="Tỷ lệ chuyên cần"
                    className={cx(
                      "rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums",
                      TONE_SOFT[rateTone(rate)],
                    )}
                  >
                    <span className="sr-only">Chuyên cần </span>
                    {rate}%
                  </span>
                ) : null}
                {student.studentStatus !== "STUDYING" ? (
                  <Badge tone={status.tone}>{status.label}</Badge>
                ) : null}
                {open ? (
                  <Link
                    href={moveHref(student.enrollmentId)}
                    aria-label={`Chuyển lớp, bảo lưu hoặc cho ${student.fullName} nghỉ học`}
                    title="Chuyển lớp, bảo lưu, nghỉ học"
                    className={buttonClass({ variant: "ghost", size: "sm" })}
                  >
                    <ArrowLeftRight className="size-4" aria-hidden />
                    <span className="hidden sm:inline">Chuyển, bảo lưu</span>
                  </Link>
                ) : null}
                {open ? (
                  <RemoveStudentButton
                    classId={detail.id}
                    enrollmentId={student.enrollmentId}
                    studentName={student.fullName}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/**
 * [VI] HV đã rời lớp (giữ để tra cứu). / [EN] Students who left the class (kept for reference).
 * @req 3D
 */
function FormerCard({ detail }: { detail: ClassDetailView }) {
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 sm:px-6">
          <span className="flex items-center gap-2 font-heading text-lg">
            <History className="size-5 text-muted" aria-hidden />
            Đã rời lớp
            <span className="text-base font-normal text-muted tabular-nums">
              ({detail.formerStudents.length})
            </span>
          </span>
          <span className="text-sm font-semibold text-brand group-open:hidden">Xem</span>
          <span className="hidden text-sm font-semibold text-brand group-open:inline">Ẩn</span>
        </summary>
        <ul className="divide-y divide-line border-t border-line px-5 sm:px-6">
          {detail.formerStudents.map((student) => (
            <li key={student.enrollmentId} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <Link
                  href={`${STUDENTS_PAGE}/${student.studentId}`}
                  className="font-semibold underline-offset-4 hover:underline"
                >
                  {student.fullName}
                </Link>
                <p className="text-xs text-muted">
                  <span className="font-mono">{student.code}</span>
                  {` · ${formatCalendarDate(student.joinedOn)} – ${
                    student.leftOn ? formatCalendarDate(student.leftOn) : "?"
                  }`}
                </p>
              </div>
              {student.leftReason ? (
                <Badge tone="neutral">{LEFT_REASON_LABEL[student.leftReason]}</Badge>
              ) : null}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/**
 * [VI] GV phụ trách và lịch sử phụ trách. / [EN] The class teacher and assignment history.
 * @req 3D, 5
 */
function TeacherCard({
  detail,
  open,
  teachers,
}: {
  detail: ClassDetailView;
  open: boolean;
  teachers: { id: string; fullName: string; specialization: string | null }[];
}) {
  const past = detail.teacherHistory.filter((entry) => entry.unassignedAt !== null);
  return (
    <Card
      id="teacher-title"
      title="GV phụ trách"
      icon={<Presentation className="size-5 text-brand" aria-hidden />}
      action={
        open ? (
          <TeacherAssignButton
            classId={detail.id}
            current={detail.teacher}
            teachers={teachers}
            canUnassign={detail.status === "RECRUITING"}
          />
        ) : null
      }
    >
      {detail.teacher ? (
        <div className="flex items-center gap-3">
          <Avatar name={detail.teacher.fullName} />
          <div className="min-w-0">
            <Link
              href={`${TEACHERS_PAGE}/${detail.teacher.id}`}
              className="font-semibold underline-offset-4 hover:underline"
            >
              {detail.teacher.fullName}
            </Link>
            <p className="text-sm text-muted">
              {detail.teacherAssignedAt
                ? `Phụ trách từ ${formatCalendarDate(detail.teacherAssignedAt)}`
                : "Đang phụ trách"}
            </p>
          </div>
          {detail.teacher.status !== "ACTIVE" ? <Badge tone="warning">Đã nghỉ việc</Badge> : null}
        </div>
      ) : (
        <p className="rounded-ctl border border-dashed border-line px-4 py-4 text-center text-[15px] text-muted">
          Chưa có GV phụ trách.
        </p>
      )}
      {past.length > 0 ? (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-muted">Trước đây</h3>
          <ul className="mt-1.5 space-y-1.5 text-sm">
            {past.map((entry) => (
              <li key={entry.assignedAt.toISOString()} className="flex justify-between gap-3">
                <span className="truncate">{entry.teacher?.fullName ?? "GV đã ẩn danh"}</span>
                <span className="shrink-0 text-muted tabular-nums">
                  {formatCalendarDate(entry.assignedAt)} –{" "}
                  {entry.unassignedAt ? formatCalendarDate(entry.unassignedAt) : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

/** [VI] Một cặp nhãn - giá trị. / [EN] One label/value pair. */
function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/**
 * [VI] Thông tin lớp: khóa, lịch, thời gian, học phí, phòng, ghi chú. / [EN] Class details.
 * @req 3D
 */
function InfoCard({ detail }: { detail: ClassDetailView }) {
  return (
    <Card
      id="info-title"
      title="Thông tin lớp"
      icon={<Info className="size-5 text-brand" aria-hidden />}
    >
      <dl className="space-y-3.5">
        <Item label="Khóa học">
          {detail.course ? (
            <>
              {detail.course.name}
              <span className="block text-sm text-muted">
                {detail.course.code} · {detail.course.sessionCount} buổi ×{" "}
                {detail.course.sessionMinutes} phút
              </span>
            </>
          ) : (
            <span className="text-muted">Chưa rõ</span>
          )}
        </Item>
        <Item label="Lịch học hằng tuần">
          {detail.slots.length === 0 ? (
            <span className="text-muted">Chưa có lịch</span>
          ) : (
            <ul className="space-y-0.5 tabular-nums">
              {detail.slots.map((slot) => (
                <li key={`${String(slot.weekday)}-${String(slot.startMinute)}`}>
                  {formatSlot(slot)}
                </li>
              ))}
            </ul>
          )}
        </Item>
        <Item label="Thời gian">
          <span className="tabular-nums">
            {formatCalendarDate(detail.startsOn)} – {formatCalendarDate(detail.endsOn)}
          </span>
          {detail.openedOn ? (
            <span className="block text-sm text-muted">
              Mở lớp ngày {formatCalendarDate(detail.openedOn)}
            </span>
          ) : null}
          {detail.endedOn ? (
            <span className="block text-sm text-muted">
              Kết thúc ngày {formatCalendarDate(detail.endedOn)}
            </span>
          ) : null}
        </Item>
        <Item label="Sĩ số">
          <span className="tabular-nums">
            Tối thiểu {detail.minStudents}, tối đa {detail.maxStudents}
          </span>
        </Item>
        <Item label="Học phí cả khóa">
          <span className="font-semibold tabular-nums">{formatVnd(detail.tuitionVnd)}</span>
        </Item>
        <Item label="Hình thức">
          {detail.mode === "ONLINE"
            ? CLASS_MODE.ONLINE
            : `${CLASS_MODE.OFFLINE} · ${detail.room ?? ""}`}
        </Item>
        {detail.note ? (
          <Item label="Ghi chú">
            <span className="whitespace-pre-line">{detail.note}</span>
          </Item>
        ) : null}
      </dl>
    </Card>
  );
}

/** [VI] Khung chờ. / [EN] Placeholder. */
function ClassSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
      <div className="skeleton h-4 w-24 rounded" />
      <div className="skeleton h-9 w-64 rounded" />
      <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
        <div className="skeleton h-72 rounded-card" />
        <div className="skeleton h-56 rounded-card" />
      </div>
    </div>
  );
}
