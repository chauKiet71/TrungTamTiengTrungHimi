/**
 * [VI] Khung một ô nhập: nhãn, gợi ý, lỗi đặt ngay dưới ô và nối với ô bằng `aria-describedby` để trình đọc màn hình
 *      đọc kèm. Lỗi nói cách sửa ("Số điện thoại thiếu 1 số"), không nói mã lỗi (mục 2A.1).
 * [EN] One form field frame: label, hint, and an error right under the input, linked through `aria-describedby` so
 *      screen readers read them along. Errors say how to fix ("Số điện thoại thiếu 1 số"), never an error code (2A.1).
 * @req 10
 * @see implementation-plan 2A.1
 */
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/**
 * [VI] Chuỗi `aria-describedby` cho ô `id` khi có gợi ý và/hoặc lỗi. / [EN] The `aria-describedby` value for input `id`
 *      when it has a hint and/or an error.
 * @req 10
 */
export function describedBy(
  id: string,
  parts: { hint?: unknown; error?: unknown },
): string | undefined {
  const ids = [parts.hint ? `${id}-hint` : "", parts.error ? `${id}-error` : ""].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

/**
 * [VI] Khung ô nhập. Ô bên trong phải có `id` trùng và nên đặt `aria-describedby={describedBy(id, …)}` cùng
 *      `aria-invalid` khi có lỗi.
 * [EN] Field frame. The inner input must use the same `id` and should set `aria-describedby={describedBy(id, …)}` plus
 *      `aria-invalid` when there is an error.
 * @req 10
 */
export function Field({
  id,
  label,
  hint,
  error,
  optional = false,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[15px] font-semibold text-ink">
        {label}
        {optional ? <span className="ml-1.5 font-normal text-muted">(không bắt buộc)</span> : null}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}
