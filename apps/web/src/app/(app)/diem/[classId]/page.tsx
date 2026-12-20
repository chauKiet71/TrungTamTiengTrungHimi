/**
 * [VI] Bảng điểm của một lớp (3G, G6-01) cho GV đang dạy lớp, Chủ TT và Giáo vụ:
 *      - Đầu trang: tên lớp, khóa, trạng thái, nút "Thêm bài" (GV đang dạy, Chủ TT; lớp đang học hoặc đã kết thúc).
 *      - Danh sách bài (loại, ngày, thang, số HV đã có điểm, điểm trung bình), mỗi bài có "Nhập điểm"/"Xem điểm".
 *      - Khi chọn một bài (`?bai=`): phần nhập điểm từng HV (GV, Chủ TT) hoặc xem (Giáo vụ), nút "Xóa bài".
 *      - Bảng tổng: mỗi HV một dòng, mỗi bài một cột, cột trung bình (quy phần trăm); cuộn ngang trên điện thoại.
 *      Không được xem thì 404 như lớp không có.
 * [EN] One class's gradebook (3G, G6-01) for its current teachers, owners and staff:
 *      - Header: class name, course, status, and "Add test" (teachers and owners; active or ended classes).
 *      - The test list (kind, day, scale, how many scored, mean), each with "Enter scores"/"View scores".
 *      - With a test chosen (`?bai=`): per-student score entry (teachers, owners) or a read-only view (staff), plus
 *        "Delete test".
 *      - The overview: one row per student, one column per test, an average column (as a percentage); scrolls
 *        sideways on phones.
 *      Anyone else gets a 404 as if the class did not exist.
 * @req 3G, 7, 10
 */
import {
  classGradebook,
  gradesRuntime,
  percentOf,
  scoreBand,
  scoreSheet,
  type Gradebook,
  type ScoreSheet,
} from "@ttt/domain/grades";
import { formatCalendarDate, isAdminRole } from "@ttt/shared";
import { Badge, cx, NoticeBox, TONE_TEXT } from "@ttt/ui";
import { ArrowLeft, ClipboardList, PencilLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClassStatusBadge } from "@/components/class/class-bits";
import {
  DeleteAssessmentButton,
  NewAssessmentButton,
  ScoreEntryForm,
} from "@/components/grades/grade-controls";
import { CLASSES_PAGE } from "@/lib/class-messages";
import {
  BAND_LOOK,
  formatScore,
  GRADES_DONE,
  GRADES_PAGE,
  gradebookHref,
  KIND_LABEL,
  KIND_TONE,
  percentText,
  scoreLine,
} from "@/lib/grade-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Bảng điểm" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * [VI] Trang bảng điểm lớp. / [EN] The class gradebook page.
 * @req 3G
 */
export default function GradebookPage(props: PageProps<"/diem/[classId]">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton mt-6 h-32 rounded-card" />
          <div className="skeleton h-64 rounded-card" />
        </div>
      }
    >
      <GradebookScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc bảng điểm và bài đang chọn (404 khi không được xem). / [EN] Reads the gradebook and the chosen test (404
 *      when not allowed).
 * @req 3G, 7
 */
async function GradebookScreen({ params, searchParams }: PageProps<"/diem/[classId]">) {
  const session = await requireSession();
  const { classId } = await params;
  const query = await searchParams;
  const deps = gradesRuntime();
  const book = await classGradebook(deps, session, classId);
  if (!book) notFound();
  const chosen = first(query.bai);
  const sheet =
    chosen && book.assessments.some((a) => a.id === chosen)
      ? await scoreSheet(deps, session, chosen)
      : null;
  const done = GRADES_DONE[first(query.xong) ?? ""];
  const admin = session.user.roles.some(isAdminRole);
  const back = admin
    ? { href: `${CLASSES_PAGE}/${book.classInfo.id}`, label: book.classInfo.name }
    : { href: GRADES_PAGE, label: "Chấm điểm" };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(
    new Date(),
  );

  return (
    <div className="rise mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={back.href}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted">Bảng điểm</p>
          <h1 className="font-heading text-3xl leading-tight break-words">{book.classInfo.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-muted">
            {book.classInfo.courseName ?? "Lớp học"}
            <ClassStatusBadge status={book.classInfo.status} />
          </p>
        </div>
        {book.canRecord ? (
          <NewAssessmentButton
            key={book.assessments.length}
            classId={book.classInfo.id}
            today={today}
          />
        ) : null}
      </header>

      <div className="mt-5 space-y-3">
        {done ? <NoticeBox tone="success" title={done} live /> : null}
        {book.closed ? (
          <NoticeBox tone="info" title="Lớp chưa vào học nên chưa nhập điểm được.">
            Điểm nhập được khi lớp đang học hoặc đã kết thúc.
          </NoticeBox>
        ) : null}
      </div>

      {sheet ? <SheetSection sheet={sheet} /> : null}

      <AssessmentList book={book} chosen={sheet?.assessment.id ?? null} />
      {book.assessments.length > 0 ? <Overview book={book} /> : null}
    </div>
  );
}

/**
 * [VI] Phần nhập/xem điểm một bài. / [EN] One test's entry or view section.
 * @req 3G
 */
function SheetSection({ sheet }: { sheet: ScoreSheet }) {
  const a = sheet.assessment;
  return (
    <section aria-labelledby="bai-dang-chon" className="mt-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="bai-dang-chon" className="font-heading text-2xl leading-tight break-words">
            {a.title}
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone={KIND_TONE[a.kind]}>{KIND_LABEL[a.kind]}</Badge>
            <span className="tabular-nums">{formatCalendarDate(a.takenOn)}</span>
            <span>· thang {formatScore(a.maxScore)}</span>
          </p>
        </div>
        {sheet.canRecord ? (
          <DeleteAssessmentButton assessmentId={a.id} title={a.title} scored={a.scored} />
        ) : null}
      </div>
      {sheet.canRecord ? (
        <ScoreEntryForm
          key={a.id}
          assessmentId={a.id}
          maxScore={a.maxScore}
          rows={sheet.rows.map((row) => ({
            studentId: row.studentId,
            code: row.code,
            fullName: row.fullName,
            left: row.left,
            score: row.cell.score,
            comment: row.cell.comment,
          }))}
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {sheet.rows.map((row) => (
            <li key={row.studentId} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{row.fullName}</p>
                <p className="text-xs text-muted">
                  {row.code}
                  {row.left ? " · Đã rời lớp" : ""}
                </p>
                {row.cell.comment ? (
                  <p className="mt-1 text-[15px] break-words whitespace-pre-line">
                    {row.cell.comment}
                  </p>
                ) : null}
              </div>
              <p className="font-bold tabular-nums">{scoreLine(row.cell.score, a.maxScore)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * [VI] Danh sách bài của lớp. / [EN] The class's test list.
 * @req 3G
 */
function AssessmentList({ book, chosen }: { book: Gradebook; chosen: string | null }) {
  const students = book.students.filter((s) => !s.left).length;
  return (
    <section aria-labelledby="ds-bai" className="mt-8">
      <h2 id="ds-bai" className="font-heading text-xl">
        Các bài kiểm tra
      </h2>
      {book.assessments.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted">
            <ClipboardList className="size-6" aria-hidden />
          </span>
          <p className="mt-3 font-semibold">Lớp chưa có bài kiểm tra nào.</p>
          <p className="mt-1 max-w-sm text-sm text-muted">
            {book.canRecord
              ? "Bấm “Thêm bài” để tạo bài đầu tiên, rồi nhập điểm cho từng học viên."
              : "Khi giáo viên tạo bài và nhập điểm, bảng điểm sẽ hiện ở đây."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {[...book.assessments].reverse().map((a) => {
            const avg = a.average === null ? null : percentOf(a.average, a.maxScore);
            const active = a.id === chosen;
            return (
              <li key={a.id}>
                <Link
                  href={gradebookHref(book.classInfo.id, a.id)}
                  aria-current={active ? "true" : undefined}
                  className={cx(
                    "flex h-full flex-col gap-2 rounded-card border bg-surface p-4 shadow-card transition-colors duration-150",
                    active
                      ? "border-primary ring-1 ring-primary"
                      : "border-line hover:border-ink/30",
                  )}
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                    <Badge tone={KIND_TONE[a.kind]}>{KIND_LABEL[a.kind]}</Badge>
                    <span className="tabular-nums">{formatCalendarDate(a.takenOn)}</span>
                  </span>
                  <span className="font-semibold break-words">{a.title}</span>
                  <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="text-muted tabular-nums">
                      {a.scored}/{students} có điểm
                      {a.average === null
                        ? ""
                        : ` · TB ${formatScore(a.average)}/${formatScore(a.maxScore)}`}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-brand">
                      <PencilLine className="size-4" aria-hidden />
                      {book.canRecord ? "Nhập điểm" : "Xem điểm"}
                    </span>
                  </span>
                  {avg !== null ? (
                    <span className="sr-only">Trung bình {percentText(avg)}</span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * [VI] Bảng tổng: HV × bài, kèm cột trung bình. / [EN] The overview: students × tests, with an average column.
 * @req 3G
 */
function Overview({ book }: { book: Gradebook }) {
  return (
    <section aria-labelledby="bang-tong" className="mt-10">
      <h2 id="bang-tong" className="font-heading text-xl">
        Bảng tổng
      </h2>
      <p className="mt-1 text-sm text-muted">
        Trung bình quy về phần trăm để bài thang 10 và bài thi thử HSK được tính ngang nhau.
      </p>
      <div className="mt-4 overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        <table className="w-full min-w-max border-collapse text-sm">
          <caption className="sr-only">Điểm từng học viên theo bài</caption>
          <thead>
            <tr className="border-b border-line bg-surface-2 text-left">
              <th scope="col" className="sticky left-0 z-10 bg-surface-2 px-4 py-3 font-semibold">
                Học viên
              </th>
              {book.assessments.map((a) => (
                <th key={a.id} scope="col" className="px-3 py-3 text-center font-semibold">
                  <Link
                    href={gradebookHref(book.classInfo.id, a.id)}
                    className="block max-w-36 truncate hover:underline"
                    title={a.title}
                  >
                    {a.title}
                  </Link>
                  <span className="block text-xs font-normal text-muted tabular-nums">
                    {formatCalendarDate(a.takenOn)}
                  </span>
                </th>
              ))}
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Trung bình
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {book.students.map((s) => {
              const band =
                s.averagePercent === null ? null : BAND_LOOK[scoreBand(s.averagePercent)];
              return (
                <tr key={s.studentId}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-semibold"
                  >
                    <span className="block max-w-48 truncate">{s.fullName}</span>
                    <span className="block text-xs font-normal text-muted">
                      {s.code}
                      {s.left ? " · Đã rời lớp" : ""}
                    </span>
                  </th>
                  {book.assessments.map((a) => {
                    const cell = s.cells[a.id];
                    const score = cell?.score ?? null;
                    const tone =
                      score === null
                        ? null
                        : BAND_LOOK[scoreBand(percentOf(score, a.maxScore))].tone;
                    return (
                      <td
                        key={a.id}
                        className={cx(
                          "px-3 py-3 text-center font-semibold tabular-nums",
                          tone ? TONE_TEXT[tone] : "text-muted",
                        )}
                        title={cell?.comment ?? undefined}
                      >
                        {score === null ? "—" : formatScore(score)}
                      </td>
                    );
                  })}
                  <td className="px-4 py-3 text-right">
                    <span className="font-bold tabular-nums">{percentText(s.averagePercent)}</span>
                    {band ? (
                      <Badge tone={band.tone} className="ml-2">
                        {band.label}
                      </Badge>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
