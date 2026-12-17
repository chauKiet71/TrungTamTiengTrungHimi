/**
 * [VI] Ô mật khẩu dùng chung (đăng nhập, đổi mật khẩu): nút hiện/ẩn, cảnh báo Caps Lock, nhãn rõ ràng, liên kết lỗi
 *      cho trình đọc màn hình.
 * [EN] Shared password field (sign-in, password change): show/hide toggle, Caps Lock warning, a clear label and error
 *      wiring for screen readers.
 * @req 3A, 10
 */
"use client";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ReactNode, type Ref } from "react";
import { cx } from "./ui";

/** [VI] Kiểu ô nhập dùng chung. / [EN] Shared input styling. */
export const FIELD_CLASS =
  "block w-full min-h-12 rounded-ctl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted/70 transition-colors duration-150 focus:border-ink/40 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand aria-invalid:border-danger";

/**
 * [VI] Ô mật khẩu có nhãn. `describedBy` nối thêm id lời nhắn lỗi của form; `hint` hiện dưới nhãn.
 * [EN] Labelled password field. `describedBy` adds the form's error id; `hint` shows under the label.
 * @req 3A, 10
 */
export function PasswordField({
  name,
  label,
  autoComplete,
  hint,
  invalid,
  describedBy,
  inputRef,
  autoFocus,
  value,
  onValueChange,
  children,
}: {
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  hint?: ReactNode;
  invalid?: boolean;
  describedBy?: string;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
  value?: string;
  onValueChange?: (value: string) => void;
  /** [VI] Nội dung dưới ô, ví dụ danh sách kiểm tra. / [EN] Content below the field, such as a checklist. */
  children?: ReactNode;
}) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const ids = { input: useId(), hint: useId(), caps: useId() };
  const described =
    [hint ? ids.hint : "", capsLock ? ids.caps : "", describedBy ?? ""].join(" ").trim() ||
    undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={ids.input} className="block text-sm font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={ids.hint} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      <div className="relative">
        <input
          ref={inputRef}
          id={ids.input}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required
          maxLength={256}
          value={value}
          onChange={onValueChange ? (event) => onValueChange(event.target.value) : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={described}
          onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          onBlur={() => setCapsLock(false)}
          className={cx(FIELD_CLASS, "pr-12")}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-pressed={visible}
          aria-label={visible ? `Ẩn ${label.toLowerCase()}` : `Hiện ${label.toLowerCase()}`}
          className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-r-ctl text-muted transition-colors duration-150 hover:text-ink"
        >
          {visible ? (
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
      {children}
    </div>
  );
}
