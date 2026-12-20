/**
 * [VI] Nút "Mở phòng học" của GV/admin trên trang buổi (4P, G4-02). Máy chủ kiểm lại khung giờ, ngày nghỉ và giới hạn
 *      2 lớp; không được thì báo ngay dưới nút.
 * [EN] The teacher/admin "Open the room" button on the session page (4P, G4-02). The server re-checks the window, days
 *      off and the 2-class limit; failures show right under the button.
 * @req 4P, 7, 10
 */
"use client";
import { Button, NoticeBox } from "@ttt/ui";
import { Video } from "lucide-react";
import { useActionState } from "react";
import { openCallAction, type OpenCallState } from "@/lib/call-actions";
import { noticeForCallFailure } from "@/lib/call-messages";

/**
 * [VI] Form mở phòng học. / [EN] The open-room form.
 * @req 4P
 */
export function OpenCallForm({
  sessionId,
  window,
}: {
  sessionId: string;
  window: { opensAt: string; closesAt: string };
}) {
  const [state, action, pending] = useActionState<OpenCallState, FormData>(openCallAction, {
    attempt: 0,
  });
  const notice = state.failure ? noticeForCallFailure(state.failure, window) : null;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <Button type="submit" disabled={pending}>
        <Video className="size-4" aria-hidden />
        {pending ? "Đang mở…" : "Mở phòng học"}
      </Button>
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
    </form>
  );
}
