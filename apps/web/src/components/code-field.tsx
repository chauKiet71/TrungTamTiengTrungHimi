/**
 * [VI] Ô nhập mã xác thực (3A, G1-09). Hai kiểu: mã 6 số từ ứng dụng (bàn phím số trên điện thoại, điện thoại tự điền
 *      mã từ ứng dụng, dán "123 456" vẫn được) và mã dự phòng `xxxx-xxxx-xxxx`. Chữ to, giãn cách để đọc mã dễ.
 * [EN] Verification code field (3A, G1-09). Two kinds: a 6-digit app code (numeric keypad on phones, one-time-code
 *      autofill, pasting "123 456" works) and an `xxxx-xxxx-xxxx` recovery code. Large, spaced text for easy reading.
 * @req 3A, 10
 */
"use client";
import { useId, type Ref } from "react";
import { FIELD_CLASS } from "./password-field";
import { cx } from "./ui";

/** [VI] Số chữ số của mã từ ứng dụng. / [EN] Digits in an app code. */
export const APP_CODE_DIGITS = 6;

/**
 * [VI] Giữ lại tối đa 6 chữ số từ chuỗi gõ hoặc dán. / [EN] Keeps up to 6 digits from typed or pasted text.
 * @req 3A
 */
export function onlyDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, APP_CODE_DIGITS);
}

/**
 * [VI] Ô nhập mã có nhãn. `kind="app"` cho mã 6 số, `kind="recovery"` cho mã dự phòng.
 * [EN] Labelled code field. `kind="app"` for 6-digit codes, `kind="recovery"` for recovery codes.
 * @req 3A, 10
 */
export function CodeField({
  kind,
  label,
  hint,
  value,
  onValueChange,
  inputRef,
  invalid = false,
  describedBy,
  autoFocus = false,
}: {
  kind: "app" | "recovery";
  label: string;
  hint?: string;
  value: string;
  onValueChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const app = kind === "app";
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        ref={inputRef}
        name="code"
        value={value}
        onChange={(event) => {
          onValueChange(app ? onlyDigits(event.target.value) : event.target.value);
        }}
        inputMode={app ? "numeric" : "text"}
        autoComplete={app ? "one-time-code" : "off"}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={app ? APP_CODE_DIGITS : 20}
        placeholder={app ? "000000" : "xxxx-xxxx-xxxx"}
        aria-invalid={invalid || undefined}
        aria-describedby={
          [hint ? hintId : null, describedBy].filter(Boolean).join(" ") || undefined
        }
        autoFocus={autoFocus}
        required
        className={cx(
          FIELD_CLASS,
          "font-mono tabular-nums",
          app ? "max-w-60 text-center text-2xl tracking-[0.4em]" : "text-lg tracking-wider",
        )}
      />
    </div>
  );
}
