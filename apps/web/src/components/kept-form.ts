/**
 * [VI] Gửi form qua server action mà KHÔNG để React tự xóa form. React 19 gọi `form.reset()` sau mỗi action gắn bằng
 *      `<form action>`: ô `<input>` có `value` được React đặt lại, nhưng ô `<select>` có `value` thì không, nên sau
 *      khi lưu lỗi ô chọn nhảy về lựa chọn đầu ("Chọn khóa học") dù state vẫn giữ giá trị, và lần gửi sau mất giá trị.
 *      Hook này chặn submit mặc định rồi gọi action trong transition (không reset), giữ nguyên nút bấm (submitter).
 * [EN] Submits a form through a server action WITHOUT React resetting it. React 19 calls `form.reset()` after each
 *      `<form action>` action: controlled `<input>`s get their value back but controlled `<select>`s do not, so after
 *      a failed save the select jumps to its first option ("Pick a course") while state still holds the value, and the
 *      next submit loses it. This hook prevents the default submit and runs the action in a transition (no reset),
 *      keeping the submitter button.
 * @req 10
 * @see implementation-plan G2-03
 */
"use client";

import { useTransition, type FormEvent } from "react";

/**
 * [VI] Trả về hàm `onSubmit` cho `<form>`: dùng thay cho `action={formAction}` ở form có ô chọn được điều khiển.
 * [EN] Returns an `onSubmit` handler for `<form>`: use it instead of `action={formAction}` on forms with controlled selects.
 * @req 10
 */
export function useKeptSubmit(
  formAction: (data: FormData) => void,
): (event: FormEvent<HTMLFormElement>) => void {
  const [, startTransition] = useTransition();
  return (event) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => formAction(data));
  };
}
