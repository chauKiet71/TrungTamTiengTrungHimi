/**
 * [VI] Server action của trang "Nhập dữ liệu từ Excel" (mục I.2, G2-22): tải file lên (xong thì sang trang xem trước),
 *      xác nhận nhập, hủy lô. Mọi kiểm tra thật (quyền, đúng mẫu, lỗi từng dòng, dữ liệu đã phát sinh) nằm trong module
 *      imports; ở đây chỉ đọc form, gọi service rồi chuyển trang kèm `xong=...`. Lỗi hệ thống chỉ ghi thông điệp lỗi,
 *      không ghi dữ liệu trong file.
 * [EN] Server actions of the "Import from Excel" page (section I.2, G2-22): upload (then go to the preview), commit,
 *      undo. Every real check (permission, template, per-row errors, dependent data) lives in the imports module; this
 *      file reads the form, calls the service, then redirects with `xong=...`. System errors log only the error message,
 *      never file contents.
 * @req I.2
 */
"use server";
import { commitImport, importsRuntime, undoImport, uploadImport } from "@ttt/domain/imports";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  importHref,
  IMPORTS_PAGE,
  type BatchFailureKey,
  type UploadFailureKey,
} from "./import-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái form tải lên. / [EN] Upload form state. */
export interface ImportUploadState {
  attempt: number;
  failure?: UploadFailureKey;
  missing?: string[];
}

/** [VI] Trạng thái nút nhập/hủy lô. / [EN] Commit/undo button state. */
export interface ImportBatchState {
  attempt: number;
  failure?: BatchFailureKey;
  rowNo?: number | null;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] import ${label} failed`, error instanceof Error ? error.message : "unknown");
}

/**
 * [VI] Tải file Excel lên, xong thì mở trang xem trước của lô. / [EN] Uploads an Excel file, then opens the preview.
 * @req I.2
 */
export async function uploadImportAction(
  previous: ImportUploadState,
  form: FormData,
): Promise<ImportUploadState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const file = form.get("file");
  let batchId: string;
  try {
    const result = await uploadImport(importsRuntime(), session, {
      kind: field(form, "kind"),
      duplicateMode: field(form, "duplicateMode"),
      fileName: file instanceof File ? file.name : "",
      bytes:
        file instanceof File && file.size > 0
          ? new Uint8Array(await file.arrayBuffer())
          : new Uint8Array(),
    });
    if (!result.ok) {
      return result.reason === "wrong_template"
        ? { attempt, failure: result.reason, missing: result.missing }
        : { attempt, failure: result.reason };
    }
    batchId = result.batchId;
  } catch (error) {
    logFailure("upload", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(IMPORTS_PAGE);
  redirect(importHref(batchId));
}

/**
 * [VI] Xác nhận nhập lô đang xem trước. / [EN] Commits the previewed batch.
 * @req I.2
 */
export async function commitImportAction(
  previous: ImportBatchState,
  form: FormData,
): Promise<ImportBatchState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const batchId = field(form, "batchId");
  try {
    const result = await commitImport(importsRuntime(), session, batchId);
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("commit", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(IMPORTS_PAGE, "layout");
  redirect(importHref(batchId, "da-nhap"));
}

/**
 * [VI] Hủy một lô đã nhập (trong 7 ngày). / [EN] Undoes a committed batch (within 7 days).
 * @req I.2
 */
export async function undoImportAction(
  previous: ImportBatchState,
  form: FormData,
): Promise<ImportBatchState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const batchId = field(form, "batchId");
  try {
    const result = await undoImport(importsRuntime(), session, batchId);
    if (!result.ok) {
      return result.reason === "in_use"
        ? { attempt, failure: "in_use", rowNo: result.rowNo }
        : { attempt, failure: result.reason };
    }
  } catch (error) {
    logFailure("undo", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(IMPORTS_PAGE, "layout");
  redirect(importHref(batchId, "da-huy"));
}
