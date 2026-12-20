/**
 * [VI] Form và nút của trang "Nhập dữ liệu từ Excel" (mục I.2, G2-22), chỉ Chủ TT và Giáo vụ thấy: chọn loại dữ liệu
 *      (thẻ có nút "Tải file mẫu"), chọn cách xử lý dòng trùng (chỉ loại HV, GV), chọn file .xlsx (báo ngay ở máy nếu sai
 *      đuôi hoặc quá 5 MB), "Xác nhận nhập" (hỏi lại số dòng), "Hủy lô" (hỏi lại, nói rõ hậu quả). Máy chủ kiểm lại hết.
 * [EN] Forms and buttons of the "Import from Excel" page (section I.2, G2-22), owners and staff only: pick a kind (cards
 *      with a "Download template" link), pick how duplicates are handled (students and teachers only), pick an .xlsx
 *      file (wrong extension or over 5 MB is flagged on the device), "Confirm import" (asks with the row count) and
 *      "Undo batch" (asks, stating the consequence). The server re-checks everything.
 * @req I.2, 10
 */
"use client";
import {
  DUPLICATE_MODES,
  IMPORT_KINDS,
  IMPORT_LIMITS,
  IMPORT_SPECS,
  type DuplicateModeId,
  type ImportKindId,
} from "@ttt/domain/imports/client";
import { Button, ConfirmDialog, cx, describedBy, Field, NoticeBox } from "@ttt/ui";
import { CheckCheck, Download, FileSpreadsheet, FileUp, Undo2, Upload } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  commitImportAction,
  undoImportAction,
  uploadImportAction,
  type ImportBatchState,
  type ImportUploadState,
} from "@/lib/import-actions";
import { noticeForBatchFailure, noticeForUploadFailure, templateHref } from "@/lib/import-messages";

const DUPLICATE_LABEL: Record<DuplicateModeId, { title: string; hint: string }> = {
  SKIP: { title: "Bỏ qua dòng trùng", hint: "Giữ nguyên hồ sơ đang có (an toàn nhất)." },
  UPDATE: {
    title: "Cập nhật hồ sơ đang có",
    hint: "Ghi đè SĐT, email, địa chỉ, ghi chú… từ file. Hủy lô thì trả lại như cũ.",
  },
};

const sizeText = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;

/**
 * [VI] Form tải file lên: loại dữ liệu, cách xử lý trùng, file. / [EN] The upload form: kind, duplicate handling, file.
 * @req I.2
 */
export function UploadImportForm() {
  const [state, formAction, pending] = useActionState<ImportUploadState, FormData>(
    uploadImportAction,
    {
      attempt: 0,
    },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [kind, setKind] = useState<ImportKindId>("STUDENTS");
  const [mode, setMode] = useState<DuplicateModeId>("SKIP");
  const [file, setFile] = useState<File | null>(null);
  const spec = IMPORT_SPECS[kind];
  const wrongType = file !== null && !/\.xlsx$/i.test(file.name);
  const tooLarge = file !== null && file.size > IMPORT_LIMITS.maxBytes;
  const fileError = wrongType
    ? "Chỉ nhận file .xlsx."
    : tooLarge
      ? "File lớn hơn 5 MB, hãy chia nhỏ."
      : state.failure === "no_file"
        ? "Hãy chọn file Excel."
        : undefined;
  const notice =
    state.failure && state.failure !== "no_file"
      ? noticeForUploadFailure(state.failure, state.missing)
      : null;

  return (
    <form
      onSubmit={(event) => {
        if (wrongType || tooLarge) {
          event.preventDefault();
          return;
        }
        onSubmit(event);
      }}
      className="space-y-6"
      noValidate
      aria-label="Tải file Excel lên"
    >
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}

      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-semibold text-ink">1. Chọn loại dữ liệu</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {IMPORT_KINDS.map((value, index) => {
            const item = IMPORT_SPECS[value];
            const checked = value === kind;
            return (
              <div
                key={value}
                className={cx(
                  "relative flex flex-col gap-2 rounded-card border p-4 transition-colors duration-150",
                  checked ? "border-brand bg-brand-soft/40" : "border-line hover:bg-surface-2",
                )}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name="kind"
                    value={value}
                    checked={checked}
                    onChange={() => {
                      setKind(value);
                      if (!IMPORT_SPECS[value].updatable) setMode("SKIP");
                    }}
                    className="mt-1 size-4 accent-brand"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">
                      <span className="mr-1.5 text-muted tabular-nums">{String(index + 1)}.</span>
                      {item.label}
                    </span>
                    <span className="mt-1 block text-sm text-muted">{item.description}</span>
                  </span>
                </label>
                <a
                  href={templateHref(value)}
                  download={item.fileName}
                  className="ml-7 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-brand underline-offset-4 hover:underline"
                >
                  <Download className="size-4" aria-hidden />
                  Tải file mẫu
                  <span className="sr-only"> {item.label}</span>
                </a>
              </div>
            );
          })}
        </div>
        <p className="text-sm text-muted">
          Nên nhập theo thứ tự số: giáo viên và khóa học trước, rồi lớp, học viên, cuối cùng là ghi
          danh kèm công nợ.
        </p>
      </fieldset>

      {spec.updatable ? (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-semibold text-ink">
            2. Gặp {spec.label.toLowerCase()} đã có (trùng SĐT hoặc email)
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {DUPLICATE_MODES.map((value) => (
              <label
                key={value}
                className={cx(
                  "flex cursor-pointer items-start gap-3 rounded-card border p-4 transition-colors duration-150",
                  value === mode
                    ? "border-brand bg-brand-soft/40"
                    : "border-line hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="duplicateMode"
                  value={value}
                  checked={value === mode}
                  onChange={() => setMode(value)}
                  className="mt-1 size-4 accent-brand"
                />
                <span>
                  <span className="block font-semibold text-ink">
                    {DUPLICATE_LABEL[value].title}
                  </span>
                  <span className="mt-1 block text-sm text-muted">
                    {DUPLICATE_LABEL[value].hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <input type="hidden" name="duplicateMode" value="SKIP" />
      )}

      <Field
        id={`${id}-file`}
        label={`${spec.updatable ? "3" : "2"}. Chọn file Excel đã điền`}
        hint={`File .xlsx theo mẫu ${spec.label.toLowerCase()}, tối đa ${String(IMPORT_LIMITS.maxRows)} dòng, dưới 5 MB. Chưa có gì được lưu cho tới khi bạn xem trước và bấm Xác nhận nhập.`}
        error={fileError}
      >
        <input
          id={`${id}-file`}
          name="file"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="peer sr-only"
          aria-invalid={fileError ? true : undefined}
          aria-describedby={describedBy(`${id}-file`, { hint: true, error: fileError })}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <label
          htmlFor={`${id}-file`}
          className={cx(
            "flex min-h-20 cursor-pointer items-center gap-3 rounded-ctl border border-dashed px-4 py-3 transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-brand hover:bg-surface-2",
            fileError ? "border-danger" : "border-line",
          )}
        >
          {file ? (
            <FileSpreadsheet className="size-7 shrink-0 text-success" aria-hidden />
          ) : (
            <FileUp className="size-7 shrink-0 text-brand" aria-hidden />
          )}
          <span className="min-w-0 text-sm">
            {file ? (
              <>
                <span className="block truncate font-semibold">{file.name}</span>
                <span className="text-muted tabular-nums">{sizeText(file.size)} · Đổi file</span>
              </>
            ) : (
              <>
                <span className="block font-semibold text-brand">Chọn file .xlsx</span>
                <span className="text-muted">Dùng đúng file mẫu đã tải ở trên.</span>
              </>
            )}
          </span>
        </label>
      </Field>

      <div className="flex justify-end">
        <Button type="submit" icon={Upload} loading={pending}>
          Tải lên và xem trước
        </Button>
      </div>
    </form>
  );
}

/** [VI] Lời báo lỗi của nút nhập/hủy. / [EN] Commit/undo failure notice. */
function BatchFailureNotice({ state }: { state: ImportBatchState }) {
  if (!state.failure) return null;
  const notice = noticeForBatchFailure(state.failure, state.rowNo);
  return (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Nút "Xác nhận nhập" kèm hộp hỏi lại. `ready` = không có dòng lỗi.
 * [EN] The "Confirm import" button with a confirmation dialog. `ready` = no failing rows.
 * @req I.2
 */
export function CommitImportButton({
  batchId,
  summary,
  ready,
}: {
  batchId: string;
  /** [VI] Ví dụ "12 tạo mới · 3 bỏ qua". / [EN] E.g. "12 tạo mới · 3 bỏ qua". */
  summary: string;
  ready: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ImportBatchState, FormData>(
    commitImportAction,
    {
      attempt: 0,
    },
  );
  const [, startTransition] = useTransition();
  return (
    <div className="space-y-3">
      <BatchFailureNotice state={state} />
      <Button
        type="button"
        icon={CheckCheck}
        disabled={!ready}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        Xác nhận nhập
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Nhập dữ liệu vào hệ thống?"
        consequence={`Kết quả: ${summary}. Có thể hủy cả lô trong 7 ngày nếu dữ liệu chưa được dùng.`}
        confirmLabel="Nhập ngay"
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("batchId", batchId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Nút "Hủy lô" kèm hộp hỏi lại. / [EN] The "Undo batch" button with a confirmation dialog.
 * @req I.2
 */
export function UndoImportButton({ batchId, code }: { batchId: string; code: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ImportBatchState, FormData>(
    undoImportAction,
    {
      attempt: 0,
    },
  );
  const [, startTransition] = useTransition();
  return (
    <div className="space-y-3">
      <BatchFailureNotice state={state} />
      <Button
        type="button"
        variant="secondary"
        icon={Undo2}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        Hủy lô
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Hủy lô ${code}?`}
        consequence="Bản ghi lô này tạo ra sẽ bị xóa, bản ghi được cập nhật trả về như cũ. Nếu có bản ghi đã được dùng (đã đăng nhập, xếp lớp, điểm danh, đóng tiền) thì không hủy gì cả."
        confirmLabel="Hủy lô"
        danger
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("batchId", batchId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}
