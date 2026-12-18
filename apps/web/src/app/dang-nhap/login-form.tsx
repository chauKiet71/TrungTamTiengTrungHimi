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
import { LoaderCircle, LogIn } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { PasswordField } from "@/components/password-field";
import { Button, FIELD_CLASS, NoticeBox } from "@/components/ui";
import { signInAction, type SignInState } from "@/lib/auth-actions";
import { noticeForFailure, type Notice } from "@/lib/auth-messages";

const INITIAL: SignInState = { username: "" };

/**
 * [VI] Form đăng nhập; `notice` là lời nhắn khi bị đưa về đây (hết phiên, đã đăng xuất...).
 * [EN] The sign-in form; `notice` explains why the user landed here (idle timeout, signed out...).
 * @req 3A, 10
 */
export function LoginForm({ notice, next }: { notice?: Notice; next: string }) {
  const [state, formAction, pending] = useActionState(signInAction, INITIAL);
  const [username, setUsername] = useState(state.username);
  const passwordRef = useRef<HTMLInputElement>(null);
  const ids = { user: useId(), error: useId() };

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
          className={FIELD_CLASS}
        />
      </div>

      <PasswordField
        name="password"
        label="Mật khẩu"
        autoComplete="current-password"
        inputRef={passwordRef}
        invalid={credentialError}
        describedBy={failure ? ids.error : undefined}
      />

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
