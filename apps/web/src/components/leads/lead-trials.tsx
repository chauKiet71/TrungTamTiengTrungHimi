/**
 * [VI] Khối "Học thử" ở trang lead (mục Q, G2B-04): các buổi học thử (lớp, bài, giờ, GV, trạng thái, nhận xét của GV),
 *      nút "Bỏ học thử" cho buổi chưa có nhận xét, và form gắn vào một buổi sắp tới (nhóm theo lớp, lớp đúng trình độ
 *      của lần test mới nhất đứng trước). GV của buổi chỉ thấy tên người học thử.
 * [EN] The "Trial lessons" block on the lead page (section Q, G2B-04): trials (class, lesson, time, teacher, status,
 *      the teacher's comment), "Remove trial" for unreviewed ones, and a form to attach an upcoming session (grouped
 *      by class, classes at the latest test's level first). The session's teacher sees only the guest's name.
 * @req Q, 10
 */
"use client";
import { TRIAL_LIMITS, TRIAL_STATUS_LABEL, type TrialStatusId } from "@ttt/domain/leads/client";
import { Badge, Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { GraduationCap, MessageSquareQuote, Plus, X } from "lucide-react";
import { useActionState, useId } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { bookTrialAction, cancelTrialAction, type TrialFormState } from "@/lib/lead-actions";
import { leadWhen, noticeForTrial, trialSessionLabel } from "@/lib/lead-messages";

/** [VI] Một buổi học thử để hiển thị. / [EN] One trial for display. */
export interface TrialItem {
  id: string;
  className: string;
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
  online: boolean;
  room: string | null;
  teacherName: string | null;
  status: TrialStatusId;
  comment: string | null;
  reviewerName: string | null;
  reviewedAt: Date | null;
  sessionCancelled: boolean;
  canCancel: boolean;
}

/** [VI] Một buổi có thể chọn. / [EN] One selectable session. */
export interface TrialChoice {
  sessionId: string;
  classId: string;
  className: string;
  lessonNo: number;
  startsAt: Date;
  endsAt: Date;
  levelMatch: boolean;
}

const STATUS_TONE: Record<TrialStatusId, "brand" | "success" | "neutral"> = {
  BOOKED: "brand",
  ATTENDED: "success",
  ABSENT: "neutral",
};

/**
 * [VI] Khối học thử: danh sách và form gắn buổi. / [EN] The trial block: the list and the booking form.
 * @req Q
 */
export function LeadTrials({
  leadId,
  items,
  choices,
  canBook,
  settled,
}: {
  leadId: string;
  items: TrialItem[];
  choices: TrialChoice[];
  canBook: boolean;
  /** [VI] Lead đã chốt (không gắn thêm). / [EN] The lead is settled (no more trials). */
  settled: boolean;
}) {
  const [cancelState, cancelAction, cancelling] = useActionState<TrialFormState, FormData>(
    cancelTrialAction,
    { attempt: 0 },
  );
  const onCancel = useKeptSubmit(cancelAction);
  const cancelNotice = cancelState.failure ? noticeForTrial(cancelState.failure) : undefined;

  return (
    <div className="space-y-4">
      {cancelNotice ? (
        <NoticeBox tone={cancelNotice.tone} title={cancelNotice.title} live>
          {cancelNotice.body}
        </NoticeBox>
      ) : null}
      {items.length === 0 ? (
        <p className="rounded-ctl border border-dashed border-line px-4 py-3 text-sm text-muted">
          Chưa có buổi học thử. Chọn một buổi sắp tới để người học ngồi học cùng lớp.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-ctl border border-line">
          {items.map((item) => {
            const label = trialSessionLabel(item);
            return (
              <li key={item.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <span
                  className={cx(
                    "mt-0.5 grid size-9 shrink-0 place-items-center rounded-full",
                    item.status === "BOOKED" ? "bg-brand/10 text-brand" : "bg-surface-2 text-muted",
                  )}
                >
                  <GraduationCap className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{label}</span>
                    <Badge tone={STATUS_TONE[item.status]}>{TRIAL_STATUS_LABEL[item.status]}</Badge>
                    {item.sessionCancelled ? <Badge tone="warning">Buổi đã nghỉ</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {item.online ? "Trực tuyến" : `Phòng ${item.room ?? "?"}`}
                    {" · "}
                    {item.teacherName ? `GV ${item.teacherName}` : "Chưa có GV"}
                  </p>
                  {item.comment ? (
                    <blockquote className="mt-2 flex gap-2 rounded-ctl bg-surface-2/70 px-3 py-2 text-[15px]">
                      <MessageSquareQuote
                        className="mt-0.5 size-4 shrink-0 text-muted"
                        aria-hidden
                      />
                      <span className="whitespace-pre-line">{item.comment}</span>
                    </blockquote>
                  ) : null}
                  {item.reviewedAt ? (
                    <p className="mt-1 text-xs text-muted">
                      Nhận xét lúc {leadWhen(item.reviewedAt)}
                      {item.reviewerName ? ` · ${item.reviewerName}` : ""}
                    </p>
                  ) : item.status === "BOOKED" ? (
                    <p className="mt-1 text-xs text-muted">GV ghi nhận xét sau giờ vào lớp.</p>
                  ) : null}
                </div>
                {item.canCancel ? (
                  <form onSubmit={onCancel} className="w-full sm:w-auto">
                    <input type="hidden" name="trialId" value={item.id} />
                    <Button
                      type="submit"
                      variant="ghost"
                      icon={X}
                      loading={cancelling}
                      block
                      aria-label={`Bỏ học thử: ${label}`}
                    >
                      Bỏ học thử
                    </Button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canBook ? (
        <TrialForm leadId={leadId} choices={choices} />
      ) : settled ? null : (
        <p className="text-sm text-muted">
          Lead đang có {TRIAL_LIMITS.bookedPerLead} buổi học thử chờ GV nhận xét, bỏ bớt để gắn
          thêm.
        </p>
      )}
    </div>
  );
}

/**
 * [VI] Form gắn buổi học thử: chọn buổi (nhóm theo lớp). / [EN] The trial form: pick a session (grouped by class).
 * @req Q, 10
 */
function TrialForm({ leadId, choices }: { leadId: string; choices: TrialChoice[] }) {
  const [state, action, pending] = useActionState<TrialFormState, FormData>(bookTrialAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(action);
  const id = useId();
  const notice = state.failure ? noticeForTrial(state.failure) : undefined;
  const groups = new Map<string, { name: string; match: boolean; items: TrialChoice[] }>();
  for (const choice of choices) {
    const group = groups.get(choice.classId) ?? {
      name: choice.className,
      match: choice.levelMatch,
      items: [],
    };
    group.items.push(choice);
    groups.set(choice.classId, group);
  }

  if (choices.length === 0) {
    return (
      <p className="rounded-ctl border border-dashed border-line px-4 py-3 text-sm text-muted">
        Chưa có buổi học nào trong {TRIAL_LIMITS.daysAhead} ngày tới để gắn học thử.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-ctl border border-line p-4" noValidate>
      <input type="hidden" name="leadId" value={leadId} />
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <Field
        id={`${id}-session`}
        label="Buổi học thử"
        hint="Lớp đúng trình độ của lần test mới nhất đứng đầu. GV của buổi chỉ thấy tên, không thấy số điện thoại."
      >
        <select
          id={`${id}-session`}
          name="sessionId"
          defaultValue=""
          required
          aria-invalid={state.failure === "invalid" || undefined}
          aria-describedby={describedBy(`${id}-session`, { hint: true })}
          className={FIELD_CLASS}
        >
          <option value="" disabled>
            Chọn buổi học
          </option>
          {[...groups.entries()].map(([classId, group]) => (
            <optgroup
              key={classId}
              label={group.match ? `${group.name} (đúng trình độ)` : group.name}
            >
              {group.items.map((choice) => (
                <option key={choice.sessionId} value={choice.sessionId}>
                  {trialSessionLabel(choice)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <Button type="submit" icon={Plus} loading={pending}>
        Gắn học thử
      </Button>
    </form>
  );
}
