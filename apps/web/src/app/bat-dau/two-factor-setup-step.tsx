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
import { Check, Copy, Download, LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { APP_CODE_DIGITS, CodeField } from "@/components/code-field";
import { Button, NoticeBox } from "@/components/ui";
import { confirmTwoFactorAction, type TwoFactorSetupState } from "@/lib/onboarding-actions";
import { groupSecret, noticeForTwoFactorFailure } from "@/lib/onboarding-messages";

const INITIAL: TwoFactorSetupState = { attempt: 0 };

/**
 * [VI] Nút sao chép, đổi thành "Đã chép" 2 giây. / [EN] Copy button that reads "Copied" for 2 seconds.
 */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
        });
      }}
    >
      {copied ? (
        <Check className="size-4 text-success" aria-hidden />
      ) : (
        <Copy className="size-4" aria-hidden />
      )}
      <span aria-live="polite">{copied ? "Đã chép" : label}</span>
    </Button>
  );
}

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
    return <RecoveryCodes codes={state.recoveryCodes} account={account} next={next} />;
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

/**
 * [VI] Màn hình mã dự phòng: hiện một lần, phải xác nhận đã lưu. / [EN] Recovery codes: shown once, must confirm saved.
 */
function RecoveryCodes({
  codes,
  account,
  next,
}: {
  codes: string[];
  account: string;
  next: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const text = codes.join("\n");

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const download = () => {
    const body = [
      "Mã dự phòng xác thực hai lớp - Trung tâm tiếng Trung",
      `Tài khoản: ${account}`,
      `Tạo lúc: ${new Date().toLocaleString("vi-VN")}`,
      "Mỗi mã dùng được một lần. Cất ở nơi an toàn, không gửi cho ai.",
      "",
      text,
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ma-du-phong-${account}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <NoticeBox tone="info" title="Đã bật xác thực hai lớp.">
        Từ lần đăng nhập sau, sau mật khẩu bạn sẽ nhập thêm mã 6 số trong ứng dụng.
      </NoticeBox>
      <div>
        <h3 ref={headingRef} tabIndex={-1} className="font-heading text-lg focus:outline-none">
          Lưu 10 mã dự phòng
        </h3>
        <p className="mt-1 text-sm text-muted">
          Mất hoặc đổi điện thoại thì dùng một mã ở đây thay cho mã 6 số. Mỗi mã dùng một lần.{" "}
          <span className="font-semibold text-ink">Mã chỉ hiện lần này.</span>
        </p>
      </div>
      <ul
        aria-label="Mã dự phòng"
        className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-ctl border border-line bg-surface-2 p-4 font-mono text-base tracking-wider"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <CopyButton text={text} label="Chép tất cả" />
        <Button type="button" variant="secondary" onClick={download}>
          <Download className="size-4" aria-hidden />
          Tải về (.txt)
        </Button>
      </div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-ctl border border-line p-3">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => {
            setSaved(event.target.checked);
          }}
          className="mt-0.5 size-5 shrink-0 accent-brand"
        />
        <span className="text-sm">
          Tôi đã lưu các mã này ở nơi an toàn (sổ tay, trình quản lý mật khẩu), không chụp gửi cho
          ai.
        </span>
      </label>
      <Button
        type="button"
        disabled={!saved || leaving}
        aria-busy={leaving}
        className="w-full"
        onClick={() => {
          setLeaving(true);
          router.replace(next);
        }}
      >
        {leaving ? (
          <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <Check className="size-5" aria-hidden />
        )}
        Vào ứng dụng
      </Button>
    </div>
  );
}
