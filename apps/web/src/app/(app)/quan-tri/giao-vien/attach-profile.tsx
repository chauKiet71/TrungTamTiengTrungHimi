/**
 * [VI] Nút "Tạo hồ sơ" cho tài khoản GV chưa có hồ sơ (G2-02). Lỗi hiện ngay cạnh nút.
 * [EN] The "Create profile" button for a teacher account without a profile (G2-02). Errors show next to it.
 * @req 3C
 */
"use client";
import { Button } from "@ttt/ui";
import { useActionState } from "react";
import { attachTeacherAction, type TeacherFormState } from "@/lib/teacher-actions";
import { noticeForTeacherFailure } from "@/lib/teacher-messages";

/**
 * [VI] Nút tạo hồ sơ. / [EN] The create-profile button.
 * @req 3C
 */
export function AttachProfileButton({ userId, name }: { userId: string; name: string }) {
  const [state, formAction, pending] = useActionState<TeacherFormState, FormData>(
    attachTeacherAction,
    { attempt: 0 },
  );
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      {state.failure ? (
        <span role="alert" className="text-sm text-danger">
          {noticeForTeacherFailure(state.failure).title}
        </span>
      ) : null}
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`Tạo hồ sơ cho ${name}`}
      >
        Tạo hồ sơ
      </Button>
    </form>
  );
}
