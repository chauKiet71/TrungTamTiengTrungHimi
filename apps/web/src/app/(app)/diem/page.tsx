/**
 * [VI] Trang "Điểm" (3G, G6-01) cho GV và HV:
 *      - GV: các lớp đang phụ trách, mỗi lớp số bài đã tạo và ngày bài gần nhất, chạm để mở bảng điểm và nhập điểm.
 *      - HV: điểm và nhận xét của chính mình, nhóm theo lớp, bài mới trước; mỗi lớp có điểm trung bình (quy phần trăm)
 *        và mức Tốt / Đạt / Cần cố gắng. Không bao giờ thấy điểm của bạn cùng lớp.
 *      Admin vào thì chuyển sang trang "Lớp học" (bảng điểm mở từ trang từng lớp).
 * [EN] The "Grades" page (3G, G6-01) for teachers and students:
 *      - Teachers: the classes they teach, each with its test count and latest test day; tap to open the gradebook.
 *      - Students: their own scores and comments grouped by class, newest first; each class shows the average
 *        (as a percentage) and a Good / Pass / Needs work band. Classmates' scores are never shown.
 *      Admins are sent to the "Classes" page (gradebooks open from each class page).
 * @req 3G, 7, 10
 */
import {
  gradesRuntime,
  myGrades,
  scoreBand,
  teacherGradingClasses,
  type GradingClass,
  type MyClassGrades,
} from "@ttt/domain/grades";
import { formatCalendarDate, isAdminRole } from "@ttt/shared";
import { Badge } from "@ttt/ui";
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  MessageSquareText,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ClassStatusBadge } from "@/components/class/class-bits";
import { CLASSES_PAGE } from "@/lib/class-messages";
import {
  BAND_LOOK,
  gradebookHref,
  KIND_LABEL,
  KIND_TONE,
  percentText,
  scoreLine,
} from "@/lib/grade-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Điểm" };

/**
 * [VI] Trang điểm. / [EN] The grades page.
 * @req 3G
 */
export default function GradesPage() {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-40 rounded" />
          <div className="skeleton mt-6 h-40 rounded-card" />
          <div className="skeleton h-40 rounded-card" />
        </div>
      }
    >
      <GradesScreen />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên rồi hiện phần của GV hoặc HV. / [EN] Reads the session, then shows the teacher or student part.
 * @req 3G, 7
 */
async function GradesScreen() {
  const session = await requireSession();
  if (session.user.roles.some(isAdminRole)) redirect(CLASSES_PAGE);
  const isTeacher = session.user.roles.includes("TEACHER");
  const deps = gradesRuntime();
  const [classes, mine] = await Promise.all([
    isTeacher ? teacherGradingClasses(deps, session) : Promise.resolve([]),
    myGrades(deps, session),
  ]);

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {isTeacher ? "Hôm nay" : "Trang chủ"}
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">
        {isTeacher ? "Chấm điểm" : "Điểm của tôi"}
      </h1>
      <p className="mt-2 text-muted">
        {isTeacher
          ? "Chọn lớp để tạo bài kiểm tra, nhập điểm và nhận xét. Học viên chỉ thấy điểm của mình."
          : "Điểm và nhận xét giáo viên gửi cho bạn, bài mới nhất ở trên."}
      </p>
      {isTeacher ? <TeacherClasses rows={classes} /> : null}
      {mine ? <StudentGrades groups={mine} /> : null}
    </div>
  );
}

/**
 * [VI] Danh sách lớp của GV. / [EN] The teacher's class list.
 * @req 3G
 */
function TeacherClasses({ rows }: { rows: readonly GradingClass[] }) {
  if (rows.length === 0) {
    return (
      <EmptyBox
        title="Bạn chưa phụ trách lớp nào."
        body="Khi Giáo vụ xếp bạn vào lớp, lớp sẽ hiện ở đây để nhập điểm."
      />
    );
  }
  return (
    <ul className="mt-8 space-y-3">
      {rows.map((row) => (
        <li key={row.classId}>
          <Link
            href={gradebookHref(row.classId)}
            className="group flex items-center gap-4 rounded-card border border-line bg-surface p-4 shadow-card transition-colors duration-150 hover:border-ink/30"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 text-muted group-hover:text-ink">
              <ClipboardList className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-heading text-lg leading-tight">{row.name}</span>
              <span className="mt-0.5 block text-sm text-muted">
                {row.courseName ?? "Lớp học"}
                {" · "}
                {row.assessments === 0
                  ? "chưa có bài"
                  : `${String(row.assessments)} bài · gần nhất ${row.latest ? formatCalendarDate(row.latest) : ""}`}
              </span>
            </span>
            <ClassStatusBadge status={row.status} />
            <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * [VI] Điểm của HV theo lớp. / [EN] The student's grades per class.
 * @req 3G
 */
function StudentGrades({ groups }: { groups: readonly MyClassGrades[] }) {
  if (groups.length === 0) {
    return (
      <EmptyBox
        title="Bạn chưa có điểm nào."
        body="Khi giáo viên nhập điểm bài kiểm tra, điểm và nhận xét sẽ hiện ở đây và bạn nhận được thông báo."
      />
    );
  }
  return (
    <div className="mt-8 space-y-6">
      {groups.map((group) => {
        const band =
          group.averagePercent === null ? null : BAND_LOOK[scoreBand(group.averagePercent)];
        return (
          <section
            key={group.classId}
            aria-labelledby={`lop-${group.classId}`}
            className="overflow-hidden rounded-card border border-line bg-surface shadow-card"
          >
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <h2 id={`lop-${group.classId}`} className="font-heading text-xl leading-tight">
                {group.className}
              </h2>
              <p className="flex items-center gap-2 text-sm">
                <span className="text-muted">Trung bình</span>
                <span className="text-lg font-bold tabular-nums">
                  {percentText(group.averagePercent)}
                </span>
                {band ? <Badge tone={band.tone}>{band.label}</Badge> : null}
              </p>
            </header>
            <ul className="divide-y divide-line">
              {group.grades.map((grade) => {
                const gradeBand =
                  grade.percent === null ? null : BAND_LOOK[scoreBand(grade.percent)];
                return (
                  <li key={grade.assessmentId} className="px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold break-words">{grade.title}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                          <Badge tone={KIND_TONE[grade.kind]}>{KIND_LABEL[grade.kind]}</Badge>
                          <span className="tabular-nums">{formatCalendarDate(grade.takenOn)}</span>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold tabular-nums">
                          {scoreLine(grade.score, grade.maxScore)}
                        </p>
                        {gradeBand ? (
                          <Badge tone={gradeBand.tone} className="mt-1">
                            {gradeBand.label}
                          </Badge>
                        ) : (
                          <p className="text-sm text-muted">Chưa có điểm</p>
                        )}
                      </div>
                    </div>
                    {grade.comment ? (
                      <p className="mt-3 flex items-start gap-2 rounded-ctl bg-surface-2 px-3 py-2 text-[15px]">
                        <MessageSquareText
                          className="mt-0.5 size-4 shrink-0 text-muted"
                          aria-hidden
                        />
                        <span className="break-words whitespace-pre-line">{grade.comment}</span>
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/**
 * [VI] Khung trống có biểu tượng. / [EN] An empty box with an icon.
 * @req 10
 */
function EmptyBox({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-8 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
        <GraduationCap className="size-6" aria-hidden />
      </span>
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>
    </div>
  );
}
