/**
 * [VI] Các nút trên trang tài liệu của lớp (3H, G2-08): tải tài liệu lên (hộp thoại chọn file, tên tự điền từ tên file,
 *      mô tả không bắt buộc), mở file qua link tạm 5 phút, xóa có hỏi lại. File quá 20 MB được báo ngay ở máy; máy chủ
 *      vẫn kiểm lại loại file theo nội dung và che số điện thoại, email, link liên lạc trong tên và mô tả.
 * [EN] Buttons on a class materials page (3H, G2-08): upload a material (file picker dialog, title prefilled from the
 *      file name, optional description), open a file through a 5-minute link, delete after confirming. Files over
 *      20 MB are flagged on the device; the server still checks the type by content and masks phone numbers, emails and
 *      contact links in the title and description.
 * @req 3H, 6.1, 9
 */
"use client";
import { extensionOf, MATERIAL_ACCEPT, MATERIAL_LIMITS } from "@ttt/domain/materials/client";
import {
  Button,
  ConfirmDialog,
  cx,
  describedBy,
  Dialog,
  Field,
  FIELD_CLASS,
  NoticeBox,
} from "@ttt/ui";
import { Download, FileUp, Trash2, Upload } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  deleteMaterialAction,
  openMaterialAction,
  uploadMaterialAction,
  type MaterialFormState,
} from "@/lib/material-actions";
import { MATERIAL_FIELD_ERROR, noticeForMaterialFailure, sizeText } from "@/lib/material-messages";

/** [VI] Tên file bỏ phần đuôi, dùng làm tên gợi ý. / [EN] The file name without its extension, as a suggested title. */
function titleFromFileName(name: string): string {
  const ext = extensionOf(name);
  const base = ext ? name.slice(0, name.length - ext.length - 1) : name;
  return base.replace(/_+/g, " ").trim().slice(0, MATERIAL_LIMITS.titleMax);
}

/**
 * [VI] Nút "Tải tài liệu lên" và hộp thoại tải lên. / [EN] The "Upload material" button and dialog.
 * @req 3H, 6.1
 */
export function UploadMaterialButton({ classId }: { classId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={Upload} onClick={() => setOpen(true)}>
        Tải tài liệu lên
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Tải tài liệu lên lớp"
        description="Chỉ học viên và giáo viên của lớp mở được. Số điện thoại, email, link liên lạc trong tên và mô tả sẽ được che."
      >
        <UploadForm classId={classId} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** [VI] Form tải lên. / [EN] The upload form. */
function UploadForm({ classId, onCancel }: { classId: string; onCancel: () => void }) {
  const [state, formAction, pending] = useActionState<MaterialFormState, FormData>(
    uploadMaterialAction,
    { attempt: 0 },
  );
  const formRef = useRef<HTMLFormElement>(null);
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const tooLarge = file !== null && file.size > MATERIAL_LIMITS.maxBytes;
  const fileFailure =
    state.failure === "file_missing" ||
    state.failure === "file_type" ||
    state.failure === "file_too_large"
      ? noticeForMaterialFailure(state.failure).title
      : undefined;
  const fileError = tooLarge ? "File quá 20 MB, chọn file nhỏ hơn." : fileFailure;
  const titleError = state.errors?.title
    ? MATERIAL_FIELD_ERROR.title[state.errors.title]
    : undefined;
  const descriptionError = state.errors?.description
    ? MATERIAL_FIELD_ERROR.description[state.errors.description]
    : undefined;
  const notice = state.failure ? noticeForMaterialFailure(state.failure) : undefined;
  useEffect(() => {
    if (state.attempt === 0) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state.attempt]);
  const pick = (picked: File | null) => {
    setFile(picked);
    // [VI] Chỉ tự điền tên khi người dùng chưa gõ gì. / [EN] Prefill the title only while it is still empty.
    if (picked && !title.trim()) setTitle(titleFromFileName(picked.name));
  };
  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        if (tooLarge) {
          event.preventDefault();
          return;
        }
        onSubmit(event);
      }}
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="classId" value={classId} />
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <Field
        id={`${id}-file`}
        label="File tài liệu"
        hint="PDF, ảnh, Word, Excel, PowerPoint, MP3/M4A. Tối đa 20 MB."
        error={fileError}
      >
        <input
          id={`${id}-file`}
          name="file"
          type="file"
          accept={MATERIAL_ACCEPT}
          className="peer sr-only"
          aria-invalid={fileError ? true : undefined}
          aria-describedby={describedBy(`${id}-file`, { hint: true, error: fileError })}
          onChange={(event) => pick(event.target.files?.[0] ?? null)}
        />
        <label
          htmlFor={`${id}-file`}
          className={cx(
            "flex min-h-16 cursor-pointer items-center gap-3 rounded-ctl border border-dashed px-3.5 py-3 transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-brand hover:bg-surface-2",
            fileError ? "border-danger" : "border-line",
          )}
        >
          <FileUp className="size-6 shrink-0 text-brand" aria-hidden />
          <span className="min-w-0 text-sm">
            {file ? (
              <>
                <span className="block truncate font-semibold">{file.name}</span>
                <span className="text-muted tabular-nums">{sizeText(file.size)} · Đổi file</span>
              </>
            ) : (
              <>
                <span className="block font-semibold text-brand">Chọn file</span>
                <span className="text-muted">Trên điện thoại có thể chọn ảnh chụp bài tập.</span>
              </>
            )}
          </span>
        </label>
      </Field>
      <Field id={`${id}-title`} label="Tên tài liệu" error={titleError}>
        <input
          id={`${id}-title`}
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={MATERIAL_LIMITS.titleMax}
          required
          autoComplete="off"
          placeholder="Ví dụ: Bài 3 - Từ vựng gia đình"
          aria-invalid={titleError ? true : undefined}
          aria-describedby={describedBy(`${id}-title`, { error: titleError })}
          className={FIELD_CLASS}
        />
      </Field>
      <Field
        id={`${id}-description`}
        label="Mô tả"
        optional
        hint="Ví dụ: học trước buổi thứ Năm, làm bài 1 đến 5."
        error={descriptionError}
      >
        <textarea
          id={`${id}-description`}
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={MATERIAL_LIMITS.descriptionMax}
          rows={3}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={describedBy(`${id}-description`, {
            hint: true,
            error: descriptionError,
          })}
          className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" icon={Upload} loading={pending}>
          Tải lên
        </Button>
      </div>
    </form>
  );
}

/**
 * [VI] Nút mở tài liệu qua link tạm 5 phút. Máy chủ kiểm quyền mỗi lần bấm.
 * [EN] Opens a material through a 5-minute link. The server checks access on every click.
 * @req 3H, 9
 */
export function OpenMaterialButton({ materialId, title }: { materialId: string; title: string }) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const open = () => {
    // [VI] Mở tab trước khi chờ máy chủ để trình duyệt không chặn cửa sổ bật lên.
    // [EN] Open the tab before awaiting the server so the browser does not block the pop-up.
    const tab = window.open("", "_blank");
    startTransition(async () => {
      const result = await openMaterialAction(materialId);
      if (result.ok && tab) {
        tab.opener = null;
        tab.location.href = result.url;
        setFailed(false);
      } else {
        tab?.close();
        setFailed(true);
      }
    });
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={Download}
        loading={pending}
        onClick={open}
        aria-label={`Mở ${title}`}
      >
        Mở
      </Button>
      {failed ? (
        <span role="alert" className="text-sm text-danger">
          Không mở được. Tải lại trang rồi thử lại.
        </span>
      ) : null}
    </span>
  );
}

/**
 * [VI] Nút xóa một tài liệu, có hỏi lại. / [EN] Deletes a material after confirming.
 * @req 3H
 */
export function DeleteMaterialButton({ materialId, title }: { materialId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<MaterialFormState, FormData>(
    deleteMaterialAction,
    { attempt: 0 },
  );
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction} className="inline-flex flex-col">
      <input type="hidden" name="materialId" value={materialId} />
      <Button
        type="button"
        size="sm"
        variant="ghost"
        icon={Trash2}
        aria-label={`Xóa ${title}`}
        onClick={() => setOpen(true)}
      >
        <span className="sr-only sm:not-sr-only">Xóa</span>
      </Button>
      {state.failure ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {noticeForMaterialFailure(state.failure).title}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => formRef.current?.requestSubmit()}
        title={`Xóa “${title}”?`}
        consequence="Học viên của lớp sẽ không mở được tài liệu này nữa. Việc xóa được ghi vào nhật ký."
        confirmLabel="Xóa tài liệu"
        danger
        pending={pending}
      />
    </form>
  );
}
