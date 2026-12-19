/**
 * [VI] Màn điểm danh của GV (3F, G2-06), làm cho điện thoại trước: mỗi HV một dòng với 4 nút Có mặt / Muộn / Có phép /
 *      Vắng (nút radio thật, bàn phím dùng mũi tên được), mặc định "Có mặt" nên GV chỉ chạm người vắng; nút "Tất cả có
 *      mặt"; thanh dưới luôn hiện "x/N có mặt" và nút "Lưu điểm danh". Mục tiêu lớp 20 HV ≤ 30 giây (mục 2A).
 * [EN] The teacher's attendance screen (3F, G2-06), phone first: one row per student with 4 buttons Present / Late /
 *      Excused / Absent (real radio inputs, arrow keys work), "Present" by default so teachers only tap absentees; an
 *      "All present" button; a sticky bar always shows "x/N present" and "Save attendance". Target: a class of 20 in
 *      30 seconds or less (section 2A).
 * @req 3F, 10
 */
"use client";
import { ATTENDANCE_STATUSES, tally, type AttendanceStatusId } from "@ttt/domain/attendance/client";
import { Avatar, Button, NoticeBox, cx } from "@ttt/ui";
import { Check, CheckCheck } from "lucide-react";
import { useActionState, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { saveAttendanceAction, type AttendanceFormState } from "@/lib/attendance-actions";
import {
  breakdownLine,
  MARK_LOOK,
  noticeForAttendanceFailure,
  presentLine,
} from "@/lib/attendance-messages";

/** [VI] Một HV trên form. / [EN] One student on the form. */
export interface FormStudent {
  studentId: string;
  fullName: string;
  code: string;
  status: AttendanceStatusId | null;
  left: boolean;
  /** [VI] HV lớp khác học bù buổi này (G2-20). / [EN] A make-up student from another class (G2-20). */
  guest: boolean;
}

/**
 * [VI] Form điểm danh cả buổi. / [EN] The whole-session attendance form.
 * @req 3F
 */
export function AttendanceForm({
  sessionId,
  students,
}: {
  sessionId: string;
  students: readonly FormStudent[];
}) {
  const [marks, setMarks] = useState<Record<string, AttendanceStatusId>>(() =>
    Object.fromEntries(students.map((s) => [s.studentId, s.status ?? "PRESENT"])),
  );
  const [state, formAction, pending] = useActionState<AttendanceFormState, FormData>(
    saveAttendanceAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const counts = tally(Object.values(marks));
  const notice = state.failure ? noticeForAttendanceFailure(state.failure) : null;
  const allPresent = counts.present === students.length;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <input type="hidden" name="sessionId" value={sessionId} />
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}

      <section
        aria-labelledby="dd-title"
        className="overflow-hidden rounded-card border border-line bg-surface shadow-card"
      >
        <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <h2 id="dd-title" className="font-heading text-lg">
            {students.length} học viên
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={CheckCheck}
            className="ml-auto"
            disabled={allPresent}
            onClick={() =>
              setMarks(Object.fromEntries(students.map((s) => [s.studentId, "PRESENT"])))
            }
          >
            Tất cả có mặt
          </Button>
        </header>
        {students.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-muted">
            Lớp chưa có học viên nào vào ngày học này. Bạn vẫn lưu được để Giáo vụ xác nhận buổi
            dạy.
          </p>
        ) : null}
        <ul className="divide-y divide-line">
          {students.map((student) => (
            <li
              key={student.studentId}
              className="flex scroll-mt-20 scroll-mb-40 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
            >
              <Avatar name={student.fullName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{student.fullName}</p>
                <p className="text-xs text-muted">
                  {student.code}
                  {student.left ? " · Đã rời lớp" : ""}
                  {student.guest ? " · Học bù" : ""}
                </p>
              </div>
              <fieldset className="flex w-full gap-1 sm:w-auto">
                <legend className="sr-only">Điểm danh {student.fullName}</legend>
                {ATTENDANCE_STATUSES.map((status) => {
                  const look = MARK_LOOK[status];
                  const checked = marks[student.studentId] === status;
                  return (
                    <label
                      key={status}
                      className={cx(
                        "flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-ctl px-2.5 text-sm font-semibold whitespace-nowrap transition-colors duration-150 select-none sm:flex-none",
                        "has-focus-visible:ring-2 has-focus-visible:ring-ink has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-surface",
                        checked ? look.on : "bg-surface-2 text-muted hover:text-ink",
                      )}
                    >
                      <input
                        type="radio"
                        className="sr-only"
                        name={`mark:${student.studentId}`}
                        value={status}
                        checked={checked}
                        onChange={() =>
                          setMarks((current) => ({ ...current, [student.studentId]: status }))
                        }
                      />
                      <span aria-hidden className="sm:hidden">
                        {look.short}
                      </span>
                      <span className="sr-only sm:not-sr-only">{look.label}</span>
                    </label>
                  );
                })}
              </fieldset>
            </li>
          ))}
        </ul>
      </section>

      <div className="sticky bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-(--z-sticky) flex items-center gap-3 rounded-card border border-line bg-surface/95 p-3 shadow-card backdrop-blur lg:bottom-4">
        <p className="min-w-0 flex-1 text-sm" aria-live="polite">
          <span className="text-base font-bold tabular-nums">
            {presentLine(counts, students.length)}
          </span>
          <span className="block truncate text-muted sm:inline sm:before:content-['_·_']">
            {breakdownLine(counts)}
          </span>
        </p>
        <Button type="submit" icon={Check} loading={pending}>
          Lưu điểm danh
        </Button>
      </div>
    </form>
  );
}
