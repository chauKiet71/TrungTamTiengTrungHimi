/**
 * [VI] Nút và hộp "Đổi trạng thái" trên hồ sơ HV (3B, 5, G2-01). Chỉ hiện các trạng thái chuyển được từ trạng thái hiện
 *      tại, mỗi lựa chọn nói rõ hệ quả (nghỉ/hoàn thành thì tài khoản bị vô hiệu và HV bị đăng xuất). Bảo lưu và nghỉ học
 *      bắt buộc ghi lý do. Lỗi hiện ngay trong hộp, dữ liệu đã chọn vẫn giữ.
 * [EN] The "Change status" button and dialog on the student profile (3B, 5, G2-01). Only moves allowed from the current
 *      status are offered, each stating its consequence (dropped/completed deactivates the account and signs the
 *      student out). Reserving and dropping need a reason. Errors show inside the dialog and the choices are kept.
 * @req 3B, 5, 10
 */
"use client";
import { MAX_STATUS_REASON, statusNeedsReason } from "@ttt/domain/students/client";
import { Button, cx, Dialog, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { ArrowRightLeft, TriangleAlert } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { changeStatusAction, type StatusState } from "@/lib/student-actions";
import {
  noticeForStatusFailure,
  STUDENT_STATUS,
  type StudentStatusKey,
} from "@/lib/student-messages";

/**
 * [VI] Nút đổi trạng thái. Không còn trạng thái nào để chuyển thì không hiện. / [EN] The change-status button; hidden
 *      when no move is possible.
 * @req 3B, 5
 */
export function StatusChange({
  studentId,
  studentName,
  current,
  next,
  hasAccount,
}: {
  studentId: string;
  studentName: string;
  current: StudentStatusKey;
  next: StudentStatusKey[];
  hasAccount: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (next.length === 0) return null;
  return (
    <>
      <Button variant="secondary" icon={ArrowRightLeft} onClick={() => setOpen(true)}>
        Đổi trạng thái
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Đổi trạng thái học"
        description={`${studentName} đang ở trạng thái “${STUDENT_STATUS[current].label}”.`}
      >
        <StatusForm
          studentId={studentId}
          next={next}
          hasAccount={hasAccount}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

/**
 * [VI] Form trong hộp: chọn trạng thái mới, lý do, xác nhận. / [EN] The dialog form: new status, reason, confirm.
 */
function StatusForm({
  studentId,
  next,
  hasAccount,
  onCancel,
}: {
  studentId: string;
  next: StudentStatusKey[];
  hasAccount: boolean;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<StatusState, FormData>(changeStatusAction, {
    attempt: 0,
  });
  const [to, setTo] = useState<StudentStatusKey>(next[0] ?? "STUDYING");
  const [reason, setReason] = useState("");
  const id = useId();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const needsReason = statusNeedsReason(to);
  const ends = to === "DROPPED" || to === "COMPLETED";
  const notice = state.failure ? noticeForStatusFailure(state.failure) : undefined;

  useEffect(() => {
    if (
      state.failure?.reason === "reason_required" ||
      state.failure?.reason === "reason_too_long"
    ) {
      reasonRef.current?.focus();
    }
  }, [state.attempt, state.failure]);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="studentId" value={studentId} />
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <fieldset>
        <legend className="text-[15px] font-semibold">Chuyển sang</legend>
        <div className="mt-2 space-y-2">
          {next.map((status) => (
            <label
              key={status}
              className={cx(
                "flex cursor-pointer items-start gap-3 rounded-ctl border px-3.5 py-3 transition-colors duration-150",
                to === status ? "border-primary bg-surface-2" : "border-line hover:bg-surface-2",
              )}
            >
              <input
                type="radio"
                name="to"
                value={status}
                checked={to === status}
                onChange={() => setTo(status)}
                className="mt-1 size-4 accent-[var(--primary)]"
              />
              <span>
                <span className="block font-semibold">{STUDENT_STATUS[status].label}</span>
                <span className="block text-sm text-muted">{STUDENT_STATUS[status].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-reason`} className="block text-[15px] font-semibold">
          Lý do
          {needsReason ? null : (
            <span className="ml-1.5 font-normal text-muted">(không bắt buộc)</span>
          )}
        </label>
        <textarea
          ref={reasonRef}
          id={`${id}-reason`}
          name="reason"
          rows={3}
          maxLength={MAX_STATUS_REASON}
          required={needsReason}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={needsReason ? "Ví dụ: chuyển nhà, ôn thi đại học…" : ""}
          aria-invalid={
            state.failure?.reason === "reason_required" ||
            state.failure?.reason === "reason_too_long"
              ? true
              : undefined
          }
          className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
        />
        <p className="text-right text-xs text-muted tabular-nums">
          {reason.length}/{MAX_STATUS_REASON}
        </p>
      </div>
      {ends && hasAccount ? (
        <p className="flex items-start gap-2 rounded-ctl bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Tài khoản của HV sẽ bị vô hiệu và đăng xuất ngay. Học lại thì chuyển về “Đang học” để mở
          lại.
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" variant={ends ? "danger" : "primary"} loading={pending}>
          Chuyển sang “{STUDENT_STATUS[to].label}”
        </Button>
      </div>
    </form>
  );
}
