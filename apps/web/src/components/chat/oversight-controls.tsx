/**
 * [VI] Nút của Chủ TT trên trang Giám sát chat (6.5, G3-14): xem bản gốc chưa che (mỗi lần xem ghi audit), thu hồi hộ
 *      kèm lý do, tạm khóa chat (1/3/7/30 ngày hoặc đến khi mở lại, kèm lý do), mở lại chat sớm, cho hiện tệp bộ quét
 *      giữ lại (G5-04).
 * [EN] Owner buttons on the Chat oversight page (6.5, G3-14): view the unmasked original (each view audited), recall
 *      with a reason, suspend chat (1/3/7/30 days or until lifted, with a reason), lift a suspension early, release a
 *      file the scanner held (G5-04).
 * @req 6.5, 7, 10
 */
"use client";
import { MODERATION_LIMITS, SUSPEND_DAYS } from "@ttt/domain/moderation/client";
import { Button, describedBy, Dialog, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { Eye, Lock, Undo2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import {
  liftSuspensionAction,
  ownerRecallAction,
  releaseFileAction,
  suspendChatAction,
  viewOriginalAction,
  type OriginalState,
  type OwnerFormState,
} from "@/lib/chat-actions";
import { SUSPEND_DAY_LABEL } from "@/lib/chat-messages";
import { ConfirmActionButton } from "./friend-controls";

/**
 * [VI] Nút "Xem bản gốc": hỏi máy chủ (ghi audit) rồi hiện trong hộp thoại. / [EN] "View original": asks the server
 *      (audited) and shows it in a dialog.
 * @req 6.1, 6.5
 */
export function ViewOriginalButton({ messageId }: { messageId: string }) {
  const [result, setResult] = useState<OriginalState | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Eye}
        disabled={pending}
        onClick={() => {
          startTransition(async () => {
            setResult(await viewOriginalAction(messageId));
          });
        }}
      >
        {pending ? "Đang mở…" : "Xem bản gốc"}
      </Button>
      <Dialog
        open={result !== null}
        onClose={() => {
          setResult(null);
        }}
        title="Bản gốc của tin nhắn"
        description="Chỉ dùng để xử lý vi phạm. Lần xem này đã được ghi vào nhật ký."
      >
        {result?.ok ? (
          <p
            className="rounded-ctl bg-surface-2 px-3 py-2 text-[15px] break-words whitespace-pre-wrap"
            data-testid="original-text"
          >
            {result.text}
          </p>
        ) : (
          <NoticeBox tone="danger" title={result?.text ?? ""} />
        )}
      </Dialog>
    </>
  );
}

/**
 * [VI] Nút "Thu hồi" của Chủ TT, cần lý do. / [EN] The owner's "Recall" button, reason required.
 * @req 4O, 7
 */
export function OwnerRecallButton({ messageId, back }: { messageId: string; back: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<OwnerFormState, FormData>(ownerRecallAction, {
    attempt: 0,
    error: null,
  });
  const fieldId = `recall-${messageId}`;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Undo2}
        onClick={() => {
          setOpen(true);
        }}
      >
        Thu hồi
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title="Thu hồi tin nhắn này?"
        description="Người nhận chỉ còn thấy câu thu hồi. Bản gốc vẫn được giữ để đối chiếu; thao tác được ghi nhật ký."
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="messageId" value={messageId} />
          <input type="hidden" name="back" value={back} />
          <Field id={fieldId} label="Lý do thu hồi" error={state.error ?? undefined}>
            <textarea
              id={fieldId}
              name="reason"
              required
              minLength={5}
              maxLength={300}
              rows={3}
              aria-describedby={describedBy(fieldId, { error: state.error })}
              className={`${FIELD_CLASS} py-2.5`}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpen(false);
              }}
            >
              Quay lại
            </Button>
            <Button type="submit" variant="danger" disabled={pending}>
              {pending ? "Đang thu hồi…" : "Thu hồi tin"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/**
 * [VI] Nút "Tạm khóa chat" một người. / [EN] The "Suspend chat" button for one person.
 * @req 6.5, 7
 */
export function SuspendButton({
  userId,
  name,
  back,
}: {
  userId: string;
  name: string;
  back: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<OwnerFormState, FormData>(suspendChatAction, {
    attempt: 0,
    error: null,
  });
  const reasonId = `suspend-reason-${userId}`;
  const daysId = `suspend-days-${userId}`;
  return (
    <>
      <Button
        type="button"
        variant="danger-soft"
        size="sm"
        icon={Lock}
        onClick={() => {
          setOpen(true);
        }}
      >
        Tạm khóa chat
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title={`Tạm khóa chat của ${name}?`}
        description={`Trong thời gian khóa, người này không nhắn 1-1 và nhóm lớp được, vẫn nhắn được hộp thư Trung tâm. Họ sẽ nhận thông báo kèm lý do. Gợi ý: khóa khi có từ ${String(MODERATION_LIMITS.threshold)} vi phạm trong ${String(MODERATION_LIMITS.windowDays)} ngày.`}
      >
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="back" value={back} />
          <Field id={daysId} label="Thời gian khóa">
            <select id={daysId} name="days" defaultValue="3" className={FIELD_CLASS}>
              {SUSPEND_DAYS.map((days) => (
                <option key={days} value={String(days)}>
                  {SUSPEND_DAY_LABEL[days]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id={reasonId}
            label="Lý do (người bị khóa sẽ thấy)"
            error={state.error ?? undefined}
          >
            <textarea
              id={reasonId}
              name="reason"
              required
              minLength={5}
              maxLength={300}
              rows={3}
              aria-describedby={describedBy(reasonId, { error: state.error })}
              className={`${FIELD_CLASS} py-2.5`}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setOpen(false);
              }}
            >
              Quay lại
            </Button>
            <Button type="submit" variant="danger" disabled={pending}>
              {pending ? "Đang khóa…" : "Tạm khóa"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/**
 * [VI] Nút "Mở lại chat" sớm. / [EN] The "Lift suspension" button.
 * @req 6.5, 7
 */
export function LiftButton({ userId, name, back }: { userId: string; name: string; back: string }) {
  return (
    <ConfirmActionButton
      action={liftSuspensionAction}
      fields={{ userId, back }}
      label="Mở lại chat"
      icon="lift"
      variant="secondary"
      danger={false}
      title={`Mở lại chat cho ${name}?`}
      consequence="Người này nhắn 1-1 và nhóm lớp lại được ngay, và nhận thông báo đã được mở."
      confirmLabel="Mở lại chat"
    />
  );
}

/**
 * [VI] Nút "Cho hiện tệp" (G5-04): tệp bộ quét giữ lại hiện cho mọi người trong cuộc trò chuyện. / [EN] The "Show file"
 *      button (G5-04): a file the scanner held becomes visible to the conversation.
 * @req 6.3.6, 7
 */
export function ReleaseFileButton({ messageId, back }: { messageId: string; back: string }) {
  return (
    <ConfirmActionButton
      action={releaseFileAction}
      fields={{ messageId, back }}
      label="Cho hiện tệp"
      icon="show"
      variant="secondary"
      danger={false}
      title="Cho mọi người xem tệp này?"
      consequence="Hãy mở tệp xem trước. Cho hiện rồi thì mọi người trong cuộc trò chuyện mở được; thao tác được ghi nhật ký. Cờ vi phạm vẫn giữ."
      confirmLabel="Cho hiện tệp"
    />
  );
}
