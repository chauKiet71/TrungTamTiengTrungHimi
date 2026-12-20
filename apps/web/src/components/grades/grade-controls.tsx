/**
 * [VI] Các form của bảng điểm (3G, G6-01), chỉ GV đang dạy lớp và Chủ TT thấy:
 *      - "Thêm bài": hộp thoại chọn loại bài (tự điền thang điểm mặc định: 10, thi thử HSK 300), tên, ngày, thang điểm.
 *      - Nhập điểm một bài, làm cho điện thoại trước: mỗi HV một dòng với ô điểm (bàn phím số, nhận "8,5") và ô nhận
 *        xét; ô điểm báo lỗi ngay khi gõ và hiện mức Tốt / Đạt / Cần cố gắng; thanh dưới luôn hiện "x/N có điểm" và
 *        nút "Lưu điểm". Để trống cả hai ô là xóa điểm cũ.
 *      - "Xóa bài": hỏi lại, nói rõ điểm của bài mất theo.
 *      Máy chủ kiểm lại mọi điều kiện và che số điện thoại trong nhận xét.
 * [EN] Gradebook forms (3G, G6-01), shown only to the class's teachers and owners:
 *      - "Add test": a dialog with kind (pre-fills the default scale: 10, HSK mock 300), title, day and scale.
 *      - Score entry for one test, phone first: one row per student with a score box (numeric keyboard, accepts
 *        "8,5") and a comment box; score boxes flag errors as you type and show Good / Pass / Needs work; a sticky bar
 *        always shows "x/N scored" and "Save scores". Leaving both boxes blank clears an old grade.
 *      - "Delete test": asks again, saying its scores go too.
 *      The server re-checks everything and masks phone numbers in comments.
 * @req 3G, 10
 */
"use client";
import {
  ASSESSMENT_KINDS,
  DEFAULT_MAX_SCORE,
  GRADE_LIMITS,
  parseScore,
  percentOf,
  scoreBand,
  type AssessmentKindId,
} from "@ttt/domain/grades/client";
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  cx,
  describedBy,
  Dialog,
  Field,
  FIELD_CLASS,
  NoticeBox,
} from "@ttt/ui";
import { Check, FilePlus2, Trash2 } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  createAssessmentAction,
  deleteAssessmentAction,
  saveGradesAction,
  type GradeFormState,
} from "@/lib/grade-actions";
import {
  BAND_LOOK,
  formatScore,
  KIND_LABEL,
  noticeForGradeFailure,
  scoreIssueText,
} from "@/lib/grade-messages";

/** [VI] Lời báo lỗi chung của form điểm. / [EN] Shared grade form failure notice. */
function FailureNotice({ state }: { state: GradeFormState }) {
  if (!state.failure) return null;
  const notice = noticeForGradeFailure(state.failure);
  return (
    <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Nút "Thêm bài" và hộp thoại tạo bài đánh giá. `today` là hôm nay ("YYYY-MM-DD").
 * [EN] The "Add test" button and its dialog. `today` is today ("YYYY-MM-DD").
 * @req 3G
 */
export function NewAssessmentButton({ classId, today }: { classId: string; today: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<GradeFormState, FormData>(
    createAssessmentAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [kind, setKind] = useState<AssessmentKindId>("QUIZ");
  const [title, setTitle] = useState("");
  const [takenOn, setTakenOn] = useState(today);
  const [maxScore, setMaxScore] = useState(String(DEFAULT_MAX_SCORE.QUIZ));
  const [scaleTouched, setScaleTouched] = useState(false);
  const id = useId();
  const errors = state.errors ?? {};

  return (
    <>
      <Button type="button" icon={FilePlus2} onClick={() => setOpen(true)}>
        Thêm bài
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Thêm bài kiểm tra"
        description="Tạo bài rồi nhập điểm cho từng học viên. Học viên chỉ thấy điểm của mình."
      >
        <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label="Thêm bài kiểm tra">
          <input type="hidden" name="classId" value={classId} />
          <FailureNotice state={state.failure === "invalid" ? { attempt: 0 } : state} />
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Loại bài</legend>
            <div className="grid grid-cols-2 gap-2">
              {ASSESSMENT_KINDS.map((value) => (
                <label
                  key={value}
                  className={cx(
                    "flex min-h-11 cursor-pointer items-center justify-center rounded-ctl border px-3 text-sm font-semibold transition-colors duration-150 select-none",
                    "has-focus-visible:ring-2 has-focus-visible:ring-ink has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-surface",
                    kind === value
                      ? "border-primary bg-primary text-primary-fg"
                      : "border-line bg-surface-2 text-muted hover:text-ink",
                  )}
                >
                  <input
                    type="radio"
                    name="kind"
                    value={value}
                    className="sr-only"
                    checked={kind === value}
                    onChange={() => {
                      setKind(value);
                      if (!scaleTouched) setMaxScore(String(DEFAULT_MAX_SCORE[value]));
                    }}
                  />
                  {KIND_LABEL[value]}
                </label>
              ))}
            </div>
            {errors.kind ? <p className="mt-1 text-sm text-danger">{errors.kind}</p> : null}
          </fieldset>
          <Field
            id={`${id}-title`}
            label="Tên bài"
            hint="Ví dụ: Bài 5 — Từ vựng, Thi thử HSK 3 lần 1."
            error={errors.title}
          >
            <input
              id={`${id}-title`}
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={GRADE_LIMITS.titleMax}
              autoComplete="off"
              required
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={describedBy(`${id}-title`, { hint: true, error: errors.title })}
              className={FIELD_CLASS}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={`${id}-day`} label="Ngày làm bài" error={errors.takenOn}>
              <input
                id={`${id}-day`}
                name="takenOn"
                type="date"
                value={takenOn}
                onChange={(event) => setTakenOn(event.target.value)}
                required
                aria-invalid={errors.takenOn ? true : undefined}
                aria-describedby={describedBy(`${id}-day`, { error: errors.takenOn })}
                className={FIELD_CLASS}
              />
            </Field>
            <Field
              id={`${id}-max`}
              label="Thang điểm"
              hint="HSK 1–2 chấm thang 200."
              error={errors.maxScore}
            >
              <input
                id={`${id}-max`}
                name="maxScore"
                inputMode="decimal"
                value={maxScore}
                onChange={(event) => {
                  setScaleTouched(true);
                  setMaxScore(event.target.value);
                }}
                required
                autoComplete="off"
                aria-invalid={errors.maxScore ? true : undefined}
                aria-describedby={describedBy(`${id}-max`, { hint: true, error: errors.maxScore })}
                className={FIELD_CLASS}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" icon={FilePlus2} loading={pending}>
              Tạo bài
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** [VI] Một HV trên form nhập điểm. / [EN] One student on the score form. */
export interface ScoreRow {
  studentId: string;
  code: string;
  fullName: string;
  left: boolean;
  score: number | null;
  comment: string | null;
}

/**
 * [VI] Form nhập điểm một bài. / [EN] The score entry form of one test.
 * @req 3G, 10
 */
export function ScoreEntryForm({
  assessmentId,
  maxScore,
  rows,
}: {
  assessmentId: string;
  maxScore: number;
  rows: readonly ScoreRow[];
}) {
  const [scores, setScores] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      rows.map((r) => [r.studentId, r.score === null ? "" : formatScore(r.score)]),
    ),
  );
  const [comments, setComments] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.studentId, r.comment ?? ""])),
  );
  const [state, formAction, pending] = useActionState<GradeFormState, FormData>(saveGradesAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const parsed = Object.fromEntries(
    rows.map((r) => [r.studentId, parseScore(scores[r.studentId] ?? "", maxScore)]),
  );
  const scored = Object.values(parsed).filter((p) => p.ok && p.score !== null).length;
  const hasErrors = Object.values(parsed).some((p) => !p.ok);
  const serverIssue = state.issue;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label="Nhập điểm">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <FailureNotice state={state} />
      {rows.length === 0 ? (
        <p className="rounded-card border border-dashed border-line bg-surface px-4 py-6 text-[15px] text-muted">
          Lớp chưa có học viên nào để nhập điểm.
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {rows.map((row) => {
            const result = parsed[row.studentId];
            const local = result && !result.ok ? scoreIssueText(result.issue, maxScore) : undefined;
            const remote =
              serverIssue?.kind === "score" && serverIssue.studentId === row.studentId
                ? scoreIssueText(serverIssue.issue, maxScore)
                : serverIssue?.kind === "comment_too_long" &&
                    serverIssue.studentId === row.studentId
                  ? `Nhận xét tối đa ${String(GRADE_LIMITS.commentMax)} ký tự.`
                  : undefined;
            const error = local ?? remote;
            const band =
              result?.ok && result.score !== null
                ? BAND_LOOK[scoreBand(percentOf(result.score, maxScore))]
                : null;
            const scoreId = `${id}-s-${row.studentId}`;
            const commentId = `${id}-c-${row.studentId}`;
            return (
              <li
                key={row.studentId}
                className="grid scroll-mt-20 scroll-mb-40 gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1.4fr)] sm:items-start"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={row.fullName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{row.fullName}</p>
                    <p className="text-xs text-muted">
                      {row.code}
                      {row.left ? " · Đã rời lớp" : ""}
                    </p>
                  </div>
                </div>
                <div>
                  <label htmlFor={scoreId} className="sr-only">
                    Điểm của {row.fullName}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id={scoreId}
                      name={`score:${row.studentId}`}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="—"
                      value={scores[row.studentId] ?? ""}
                      onChange={(event) =>
                        setScores((current) => ({
                          ...current,
                          [row.studentId]: event.target.value,
                        }))
                      }
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${scoreId}-error` : undefined}
                      className={cx(FIELD_CLASS, "w-20 text-center tabular-nums")}
                    />
                    <span className="text-sm text-muted tabular-nums">
                      /{formatScore(maxScore)}
                    </span>
                  </div>
                  {error ? (
                    <p id={`${scoreId}-error`} className="mt-1 text-sm text-danger">
                      {error}
                    </p>
                  ) : band ? (
                    <Badge tone={band.tone} className="mt-1.5">
                      {band.label}
                    </Badge>
                  ) : null}
                </div>
                <div>
                  <label htmlFor={commentId} className="sr-only">
                    Nhận xét cho {row.fullName}
                  </label>
                  <textarea
                    id={commentId}
                    name={`comment:${row.studentId}`}
                    rows={1}
                    maxLength={GRADE_LIMITS.commentMax}
                    placeholder="Nhận xét (không bắt buộc)"
                    value={comments[row.studentId] ?? ""}
                    onChange={(event) =>
                      setComments((current) => ({
                        ...current,
                        [row.studentId]: event.target.value,
                      }))
                    }
                    className={cx(FIELD_CLASS, "min-h-11 resize-y")}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="sticky bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-(--z-sticky) flex items-center gap-3 rounded-card border border-line bg-surface/95 p-3 shadow-card backdrop-blur lg:bottom-4">
        <p className="min-w-0 flex-1 text-sm" aria-live="polite">
          <span className="text-base font-bold tabular-nums">
            {scored}/{rows.length} có điểm
          </span>
          {hasErrors ? (
            <span className="block text-danger sm:inline sm:before:content-['_·_']">
              Còn ô điểm chưa đúng
            </span>
          ) : null}
        </p>
        <Button
          type="submit"
          icon={Check}
          loading={pending}
          disabled={hasErrors || rows.length === 0}
        >
          Lưu điểm
        </Button>
      </div>
    </form>
  );
}

/**
 * [VI] Nút "Xóa bài" kèm hộp hỏi lại. / [EN] The "Delete test" button with a confirmation dialog.
 * @req 3G
 */
export function DeleteAssessmentButton({
  assessmentId,
  title,
  scored,
}: {
  assessmentId: string;
  title: string;
  scored: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<GradeFormState, FormData>(
    deleteAssessmentAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <FailureNotice state={state} />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Trash2}
        onClick={() => setOpen(true)}
        aria-label={`Xóa bài ${title}`}
      >
        Xóa bài
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Xóa bài "${title}"?`}
        consequence={
          scored > 0
            ? `${String(scored)} điểm đã nhập của bài sẽ bị xóa theo và không khôi phục được.`
            : "Bài chưa có điểm nào. Thao tác không khôi phục được."
        }
        confirmLabel="Xóa bài"
        danger
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("assessmentId", assessmentId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}
