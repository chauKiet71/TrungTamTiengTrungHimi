/**
 * [VI] Bước 1 của lần đăng nhập đầu: đặt mật khẩu mới thay mật khẩu tạm (3A). Danh sách kiểm tra dưới ô mật khẩu mới
 *      cập nhật khi gõ, dùng đúng luật của máy chủ, nên người dùng biết trước mật khẩu có đạt không. Gợi ý dùng cụm từ
 *      dễ nhớ thay vì ép trộn ký hiệu.
 * [EN] First sign-in step 1: replace the temporary password with a new one (3A). The checklist under the new-password
 *      field updates while typing with the server's own rules, so users know in advance whether it will pass. It
 *      suggests a memorable phrase rather than forcing symbols.
 * @req 3A, 10
 */
"use client";
import { checkNewPassword, passwordLength } from "@ttt/domain/accounts/client";
import { Check, Circle, KeyRound, LoaderCircle, Lightbulb, X } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { PasswordField } from "@/components/password-field";
import { Button, NoticeBox, cx } from "@/components/ui";
import { changePasswordAction, type PasswordStepState } from "@/lib/onboarding-actions";
import { PASSWORD_RULE_LABEL, noticeForPasswordFailure } from "@/lib/onboarding-messages";

const INITIAL: PasswordStepState = { attempt: 0 };
const SHOWN_RULES = ["too_short", "contains_username", "too_common"] as const;

/**
 * [VI] Một dòng trong danh sách kiểm tra: chưa gõ thì trung tính, gõ rồi thì đạt hoặc chưa đạt (có chữ, không chỉ màu).
 * [EN] One checklist line: neutral before typing, then met or not met (with words, never colour alone).
 */
function RuleLine({ label, state }: { label: string; state: "idle" | "met" | "unmet" }) {
  const Icon = state === "met" ? Check : state === "unmet" ? X : Circle;
  return (
    <li
      className={cx(
        "flex items-center gap-2 text-sm",
        state === "met" ? "text-success" : state === "unmet" ? "text-danger" : "text-muted",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span>{label}</span>
      {state === "idle" ? null : (
        <span className="sr-only">{state === "met" ? ": đạt" : ": chưa đạt"}</span>
      )}
    </li>
  );
}

/**
 * [VI] Form đặt mật khẩu mới. / [EN] The new-password form.
 * @req 3A, 10
 */
export function PasswordStep({ username, next }: { username: string; next: string }) {
  const [state, formAction, pending] = useActionState(changePasswordAction, INITIAL);
  // [VI] Giữ giá trị các ô qua mỗi lần gửi lỗi, để không phải gõ lại. / [EN] Keep values across failed submits.
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const currentRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const errorId = useId();

  const failure = state.failure;
  const notice = failure ? noticeForPasswordFailure(failure) : undefined;
  const currentWrong = failure?.reason === "wrong_current_password";
  const issues = newPassword ? checkNewPassword(newPassword, username) : [];
  const typed = newPassword.length > 0;

  // [VI] Sai mật khẩu tạm thì xóa ô đó để gõ lại. Chỉnh state ngay khi render theo số lần gửi (cách React khuyên dùng,
  //      không đặt state trong effect). / [EN] A wrong temporary password clears that field for a retype. State is
  //      adjusted during render, keyed on the submit count (React's recommended way, no setState in an effect).
  const [seenAttempt, setSeenAttempt] = useState(state.attempt);
  if (seenAttempt !== state.attempt) {
    setSeenAttempt(state.attempt);
    if (currentWrong) setCurrentPassword("");
  }

  // [VI] Sau mỗi lần gửi lỗi, đưa con trỏ tới ô cần sửa. / [EN] After a failed submit, focus the field to fix.
  useEffect(() => {
    if (!failure) return;
    (currentWrong ? currentRef : newRef).current?.focus();
  }, [state.attempt, failure, currentWrong]);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="tiep" value={next} />

      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live id={errorId}>
          {notice.body}
        </NoticeBox>
      ) : null}

      <PasswordField
        name="currentPassword"
        label="Mật khẩu tạm"
        hint="Mật khẩu Giáo vụ đưa cho bạn, cũng là mật khẩu vừa dùng để đăng nhập."
        autoComplete="current-password"
        inputRef={currentRef}
        value={currentPassword}
        onValueChange={setCurrentPassword}
        invalid={currentWrong}
        describedBy={currentWrong ? errorId : undefined}
        autoFocus
      />

      <PasswordField
        name="newPassword"
        label="Mật khẩu mới"
        autoComplete="new-password"
        inputRef={newRef}
        value={newPassword}
        onValueChange={setNewPassword}
        invalid={failure?.reason === "weak_password" || failure?.reason === "same_as_current"}
      >
        <ul className="space-y-1 pt-1" aria-label="Yêu cầu cho mật khẩu mới">
          {SHOWN_RULES.map((rule) => (
            <RuleLine
              key={rule}
              label={
                rule === "too_short" && typed
                  ? `${PASSWORD_RULE_LABEL[rule]} (đang có ${String(passwordLength(newPassword))})`
                  : PASSWORD_RULE_LABEL[rule]
              }
              state={!typed ? "idle" : issues.includes(rule) ? "unmet" : "met"}
            />
          ))}
          {issues.includes("too_long") ? (
            <RuleLine label={PASSWORD_RULE_LABEL.too_long} state="unmet" />
          ) : null}
        </ul>
      </PasswordField>

      <PasswordField
        name="confirmPassword"
        label="Nhập lại mật khẩu mới"
        autoComplete="new-password"
        value={confirm}
        onValueChange={setConfirm}
        invalid={failure?.reason === "mismatch"}
      >
        {confirm ? (
          <ul className="pt-1">
            <RuleLine
              label="Khớp với mật khẩu mới"
              state={confirm === newPassword ? "met" : "unmet"}
            />
          </ul>
        ) : null}
      </PasswordField>

      <div className="flex gap-3 rounded-ctl bg-surface-2 px-4 py-3 text-sm text-muted">
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <p>
          <span className="font-semibold text-ink">Mẹo:</span> ghép 4–5 từ bạn dễ nhớ thành một câu,
          có dấu hay khoảng trắng đều được. Câu dài dễ nhớ hơn và khó đoán hơn một chuỗi ký tự lộn
          xộn.
        </p>
      </div>

      <Button type="submit" disabled={pending} aria-busy={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            Đang lưu…
          </>
        ) : (
          <>
            <KeyRound className="size-5" aria-hidden />
            Lưu mật khẩu mới
          </>
        )}
      </Button>
    </form>
  );
}
