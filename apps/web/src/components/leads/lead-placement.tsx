/**
 * [VI] Khối "Test xếp lớp" ở trang lead (mục Q, G2B-03): kết quả mới nhất (điểm từng kỹ năng dạng thanh, điểm trung
 *      bình, trình độ đề xuất), các lần test trước, danh sách "Lớp phù hợp còn chỗ" (lịch tuần, ngày khai giảng, học
 *      phí, số chỗ còn lại, mở trang lớp), và form ghi kết quả: nhập điểm thì trình độ gợi ý hiện ngay và được chọn sẵn
 *      cho tới khi người test tự chọn trình độ khác.
 * [EN] The "Placement test" block on the lead page (section Q, G2B-03): the latest result (per-skill bars, average,
 *      recommended level), earlier tests, "Matching classes with seats" (weekly slots, start date, fee, seats left,
 *      link to the class), and the result form: typing scores shows the suggested level at once and preselects it
 *      until the tester picks another level.
 * @req Q, 10
 */
"use client";
import {
  PLACEMENT_LEVEL_LABEL,
  PLACEMENT_LEVELS,
  PLACEMENT_SKILL_LABEL,
  PLACEMENT_SKILLS,
  suggestLevel,
  type LeadNeedId,
  type PlacementInput,
  type PlacementLevelId,
  type PlacementScores,
} from "@ttt/domain/leads/client";
import { Badge, Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { ChevronRight, ClipboardCheck, School, Sparkles } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { formatSchedule } from "@/lib/class-messages";
import { recordPlacementAction, type PlacementFormState } from "@/lib/lead-actions";
import {
  leadDay,
  leadWhen,
  noticeForPlacement,
  placementFieldError,
  seatsText,
} from "@/lib/lead-messages";
import { formatVnd } from "@/lib/teacher-messages";

/** [VI] Một lần test để hiển thị. / [EN] One test for display. */
export interface PlacementItem {
  id: string;
  scores: PlacementScores;
  average: number | null;
  level: PlacementLevelId;
  note: string | null;
  testedAt: Date;
  testerName: string | null;
}

/** [VI] Một lớp gợi ý. / [EN] One suggested class. */
export interface SuggestedClass {
  classId: string;
  name: string;
  courseName: string;
  status: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED";
  tuitionVnd: number;
  seatsLeft: number;
  startsOn: Date;
  slots: { weekday: number; startMinute: number; durationMinutes: number }[];
}

/**
 * [VI] Khối test xếp lớp. / [EN] The placement block.
 * @req Q
 */
export function LeadPlacement({
  leadId,
  need,
  tests,
  classes,
  canRecord,
}: {
  leadId: string;
  need: LeadNeedId;
  tests: PlacementItem[];
  classes: SuggestedClass[];
  canRecord: boolean;
}) {
  const [latest, ...earlier] = tests;
  return (
    <div className="space-y-5">
      {latest ? (
        <LatestResult test={latest} />
      ) : (
        <p className="rounded-ctl border border-dashed border-line px-4 py-3 text-sm text-muted">
          Chưa có kết quả test. Ghi điểm để hệ thống gợi ý trình độ và lớp phù hợp.
        </p>
      )}
      {latest ? <Suggestions level={latest.level} classes={classes} /> : null}
      {earlier.length > 0 ? (
        <details className="rounded-ctl border border-line px-4 py-2">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">
            Các lần test trước ({earlier.length})
          </summary>
          <ul className="divide-y divide-line pb-2">
            {earlier.map((test) => (
              <li key={test.id} className="py-2 text-sm">
                <span className="font-semibold">{PLACEMENT_LEVEL_LABEL[test.level]}</span>
                <span className="text-muted">
                  {" · "}TB {test.average ?? "–"}
                  {" · "}
                  {leadDay(test.testedAt)}
                  {test.testerName ? ` · ${test.testerName}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {canRecord ? <PlacementForm leadId={leadId} need={need} /> : null}
    </div>
  );
}

/**
 * [VI] Kết quả mới nhất: thanh điểm từng kỹ năng, điểm trung bình, trình độ đề xuất.
 * [EN] The latest result: per-skill bars, average, recommended level.
 */
function LatestResult({ test }: { test: PlacementItem }) {
  return (
    <div className="rounded-ctl border border-line p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-muted">
          Test lúc {leadWhen(test.testedAt)}
          {test.testerName ? ` · ${test.testerName}` : ""}
        </p>
        <p className="flex items-center gap-2">
          <span className="text-sm text-muted">Trình độ đề xuất</span>
          <Badge tone="brand">{PLACEMENT_LEVEL_LABEL[test.level]}</Badge>
        </p>
      </div>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {PLACEMENT_SKILLS.map((skill) => {
          const score = test.scores[skill];
          return (
            <div key={skill}>
              <div className="flex justify-between text-sm">
                <dt className="font-medium">{PLACEMENT_SKILL_LABEL[skill]}</dt>
                <dd className="tabular-nums text-muted">
                  {score === null ? "Không test" : `${String(score)}/100`}
                </dd>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                {score === null ? null : (
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{ width: `${String(score)}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </dl>
      <p className="mt-3 text-sm">
        Điểm trung bình: <span className="font-semibold tabular-nums">{test.average ?? "–"}</span>
      </p>
      {test.note ? <p className="mt-2 text-[15px] whitespace-pre-line">{test.note}</p> : null}
    </div>
  );
}

/**
 * [VI] Lớp phù hợp còn chỗ theo trình độ của lần test mới nhất. / [EN] Matching classes with seats for the level.
 */
function Suggestions({ level, classes }: { level: PlacementLevelId; classes: SuggestedClass[] }) {
  return (
    <div id="lop-goi-y" className="scroll-mt-24">
      <h3 className="flex items-center gap-2 font-semibold">
        <Sparkles className="size-5 text-brand" aria-hidden />
        Lớp {PLACEMENT_LEVEL_LABEL[level]} còn chỗ
      </h3>
      {classes.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          Chưa có lớp {PLACEMENT_LEVEL_LABEL[level]} đang tuyển hoặc đang học còn chỗ. Có thể ghi
          lead vào danh sách chờ khi mở lớp mới.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line rounded-ctl border border-line">
          {classes.map((row) => (
            <li
              key={row.classId}
              className="relative flex items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface-2"
            >
              <School className="size-5 shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/quan-tri/lop-hoc/${row.classId}`}
                  className="font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-ctl focus-visible:after:outline-2 focus-visible:after:outline-brand"
                >
                  {row.name}
                </Link>
                <p className="text-sm text-muted">
                  {row.courseName} · {formatSchedule(row.slots)}
                </p>
                <p className="text-xs text-muted">
                  {row.status === "RECRUITING"
                    ? `Khai giảng ${leadDay(row.startsOn)}`
                    : "Đang học (vào giữa khóa)"}
                  {" · "}
                  {formatVnd(row.tuitionVnd)}
                </p>
              </div>
              <Badge tone={row.seatsLeft <= 2 ? "warning" : "success"}>
                {seatsText(row.seatsLeft)}
              </Badge>
              <ChevronRight className="hidden size-4 shrink-0 text-muted sm:block" aria-hidden />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const EMPTY_SCORES = { listening: "", speaking: "", reading: "", writing: "" };

/**
 * [VI] Form ghi kết quả test: điểm từng kỹ năng, trình độ (gợi ý sẵn), ghi chú.
 * [EN] The result form: per-skill scores, level (suggested), note.
 * @req Q, 10
 */
function PlacementForm({ leadId, need }: { leadId: string; need: LeadNeedId }) {
  const [state, formAction, pending] = useActionState<PlacementFormState, FormData>(
    recordPlacementAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [scores, setScores] = useState(EMPTY_SCORES);
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const parsed = Object.fromEntries(
    PLACEMENT_SKILLS.map((skill) => {
      const value = Number(scores[skill]);
      const ok = /^\d{1,3}$/.test(scores[skill].trim()) && value <= 100;
      return [skill, ok ? value : null];
    }),
  ) as PlacementScores;
  const suggestion = suggestLevel(parsed, need);
  const level = picked ?? suggestion ?? "";
  const errors = state.failure === "invalid" ? (state.errors ?? {}) : {};
  const notice = state.failure ? noticeForPlacement(state.failure) : undefined;
  const errorOf = (key: keyof PlacementInput) => {
    const issue = errors[key];
    return issue ? placementFieldError(key, issue) : undefined;
  };

  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    (bad ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-ctl border border-line bg-surface-2 p-4"
    >
      <h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
        <ClipboardCheck className="size-5 text-brand" aria-hidden />
        Ghi kết quả test
      </h3>
      <input type="hidden" name="leadId" value={leadId} />
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox tone={notice.tone} title={notice.title} live>
            {notice.body}
          </NoticeBox>
        </div>
      ) : null}
      <p className="text-sm text-muted">Điểm từ 0 đến 100, bỏ trống kỹ năng không test.</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {PLACEMENT_SKILLS.map((skill) => (
          <Field
            key={skill}
            id={`${id}-${skill}`}
            label={`Điểm ${PLACEMENT_SKILL_LABEL[skill].toLowerCase()}`}
            error={errorOf(skill)}
          >
            <input
              id={`${id}-${skill}`}
              name={skill}
              inputMode="numeric"
              maxLength={3}
              autoComplete="off"
              value={scores[skill]}
              onChange={(event) =>
                setScores((current) => ({ ...current, [skill]: event.target.value }))
              }
              aria-invalid={errors[skill] ? true : undefined}
              aria-describedby={describedBy(`${id}-${skill}`, { error: errors[skill] })}
              className={cx(FIELD_CLASS, "tabular-nums")}
            />
          </Field>
        ))}
      </div>
      <Field
        id={`${id}-level`}
        label="Trình độ đề xuất"
        hint={
          suggestion
            ? `Hệ thống gợi ý ${PLACEMENT_LEVEL_LABEL[suggestion]} theo điểm${need === "COMMUNICATION" ? " và nhu cầu giao tiếp" : " trung bình"}.`
            : "Nhập điểm để có gợi ý."
        }
        error={errorOf("level")}
      >
        <select
          id={`${id}-level`}
          name="level"
          value={level}
          onChange={(event) => setPicked(event.target.value)}
          aria-invalid={errors.level ? true : undefined}
          aria-describedby={describedBy(`${id}-level`, { hint: true, error: errors.level })}
          className={FIELD_CLASS}
        >
          <option value="">Chọn trình độ</option>
          {PLACEMENT_LEVELS.map((value) => (
            <option key={value} value={value}>
              {PLACEMENT_LEVEL_LABEL[value]}
              {value === suggestion ? " (gợi ý)" : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-note`} label="Nhận xét" optional error={errorOf("note")}>
        <textarea
          id={`${id}-note`}
          name="note"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ví dụ: nghe tốt, phát âm thanh điệu cần luyện"
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describedBy(`${id}-note`, { error: errors.note })}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" icon={ClipboardCheck} loading={pending}>
          Lưu kết quả test
        </Button>
      </div>
    </form>
  );
}
