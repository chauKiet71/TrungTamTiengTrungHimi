/**
 * [VI] Nút "Thao tác" trên mỗi dòng tài khoản (3A, G1-11). Bấm mở hộp thoại (trên điện thoại là tấm trượt từ dưới):
 *      1. chọn việc (chỉ hiện việc người xem được làm), 2. đọc hệ quả và xác nhận (khóa thì ghi lý do nếu muốn),
 *      3. xem kết quả; đặt lại mật khẩu thì hiện mật khẩu tạm đúng một lần với nút chép. Đóng hộp thoại là quên kết quả.
 * [EN] The "Actions" button on each account row (3A, G1-11). It opens a dialog (a bottom sheet on phones):
 *      1. pick an action (only those the viewer may do), 2. read the consequence and confirm (an optional reason when
 *      locking), 3. see the result; a password reset shows the temporary password exactly once with a copy button.
 *      Closing the dialog forgets the result.
 * @req 3A, 7, 10
 */
"use client";
import {
  ChevronRight,
  KeyRound,
  LoaderCircle,
  Lock,
  LockOpen,
  MoreHorizontal,
  ShieldOff,
  TimerReset,
  X,
  type LucideIcon,
} from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { Button, NoticeBox, cx } from "@/components/ui";
import { accountOpAction, type AccountOpState } from "@/lib/account-actions";
import {
  OP_COPY,
  minutesLeft,
  noticeForOpDone,
  noticeForOpFailure,
  type AccountOp,
} from "@/lib/account-messages";

/** [VI] Dữ liệu một dòng cần cho hộp thoại. / [EN] Row data the dialog needs. */
export interface ActionTarget {
  userId: string;
  displayName: string;
  username: string;
  locked: boolean;
  signInLockedSeconds: number | null;
  canManage: boolean;
  canResetTwoFactor: boolean;
}

const OP_ICON: Record<AccountOp, LucideIcon> = {
  lock: Lock,
  unlock: LockOpen,
  "reset-password": KeyRound,
  "clear-sign-in-lock": TimerReset,
  "reset-2fa": ShieldOff,
};

const MAX_REASON = 200;

/**
 * [VI] Việc người xem làm được trên tài khoản này. / [EN] Actions the viewer may take on this account.
 */
function availableOps(target: ActionTarget): AccountOp[] {
  const ops: AccountOp[] = [];
  if (target.canManage) {
    if (target.signInLockedSeconds) ops.push("clear-sign-in-lock");
    ops.push("reset-password");
    ops.push(target.locked ? "unlock" : "lock");
  }
  if (target.canResetTwoFactor) ops.push("reset-2fa");
  return ops;
}

/**
 * [VI] Nút mở hộp thoại; không có việc gì làm được thì không hiện. / [EN] The dialog trigger; hidden when nothing applies.
 * @req 3A, 10
 */
export function AccountActionsMenu({ target }: { target: ActionTarget }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // [VI] Mỗi lần mở là một phiên mới: đổi key để xóa kết quả cũ (mật khẩu tạm không còn nằm lại).
  // [EN] Each opening is fresh: a new key clears the old result (no temporary password lingers).
  const [openCount, setOpenCount] = useState(0);
  const titleId = useId();
  const ops = availableOps(target);
  if (ops.length === 0) return null;

  const close = () => dialogRef.current?.close();

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="px-3 whitespace-nowrap"
        aria-haspopup="dialog"
        aria-label={`Thao tác cho ${target.displayName}`}
        onClick={() => {
          setOpenCount((count) => count + 1);
          dialogRef.current?.showModal();
        }}
      >
        <MoreHorizontal className="size-5" aria-hidden />
        <span className="hidden lg:inline">Thao tác</span>
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClick={(event) => {
          // [VI] Bấm ra ngoài khung (vào nền mờ) thì đóng. / [EN] Clicking the backdrop closes it.
          if (event.target === event.currentTarget) close();
        }}
        className="m-0 mt-auto w-full max-w-none rounded-t-card border border-line bg-surface p-0 text-left font-normal text-ink shadow-card backdrop:bg-ink/40 backdrop:backdrop-blur-[2px] sm:m-auto sm:max-w-md sm:rounded-card"
      >
        {openCount > 0 ? (
          <ActionPanel
            key={openCount}
            target={target}
            ops={ops}
            titleId={titleId}
            onClose={close}
          />
        ) : null}
      </dialog>
    </>
  );
}

/**
 * [VI] Nội dung hộp thoại: chọn việc → xác nhận → kết quả. / [EN] Dialog content: pick → confirm → result.
 */
function ActionPanel({
  target,
  ops,
  titleId,
  onClose,
}: {
  target: ActionTarget;
  ops: AccountOp[];
  titleId: string;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState<AccountOpState, FormData>(accountOpAction, {
    attempt: 0,
  });
  const [chosen, setChosen] = useState<AccountOp | null>(
    ops.length === 1 ? (ops[0] ?? null) : null,
  );
  const [reason, setReason] = useState("");
  const focusRef = useRef<HTMLHeadingElement>(null);
  const finished = state.done && state.op === chosen ? state.done : undefined;
  const failure = state.failure && state.op === chosen ? state.failure : undefined;

  // [VI] Đổi bước thì đưa con trỏ về tiêu đề để trình đọc màn hình đọc bước mới.
  // [EN] On each step change, move focus to the heading so screen readers read the new step.
  useEffect(() => {
    focusRef.current?.focus();
  }, [chosen, finished]);

  const header = (title: string) => (
    <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div className="min-w-0">
        <h2
          id={titleId}
          ref={focusRef}
          tabIndex={-1}
          className="font-heading text-lg leading-snug focus:outline-none"
        >
          {title}
        </h2>
        <p className="mt-0.5 truncate font-mono text-xs text-muted">{target.username}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Đóng"
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-ctl text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
      >
        <X className="size-5" aria-hidden />
      </button>
    </div>
  );

  // [VI] Bước 3: kết quả. / [EN] Step 3: the result.
  if (finished) {
    const notice = noticeForOpDone(finished, target.displayName);
    return (
      <div>
        {header(notice.title)}
        <div className="space-y-4 px-5 py-5">
          {notice.body ? <p className="text-sm text-muted">{notice.body}</p> : null}
          {finished.temporaryPassword ? (
            <div className="rounded-ctl border border-line bg-surface-2 p-4">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">
                Mật khẩu tạm
              </p>
              <p className="mt-1 font-mono text-2xl tracking-wider select-all">
                {finished.temporaryPassword}
              </p>
              <p className="mt-2 text-xs text-muted">Chỉ hiện lần này. Đóng hộp thoại là mất.</p>
              <CopyButton
                text={finished.temporaryPassword}
                label="Chép mật khẩu"
                className="mt-3 w-full"
              />
            </div>
          ) : null}
          <Button type="button" className="w-full" onClick={onClose}>
            Xong
          </Button>
        </div>
      </div>
    );
  }

  // [VI] Bước 2: xác nhận. / [EN] Step 2: confirm.
  if (chosen) {
    const copy = OP_COPY[chosen];
    const failureNotice = failure ? noticeForOpFailure(chosen, failure) : undefined;
    return (
      <form action={formAction}>
        {header(copy.confirmTitle(target.displayName))}
        <div className="space-y-4 px-5 py-5">
          <p className="text-sm leading-relaxed text-muted">{copy.confirmBody}</p>
          {chosen === "clear-sign-in-lock" && target.signInLockedSeconds ? (
            <p className="text-sm">
              Còn khoảng{" "}
              <span className="font-semibold">{minutesLeft(target.signInLockedSeconds)}</span> nữa
              mới tự mở.
            </p>
          ) : null}
          {chosen === "lock" ? (
            <div className="space-y-1.5">
              <label htmlFor={`${titleId}-reason`} className="block text-sm font-semibold">
                Lý do <span className="font-normal text-muted">(không bắt buộc)</span>
              </label>
              <textarea
                id={`${titleId}-reason`}
                name="reason"
                rows={2}
                maxLength={MAX_REASON}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                }}
                placeholder="Ví dụ: nghỉ việc, nghi lộ mật khẩu"
                className="block w-full rounded-ctl border border-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted/70 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"
              />
              <p className="text-right text-xs text-muted tabular-nums">
                {reason.length}/{MAX_REASON}
              </p>
            </div>
          ) : null}
          {failureNotice ? (
            <NoticeBox tone={failureNotice.tone} title={failureNotice.title} live>
              {failureNotice.body}
            </NoticeBox>
          ) : null}
          <input type="hidden" name="op" value={chosen} />
          <input type="hidden" name="userId" value={target.userId} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (ops.length > 1) setChosen(null);
                else onClose();
              }}
            >
              {ops.length > 1 ? "Quay lại" : "Hủy"}
            </Button>
            <Button
              type="submit"
              disabled={pending}
              aria-busy={pending}
              variant={copy.danger ? "danger" : "primary"}
            >
              {pending ? (
                <LoaderCircle
                  className="size-5 animate-spin motion-reduce:animate-none"
                  aria-hidden
                />
              ) : null}
              {copy.confirmLabel}
            </Button>
          </div>
        </div>
      </form>
    );
  }

  // [VI] Bước 1: chọn việc. / [EN] Step 1: pick an action.
  return (
    <div>
      {header(target.displayName)}
      <ul className="space-y-1 p-2">
        {ops.map((op) => {
          const Icon = OP_ICON[op];
          const copy = OP_COPY[op];
          return (
            <li key={op}>
              <button
                type="button"
                onClick={() => {
                  setChosen(op);
                }}
                className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-ctl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-surface-2"
              >
                <span
                  className={cx(
                    "grid size-9 shrink-0 place-items-center rounded-full",
                    copy.danger ? "bg-danger-soft text-danger" : "bg-surface-2 text-ink",
                  )}
                >
                  <Icon className="size-[18px]" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 font-semibold">{copy.label}</span>
                {op === "clear-sign-in-lock" && target.signInLockedSeconds ? (
                  <span className="text-xs whitespace-nowrap text-warning">
                    còn {minutesLeft(target.signInLockedSeconds)}
                  </span>
                ) : null}
                <ChevronRight className="size-4 text-muted" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
