/**
 * [VI] Nút "Chốt lương" và "Mở lại" của trang bảng lương (3J, G6-02), chỉ Chủ TT thấy. Cả hai hỏi lại và nói rõ hậu
 *      quả: chốt thì số liệu được giữ nguyên, mở lại thì lương được tính lại từ các buổi đã xác nhận. Máy chủ kiểm lại.
 * [EN] The "Close payroll" and "Reopen" buttons of the payroll page (3J, G6-02), owners only. Both ask again and state
 *      the effect: closing freezes the numbers, reopening recomputes from confirmed sessions. The server re-checks.
 * @req 3J, 10
 */
"use client";
import { Button, ConfirmDialog, NoticeBox } from "@ttt/ui";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import {
  closePayrollAction,
  reopenPayrollAction,
  type PayrollFormState,
} from "@/lib/payroll-actions";
import { noticeForPayrollFailure } from "@/lib/payroll-messages";

/**
 * [VI] Nút chốt hoặc mở lại kèm hộp hỏi lại. / [EN] A close or reopen button with its confirmation dialog.
 * @req 3J
 */
export function PayrollLockButton({
  mode,
  month,
  label,
  consequence,
}: {
  mode: "close" | "reopen";
  /** [VI] Tháng "YYYY-MM". / [EN] The month as "YYYY-MM". */
  month: string;
  /** [VI] Tên tháng, ví dụ "Tháng 12/2026". / [EN] The month name. */
  label: string;
  consequence: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<PayrollFormState, FormData>(
    mode === "close" ? closePayrollAction : reopenPayrollAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  const notice = state.failure ? noticeForPayrollFailure(state.failure) : null;
  const action = mode === "close" ? "Chốt lương" : "Mở lại";
  return (
    <div className="space-y-2">
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <Button
        type="button"
        variant={mode === "close" ? "primary" : "secondary"}
        icon={mode === "close" ? LockKeyhole : LockKeyholeOpen}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        {action} {label.toLowerCase()}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`${action} ${label.toLowerCase()}?`}
        consequence={consequence}
        confirmLabel={action}
        danger={mode === "reopen"}
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("month", month);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}
