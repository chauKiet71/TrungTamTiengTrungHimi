/**
 * [VI] Nhập mã 2FA sau khi đăng nhập (3A, G1-09). Gõ đủ 6 số là tự gửi, không cần bấm nút. Không có điện thoại thì
 *      chuyển sang ô mã dự phòng. Sai thì xóa ô và đưa con trỏ về để gõ lại ngay.
 * [EN] Enters the 2FA code after sign-in (3A, G1-09). Six digits submit on their own, no button press needed. Without the
 *      phone, switch to the recovery-code field. A wrong code clears the field and refocuses it for an instant retry.
 * @req 3A, 10
 */
"use client";
import { KeyRound, LoaderCircle, ShieldCheck, Smartphone } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { APP_CODE_DIGITS, CodeField } from "@/components/code-field";
import { Button, NoticeBox } from "@/components/ui";
import { verifyTwoFactorAction, type TwoFactorVerifyState } from "@/lib/onboarding-actions";
import { noticeForTwoFactorFailure } from "@/lib/onboarding-messages";

const INITIAL: TwoFactorVerifyState = { attempt: 0 };

/**
 * [VI] Form nhập mã 2FA. Chủ TT mất hết thì người quản trị kỹ thuật đặt lại trên máy chủ (không ai trên web làm được).
 * [EN] The 2FA code form. An owner who lost everything is reset on the server by the technical admin (nobody on the web
 *      can do it).
 * @req 3A, 10
 */
export function TwoFactorVerifyStep({ next, isOwner }: { next: string; isOwner: boolean }) {
  const [state, formAction, pending] = useActionState(verifyTwoFactorAction, INITIAL);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const notice = state.failure ? noticeForTwoFactorFailure(state.failure, recovery) : undefined;

  // [VI] Sai mã thì xóa ô (chỉnh state khi render theo số lần gửi). / [EN] Clear the field after a failed submit.
  const [seenAttempt, setSeenAttempt] = useState(state.attempt);
  if (seenAttempt !== state.attempt) {
    setSeenAttempt(state.attempt);
    if (state.failure) setCode("");
  }

  useEffect(() => {
    if (state.failure) inputRef.current?.focus();
  }, [state.attempt, state.failure]);

  // [VI] Đủ 6 số thì gửi luôn. / [EN] Six digits submit right away.
  useEffect(() => {
    if (!recovery && !pending && code.length === APP_CODE_DIGITS) formRef.current?.requestSubmit();
  }, [code, recovery, pending]);

  const switchMode = () => {
    setRecovery((current) => !current);
    setCode("");
    inputRef.current?.focus();
  };

  return (
    <form ref={formRef} action={formAction} className="space-y-5">
      <input type="hidden" name="tiep" value={next} />

      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live id={errorId}>
          {notice.body}
        </NoticeBox>
      ) : null}

      <CodeField
        key={recovery ? "recovery" : "app"}
        kind={recovery ? "recovery" : "app"}
        label={recovery ? "Mã dự phòng" : "Mã 6 số"}
        hint={
          recovery
            ? "Một trong 10 mã bạn đã lưu khi bật xác thực hai lớp. Mỗi mã dùng được một lần."
            : "Mở ứng dụng xác thực trên điện thoại, tìm “Trung tâm tiếng Trung” và nhập mã đang hiện."
        }
        value={code}
        onValueChange={setCode}
        inputRef={inputRef}
        invalid={Boolean(state.failure)}
        describedBy={state.failure ? errorId : undefined}
        autoFocus
      />

      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            Đang kiểm tra…
          </>
        ) : (
          <>
            <ShieldCheck className="size-5" aria-hidden />
            Xác nhận
          </>
        )}
      </Button>

      <div className="border-t border-line pt-4 text-sm">
        <button
          type="button"
          onClick={switchMode}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-ctl font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {recovery ? (
            <Smartphone className="size-4" aria-hidden />
          ) : (
            <KeyRound className="size-4" aria-hidden />
          )}
          {recovery ? "Dùng mã từ ứng dụng" : "Không có điện thoại? Dùng mã dự phòng"}
        </button>
        <p className="mt-1 text-muted">
          {isOwner
            ? "Mất cả điện thoại lẫn mã dự phòng? Liên hệ người quản trị kỹ thuật để đặt lại xác thực hai lớp trên máy chủ."
            : "Mất cả điện thoại lẫn mã dự phòng? Liên hệ Chủ trung tâm để được đặt lại xác thực hai lớp."}
        </p>
      </div>
    </form>
  );
}
