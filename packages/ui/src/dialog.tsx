/**
 * [VI] Hộp thoại dùng thẻ `<dialog>` gốc của trình duyệt (tự giữ focus bên trong, Esc để đóng, nền mờ phía sau). Trên
 *      điện thoại là tấm trượt từ dưới lên (ngón cái với tới), trên máy tính là hộp giữa màn hình. Hộp xác nhận nói rõ
 *      hậu quả trước khi làm việc khó hoàn tác (mục 2A.1).
 * [EN] Dialog built on the browser's native `<dialog>` (keeps focus inside, Esc closes, dimmed backdrop). On phones it
 *      is a bottom sheet (thumb-reachable), on desktop a centred box. The confirm dialog spells out the consequence
 *      before a hard-to-undo action (section 2A.1).
 * @req 10
 * @see implementation-plan 2A.1, 2A.3
 */
"use client";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";
import { cx } from "./styles";

/**
 * [VI] Hộp thoại có điều khiển: `open` mở/đóng, `onClose` được gọi khi người dùng bấm Esc, nút đóng hoặc nền mờ.
 *      Nội dung chỉ dựng khi mở, nên mỗi lần mở là trạng thái mới.
 * [EN] Controlled dialog: `open` shows/hides it, `onClose` fires on Esc, the close button or a backdrop click. Content
 *      only mounts while open, so every opening starts fresh.
 * @req 10
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={onClose}
      onClick={(event) => {
        // [VI] Bấm vào nền mờ (chính thẻ dialog, không phải nội dung) thì đóng. / [EN] A backdrop click closes it.
        if (event.target === event.currentTarget) onClose();
      }}
      className={cx(
        // [VI] overflow-hidden: chỉ phần thân cuộn, khung ngoài không hiện thanh cuộn thứ hai.
        // [EN] overflow-hidden: only the body scrolls; the outer frame never shows a second scrollbar.
        "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-card border border-line bg-surface p-0 text-left text-ink shadow-card backdrop:bg-ink/40 backdrop:backdrop-blur-[2px] sm:m-auto sm:rounded-card",
        wide ? "sm:max-w-2xl" : "sm:max-w-md",
      )}
    >
      {open ? (
        <div className="flex max-h-[calc(92dvh-2px)] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 id={titleId} className="font-heading text-xl leading-snug">
                {title}
              </h2>
              {description ? (
                <div id={descriptionId} className="mt-1 text-sm text-muted">
                  {description}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="-mr-2 inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-ctl text-muted hover:bg-surface-2 hover:text-ink"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          {children ? <div className="overflow-y-auto px-5 py-4 sm:px-6">{children}</div> : null}
          {footer ? (
            <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
              {footer}
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

/**
 * [VI] Hộp xác nhận: nói hậu quả, nút "Quay lại" và nút xác nhận (màu đỏ khi `danger`). `pending` khóa nút trong lúc
 *      đang xử lý.
 * [EN] Confirm dialog: states the consequence, a "Back" button and a confirm button (red when `danger`). `pending`
 *      locks the buttons while the work runs.
 * @req 10
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  consequence,
  confirmLabel,
  danger = false,
  pending = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  consequence: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
            Quay lại
          </Button>
          <Button
            type="button"
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            loading={pending}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-[15px] text-ink/85">{consequence}</div>
    </Dialog>
  );
}
