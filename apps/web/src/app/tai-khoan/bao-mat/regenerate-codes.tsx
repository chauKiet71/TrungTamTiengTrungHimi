/**
 * [VI] Tạo bộ mã dự phòng mới (3A, G1-11). Bấm "Tạo bộ mã mới" mới mở ô nhập mã 6 số (tránh bấm nhầm làm mất mã cũ);
 *      đủ 6 số là tự gửi. Thành công thì hiện 10 mã mới đúng một lần (số mã trên trang cập nhật ngay), "Xong" là đóng.
 * [EN] Generate a new set of recovery codes (3A, G1-11). The 6-digit field only opens after "Create new codes" (so a
 *      stray click never voids the old codes); six digits submit on their own. On success the 10 new codes show exactly
 *      once (the page's count updates at once), and "Done" closes them.
 * @req 3A, 10
 */
"use client";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { APP_CODE_DIGITS, CodeField } from "@/components/code-field";
import { RecoveryCodes } from "@/components/recovery-codes";
import { Button, NoticeBox } from "@/components/ui";
import { regenerateRecoveryCodesAction, type RegenerateState } from "@/lib/account-actions";
import { noticeForRegenerateFailure } from "@/lib/account-messages";

/**
 * [VI] Khối tạo mã; mỗi lần xong thì dựng lại từ đầu. / [EN] The regeneration block; rebuilt after each round.
 * @req 3A, 10
 */
export function RegenerateCodes({ account }: { account: string }) {
  const [round, setRound] = useState(0);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        <RefreshCw className="size-4" aria-hidden />
        Tạo bộ mã mới
      </Button>
    );
  }
  return (
    <RegenerateRound
      key={round}
      account={account}
      onCancel={() => {
        setOpen(false);
      }}
      onDone={() => {
        setOpen(false);
        setRound((value) => value + 1);
      }}
    />
  );
}

/**
 * [VI] Một lượt: nhập mã → xem mã mới. / [EN] One round: enter the code → see the new codes.
 */
function RegenerateRound({
  account,
  onCancel,
  onDone,
}: {
  account: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState<RegenerateState, FormData>(
    regenerateRecoveryCodesAction,
    { attempt: 0 },
  );
  const [code, setCode] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const notice = state.failure ? noticeForRegenerateFailure(state.failure) : undefined;

  // [VI] Sai mã thì xóa ô để gõ lại (chỉnh state ngay khi render). / [EN] Clear the field after a wrong code.
  const [seenAttempt, setSeenAttempt] = useState(state.attempt);
  if (seenAttempt !== state.attempt) {
    setSeenAttempt(state.attempt);
    if (state.failure) setCode("");
  }

  useEffect(() => {
    inputRef.current?.focus();
  }, [state.attempt]);

  useEffect(() => {
    if (!pending && !state.codes && code.length === APP_CODE_DIGITS) {
      formRef.current?.requestSubmit();
    }
  }, [code, pending, state.codes]);

  if (state.codes) {
    return (
      <div className="rounded-ctl border border-line p-4 sm:p-5">
        <RecoveryCodes
          codes={state.codes}
          account={account}
          notice={
            <NoticeBox tone="info" title="Đã tạo bộ mã mới.">
              Các mã dự phòng cũ không dùng được nữa.
            </NoticeBox>
          }
          doneLabel="Xong"
          onDone={onDone}
        />
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      className="space-y-4 rounded-ctl border border-line p-4 sm:p-5"
    >
      <CodeField
        kind="app"
        label="Mã 6 số trong ứng dụng xác thực"
        hint="Để chắc chắn đúng là bạn đang tạo mã."
        value={code}
        onValueChange={setCode}
        inputRef={inputRef}
        invalid={Boolean(notice)}
        describedBy={notice ? errorId : undefined}
      />
      {notice ? (
        <NoticeBox id={errorId} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Hủy
        </Button>
        <Button
          type="submit"
          disabled={pending || code.length !== APP_CODE_DIGITS}
          aria-busy={pending}
        >
          {pending ? (
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <RefreshCw className="size-4" aria-hidden />
          )}
          Tạo mã mới
        </Button>
      </div>
    </form>
  );
}
