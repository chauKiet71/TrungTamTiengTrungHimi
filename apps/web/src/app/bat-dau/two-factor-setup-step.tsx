/**
 * [VI] Bước bật xác thực hai lớp cho Chủ TT và Giáo vụ (3A, G1-09). Ba việc nhỏ có đánh số: cài ứng dụng, quét QR
 *      (không quét được thì gõ khóa, chia nhóm 4 ký tự, có nút sao chép), nhập mã 6 số. Bật xong hiện 10 mã dự phòng
 *      đúng một lần: sao chép, tải về, phải đánh dấu "đã lưu" mới vào được app.
 * [EN] The 2FA setup step for owner and staff (3A, G1-09). Three small numbered tasks: install an app, scan the QR code
 *      (or type the key, split in groups of 4, with a copy button), enter the 6-digit code. Afterwards the 10 recovery
 *      codes show exactly once: copy, download, and tick "saved" before entering the app.
 * @req 3A, 10
 */
"use client";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { APP_CODE_DIGITS, CodeField } from "@/components/code-field";
import { CopyButton } from "@/components/copy-button";
import { RecoveryCodes } from "@/components/recovery-codes";
import { Button, NoticeBox } from "@/components/ui";
import { confirmTwoFactorAction, type TwoFactorSetupState } from "@/lib/onboarding-actions";
import { groupSecret, noticeForTwoFactorFailure } from "@/lib/onboarding-messages";

const INITIAL: TwoFactorSetupState = { attempt: 0 };

/** [VI] Một việc có số thứ tự. / [EN] One numbered task. */
function Task({ index, title, children }: { index: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-bold">
        {index}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <p className="pt-0.5 font-semibold">{title}</p>
        {children}
      </div>
    </li>
  );
}

/**
 * [VI] Form bật 2FA, rồi màn hình mã dự phòng. / [EN] The 2FA setup form, then the recovery-code screen.
 * @req 3A, 10
 */
export function TwoFactorSetupStep({
  qrSvg,
  secret,
  account,
  next,
}: {
  qrSvg: string;
  secret: string;
  account: string;
  next: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(confirmTwoFactorAction, INITIAL);
  const [code, setCode] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const notice = state.failure ? noticeForTwoFactorFailure(state.failure) : undefined;

  const [seenAttempt, setSeenAttempt] = useState(state.attempt);
  if (seenAttempt !== state.attempt) {
    setSeenAttempt(state.attempt);
    if (state.failure) setCode("");
  }

  useEffect(() => {
    if (state.failure) inputRef.current?.focus();
  }, [state.attempt, state.failure]);

  useEffect(() => {
    if (!pending && !state.recoveryCodes && code.length === APP_CODE_DIGITS) {
      formRef.current?.requestSubmit();
    }
  }, [code, pending, state.recoveryCodes]);

  if (state.recoveryCodes) {
    return (
      <RecoveryCodes
        codes={state.recoveryCodes}
        account={account}
        notice={
          <NoticeBox tone="info" title="Đã bật xác thực hai lớp.">
            Từ lần đăng nhập sau, sau mật khẩu bạn sẽ nhập thêm mã 6 số trong ứng dụng.
          </NoticeBox>
        }
        doneLabel="Vào ứng dụng"
        onDone={() => {
          router.replace(next);
        }}
      />
    );
  }

  return (
    <form ref={formRef} action={formAction} className="space-y-6">
      <input type="hidden" name="tiep" value={next} />
      <ol className="space-y-6">
        <Task index={1} title="Cài ứng dụng xác thực trên điện thoại">
          <p className="text-sm text-muted">
            Google Authenticator hoặc Microsoft Authenticator, miễn phí trên App Store và Google
            Play. Đã có thì bỏ qua bước này.
          </p>
        </Task>
        <Task index={2} title="Thêm tài khoản bằng mã QR">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div
              role="img"
              aria-label={`Mã QR thêm tài khoản ${account} vào ứng dụng xác thực`}
              className="size-44 shrink-0 rounded-ctl border border-line bg-white p-2.5 [&_svg]:size-full"
              // [VI] SVG do máy chủ vẽ từ đường dẫn otpauth của chính hệ thống, không có dữ liệu người dùng nhập.
              // [EN] SVG drawn on the server from the system's own otpauth URI; no user-entered data in it.
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <details className="group min-w-0 text-sm">
              <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-brand underline-offset-4 hover:underline">
                Không quét được? Nhập khóa bằng tay
              </summary>
              <div className="space-y-3 pt-1">
                <p className="text-muted">
                  Trong ứng dụng chọn “Nhập khóa thiết lập”, đặt tên “Trung tâm tiếng Trung”, chọn
                  loại “Theo thời gian”, rồi gõ khóa:
                </p>
                <p className="rounded-ctl bg-surface-2 px-3 py-2.5 font-mono text-base break-all tracking-wider">
                  {groupSecret(secret)}
                </p>
                <CopyButton text={secret} label="Chép khóa" />
              </div>
            </details>
          </div>
        </Task>
        <Task index={3} title="Nhập mã 6 số ứng dụng đang hiện">
          {notice ? (
            <NoticeBox tone={notice.tone} title={notice.title} live id={errorId}>
              {notice.body}
            </NoticeBox>
          ) : null}
          <CodeField
            kind="app"
            label="Mã 6 số"
            value={code}
            onValueChange={setCode}
            inputRef={inputRef}
            invalid={Boolean(state.failure)}
            describedBy={state.failure ? errorId : undefined}
          />
        </Task>
      </ol>

      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            Đang bật…
          </>
        ) : (
          <>
            <ShieldCheck className="size-5" aria-hidden />
            Bật xác thực hai lớp
          </>
        )}
      </Button>
    </form>
  );
}
