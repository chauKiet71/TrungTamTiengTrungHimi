/**
 * [VI] Nút ảnh đại diện (6.1, G2-09): chọn ảnh mới (xem trước ngay, báo ảnh quá 5 MB trước khi gửi), gỡ ảnh có hỏi lại;
 *      ở trang duyệt ảnh: Duyệt một chạm, Từ chối mở hộp nhập lý do (có lý do gợi ý bấm để điền).
 * [EN] Avatar controls (6.1, G2-09): pick a new photo (instant preview, flags photos over 5 MB before sending), remove
 *      with confirmation; on the review page: one-tap Approve, Reject opens a reason dialog (suggested reasons fill in
 *      with one tap).
 * @req 6.1, 10
 */
"use client";
import {
  Avatar,
  Button,
  ConfirmDialog,
  describedBy,
  Dialog,
  Field,
  FIELD_CLASS,
  NoticeBox,
} from "@ttt/ui";
import { Check, ImageIcon, ImageUp, Trash2, X } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  removePhotoAction,
  reviewPhotoAction,
  submitPhotoAction,
  type PhotoFormState,
} from "@/lib/photo-actions";
import { noticeForPhotoFailure, REJECT_REASONS } from "@/lib/photo-messages";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * [VI] Chọn và gửi ảnh đại diện mới. / [EN] Picks and submits a new avatar.
 * @req 6.1
 */
export function ChangePhotoForm({
  name,
  currentSrc,
  autoApproved,
}: {
  name: string;
  currentSrc: string | null;
  autoApproved: boolean;
}) {
  const [state, formAction, pending] = useActionState<PhotoFormState, FormData>(submitPhotoAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const file = picked?.file ?? null;
  const preview = picked?.url ?? null;
  // [VI] Giải phóng link xem trước cũ khi đổi ảnh hoặc rời trang.
  // [EN] Release the old preview link when the file changes or the page unmounts.
  useEffect(() => {
    if (!picked) return;
    return () => URL.revokeObjectURL(picked.url);
  }, [picked]);
  const [missing, setMissing] = useState(false);
  const tooLarge = file !== null && file.size > MAX_BYTES;
  const notice = state.failure ? noticeForPhotoFailure(state.failure) : undefined;
  const error = tooLarge
    ? "Ảnh quá 5 MB, chọn ảnh nhỏ hơn."
    : missing && !file
      ? "Chọn một ảnh trước đã."
      : undefined;
  return (
    <form
      onSubmit={(event) => {
        // [VI] Đọc file ngay từ ô chọn: người dùng có thể chọn trước khi trang kịp tải xong JS.
        // [EN] Read the file straight from the input: it may have been picked before the JS finished loading.
        const input = event.currentTarget.elements.namedItem("photo");
        const chosen = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
        if (!chosen || chosen.size > MAX_BYTES) {
          event.preventDefault();
          setMissing(!chosen);
          return;
        }
        onSubmit(event);
      }}
      className="space-y-4"
      noValidate
    >
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Avatar name={name} size="xl" src={file ? preview : currentSrc} />
        <div className="min-w-0 flex-1">
          <Field
            id={`${id}-photo`}
            label="Chọn ảnh mới"
            hint={
              autoApproved
                ? "JPG, PNG hoặc WebP, tối đa 5 MB."
                : "JPG, PNG hoặc WebP, tối đa 5 MB. Ảnh có số điện thoại, mã QR hay tên mạng xã hội sẽ không được dùng."
            }
            error={error}
          >
            <input
              id={`${id}-photo`}
              name="photo"
              type="file"
              accept={ACCEPT}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(`${id}-photo`, { hint: true, error })}
              onChange={(event) => {
                const next = event.target.files?.[0];
                setPicked(next ? { file: next, url: URL.createObjectURL(next) } : null);
              }}
              className="peer sr-only"
            />
            {/* [VI] Nút chọn file tiếng Việt thay cho chữ "Choose File" của trình duyệt.
                [EN] A Vietnamese picker button instead of the browser's own "Choose File" text. */}
            <label
              htmlFor={`${id}-photo`}
              aria-hidden
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-ctl border border-line bg-surface px-3 transition-colors duration-150 hover:bg-surface-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
            >
              <span className="inline-flex shrink-0 items-center gap-2 font-semibold">
                <ImageIcon className="size-4" aria-hidden />
                {file ? "Chọn ảnh khác" : "Chọn ảnh"}
              </span>
              <span className="min-w-0 break-all text-sm text-muted">
                {file ? file.name : "Chưa chọn ảnh nào"}
              </span>
            </label>
          </Field>
        </div>
      </div>
      <Button type="submit" icon={ImageUp} loading={pending} disabled={tooLarge}>
        {autoApproved ? "Đổi ảnh" : "Gửi ảnh để duyệt"}
      </Button>
    </form>
  );
}

/**
 * [VI] Gỡ ảnh đại diện (và hủy ảnh đang chờ), có hỏi lại. / [EN] Removes the avatar (and a pending one) after confirming.
 * @req 6.1
 */
export function RemovePhotoButton() {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<PhotoFormState, FormData>(removePhotoAction, {
    attempt: 0,
  });
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction}>
      <Button type="button" variant="ghost" size="sm" icon={Trash2} onClick={() => setOpen(true)}>
        Gỡ ảnh
      </Button>
      {state.failure ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {noticeForPhotoFailure(state.failure).title}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => formRef.current?.requestSubmit()}
        title="Gỡ ảnh đại diện?"
        consequence="Mọi người sẽ thấy chữ cái đầu tên bạn thay cho ảnh. Ảnh đang chờ duyệt (nếu có) cũng bị hủy."
        confirmLabel="Gỡ ảnh"
        danger
        pending={pending}
      />
    </form>
  );
}

/**
 * [VI] Nút Duyệt / Từ chối một ảnh trong hàng chờ. / [EN] Approve / Reject buttons for one queued photo.
 * @req 6.1, 7
 */
export function ReviewPhotoActions({ photoId, name }: { photoId: string; name: string }) {
  const [state, formAction, pending] = useActionState<PhotoFormState, FormData>(reviewPhotoAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(formAction);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const id = useId();
  const notice = state.failure ? noticeForPhotoFailure(state.failure) : undefined;
  return (
    <div className="space-y-2">
      {notice && !open ? (
        <p role="alert" className="text-sm text-danger">
          {notice.title}
        </p>
      ) : null}
      <div className="flex gap-2">
        <form onSubmit={onSubmit} className="flex-1">
          <input type="hidden" name="photoId" value={photoId} />
          <input type="hidden" name="decision" value="approve" />
          <Button
            type="submit"
            size="sm"
            block
            icon={Check}
            loading={pending && !open}
            aria-label={`Duyệt ảnh của ${name}`}
          >
            Duyệt
          </Button>
        </form>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={X}
          onClick={() => setOpen(true)}
          aria-label={`Từ chối ảnh của ${name}`}
        >
          Từ chối
        </Button>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Từ chối ảnh của ${name}?`}
        description="Người gửi thấy lý do để chọn ảnh khác. File ảnh bị xóa ngay."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <input type="hidden" name="photoId" value={photoId} />
          <input type="hidden" name="decision" value="reject" />
          {notice ? (
            <NoticeBox tone={notice.tone} title={notice.title} live>
              {notice.body}
            </NoticeBox>
          ) : null}
          <ul className="flex flex-wrap gap-2" aria-label="Lý do hay dùng">
            {REJECT_REASONS.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  onClick={() => setReason(item)}
                  className="min-h-11 cursor-pointer rounded-full border border-line px-3 text-left text-sm transition-colors duration-150 hover:bg-surface-2"
                >
                  {item}
                </button>
              </li>
            ))}
          </ul>
          <Field id={`${id}-reason`} label="Lý do">
            <textarea
              id={`${id}-reason`}
              name="reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              rows={2}
              required
              className={`${FIELD_CLASS} min-h-20 py-2.5`}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Quay lại
            </Button>
            <Button type="submit" variant="danger" loading={pending}>
              Từ chối ảnh
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
