/**
 * [VI] Form đăng nhập: tên đăng nhập, mật khẩu (có nút hiện/ẩn và cảnh báo Caps Lock), nút gửi có trạng thái bận.
 *      Lỗi hiện ngay trên form và được trình đọc màn hình đọc. Sai mật khẩu thì giữ tên, xóa mật khẩu, đưa con trỏ
 *      về ô mật khẩu để gõ lại nhanh. Không có link đăng ký (3A: admin tạo tài khoản).
 * [EN] Sign-in form: username, password (show/hide toggle and Caps Lock warning), submit button with a busy state.
 *      Errors show on the form and are announced to screen readers. A wrong password keeps the username, clears the
 *      password and puts the cursor back in it for a quick retry. No sign-up link (3A: admins create accounts).
 * @req 3A, 10
 */
"use client";
import { Eye, EyeOff, LoaderCircle, LogIn } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Button, NoticeBox } from "@/components/ui";
import { signInAction, type SignInState } from "@/lib/auth-actions";
import { noticeForFailure, type Notice } from "@/lib/auth-messages";

const INITIAL: SignInState = { username: "" };

const FIELD =
  "block w-full min-h-12 rounded-ctl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand aria-invalid:border-danger";

/**
 * [VI] Form đăng nhập; `notice` là lời nhắn khi bị đưa về đây (hết phiên, đã đăng xuất...).
 * [EN] The sign-in form; `notice` explains why the user landed here (idle timeout, signed out...).
 * @req 3A, 10
 */
export function LoginForm({ notice, next }: { notice?: Notice; next: string }) {
  const [state, formAction, pending] = useActionState(signInAction, INITIAL);
  const [username, setUsername] = useState(state.username);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const ids = { user: useId(), pass: useId(), caps: useId(), error: useId() };

  const failure = state.failure;
  const shown = failure ? noticeForFailure(failure) : notice;
  const credentialError = failure?.reason === "invalid_credentials";

  // [VI] Sau mỗi lần sai, đưa con trỏ về ô mật khẩu. / [EN] After each failure, return focus to the password field.
  useEffect(() => {
    if (failure) passwordRef.current?.focus();
  }, [failure]);

  return (
    <form action={formAction} className="mt-8 space-y-5">
      <input type="hidden" name="tiep" value={next} />

      {shown ? (
        <NoticeBox tone={shown.tone} title={shown.title} live={Boolean(failure)} id={ids.error}>
          {shown.body}
        </NoticeBox>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor={ids.user} className="block text-sm font-semibold">
          Tên đăng nhập
        </label>
        <input
          id={ids.user}
          name="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={!state.username}
          required
          maxLength={64}
          placeholder="ví dụ: gv.lan"
          aria-invalid={credentialError || undefined}
          aria-describedby={failure ? ids.error : undefined}
          className={FIELD}
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor={ids.pass} className="block text-sm font-semibold">
          Mật khẩu
        </label>
        <div className="relative">
          <input
            ref={passwordRef}
            id={ids.pass}
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            maxLength={256}
            aria-invalid={credentialError || undefined}
            aria-describedby={
              [capsLock ? ids.caps : "", failure ? ids.error : ""].join(" ").trim() || undefined
            }
            onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
            onBlur={() => setCapsLock(false)}
            className={`${FIELD} pr-12`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-pressed={showPassword}
            aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-r-ctl text-muted transition-colors duration-150 hover:text-ink"
          >
            {showPassword ? (
              <EyeOff className="size-5" aria-hidden />
            ) : (
              <Eye className="size-5" aria-hidden />
            )}
          </button>
        </div>
        {capsLock ? (
          <p id={ids.caps} className="text-sm font-medium text-warning">
            Caps Lock đang bật.
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            Đang đăng nhập…
          </>
        ) : (
          <>
            <LogIn className="size-5" aria-hidden />
            Đăng nhập
          </>
        )}
      </Button>
    </form>
  );
}
