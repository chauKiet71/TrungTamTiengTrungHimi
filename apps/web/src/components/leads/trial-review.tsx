/**
 * [VI] Khối "Người học thử" ở trang điểm danh (mục Q, G2B-04): GV dạy lớp thấy TÊN người học thử (không SĐT/email),
 *      từ giờ vào lớp chọn "Có đến"/"Không đến" và viết nhận xét cho Giáo vụ tư vấn tiếp; sửa lại được. Chủ TT, Giáo vụ
 *      có thêm lối mở hồ sơ tuyển sinh. Người học thử không có tài khoản, không vào danh sách điểm danh hay chat.
 * [EN] The "Trial guests" block on the attendance page (section Q, G2B-04): the class's teacher sees the guest's NAME
 *      (no phone/email), and from the start time picks "Attended"/"Absent" and writes a comment for staff to follow
 *      up; editable later. Owners and staff also get a link to the enrolment record. Trial guests have no account and
 *      never appear on the attendance sheet or in chat.
 * @req Q, 7, 10
 */
"use client";
import {
  TRIAL_LIMITS,
  TRIAL_STATUS_LABEL,
  type TrialReviewBlocker,
  type TrialStatusId,
} from "@ttt/domain/leads/client";
import {
  Avatar,
  Badge,
  Button,
  describedBy,
  Field,
  FIELD_CLASS,
  NoticeBox,
  Segmented,
} from "@ttt/ui";
import { ChevronRight, Save, UserCheck, UserX } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { reviewTrialAction, type TrialReviewState } from "@/lib/lead-actions";
import { leadHref, leadWhen, noticeForTrialReview, trialReviewError } from "@/lib/lead-messages";

/** [VI] Một người học thử như GV thấy. / [EN] One trial guest as the teacher sees it. */
export interface TrialGuestItem {
  trialId: string;
  fullName: string;
  status: TrialStatusId;
  comment: string | null;
  reviewedAt: Date | null;
  leadId: string | null;
}

const STATUS_TONE: Record<TrialStatusId, "brand" | "success" | "neutral"> = {
  BOOKED: "brand",
  ATTENDED: "success",
  ABSENT: "neutral",
};

/**
 * [VI] Danh sách người học thử của buổi, mỗi người một form nhận xét.
 * [EN] The session's trial guests, one review form each.
 * @req Q
 */
export function TrialReview({
  guests,
  blocker,
}: {
  guests: TrialGuestItem[];
  blocker: TrialReviewBlocker | null;
}) {
  return (
    <div className="space-y-3">
      {blocker === "not_started" ? (
        <p className="text-sm text-muted">
          Tới giờ vào lớp bạn ghi được có đến hay không và nhận xét.
        </p>
      ) : blocker === "cancelled" ? (
        <p className="text-sm text-muted">Buổi này đã nghỉ nên không ghi nhận xét học thử.</p>
      ) : null}
      <ul className="space-y-3">
        {guests.map((guest) => (
          <li key={guest.trialId} className="rounded-ctl border border-line p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar name={guest.fullName} size="sm" />
              <p className="min-w-0 flex-1 truncate font-semibold">{guest.fullName}</p>
              <Badge tone={STATUS_TONE[guest.status]}>{TRIAL_STATUS_LABEL[guest.status]}</Badge>
            </div>
            {guest.leadId ? (
              <Link
                href={leadHref(guest.leadId)}
                className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand hover:underline"
              >
                Mở hồ sơ tuyển sinh
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            ) : null}
            {blocker ? (
              guest.comment ? (
                <p className="mt-3 text-[15px] whitespace-pre-line">{guest.comment}</p>
              ) : null
            ) : (
              <GuestForm guest={guest} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * [VI] Form nhận xét một người học thử. Lỗi giữ nội dung đã gõ, con trỏ nhảy tới ô lỗi.
 * [EN] One guest's review form. Failures keep what was typed; focus jumps to the bad field.
 * @req Q, 10
 */
function GuestForm({ guest }: { guest: TrialGuestItem }) {
  const [state, action, pending] = useActionState<TrialReviewState, FormData>(reviewTrialAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(action);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [outcome, setOutcome] = useState<"ATTENDED" | "ABSENT">(
    guest.status === "ABSENT" ? "ABSENT" : "ATTENDED",
  );
  const [comment, setComment] = useState(guest.comment ?? "");
  const errors = state.failure === "invalid" ? (state.errors ?? {}) : {};
  const notice = state.failure ? noticeForTrialReview(state.failure) : undefined;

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
      aria-label={`Nhận xét học thử: ${guest.fullName}`}
      className="mt-3 space-y-3"
    >
      <input type="hidden" name="trialId" value={guest.trialId} />
      <input type="hidden" name="outcome" value={outcome} />
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox tone={notice.tone} title={notice.title} live />
        </div>
      ) : null}
      <Segmented
        label={`Người học thử ${guest.fullName} có đến không`}
        value={outcome}
        onChange={setOutcome}
        options={[
          { value: "ATTENDED", label: "Có đến", icon: UserCheck },
          { value: "ABSENT", label: "Không đến", icon: UserX },
        ]}
      />
      <Field
        id={`${id}-comment`}
        label="Nhận xét"
        optional={outcome === "ABSENT"}
        hint="Trình độ, phát âm, mức tập trung, lớp nên học. Giáo vụ đọc để tư vấn tiếp."
        error={errors.comment ? trialReviewError("comment", errors.comment) : undefined}
      >
        <textarea
          id={`${id}-comment`}
          name="comment"
          rows={3}
          maxLength={TRIAL_LIMITS.commentMax}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          aria-invalid={errors.comment ? true : undefined}
          aria-describedby={describedBy(`${id}-comment`, { hint: true, error: errors.comment })}
          className={FIELD_CLASS}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" icon={Save} loading={pending}>
          Lưu nhận xét
        </Button>
        {guest.reviewedAt ? (
          <span className="text-xs text-muted">Đã lưu lúc {leadWhen(guest.reviewedAt)}</span>
        ) : null}
      </div>
    </form>
  );
}
