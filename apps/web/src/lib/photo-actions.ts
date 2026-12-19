/**
 * [VI] Server action cho ảnh đại diện (6.1, G2-09): gửi ảnh của mình, gỡ ảnh, duyệt/từ chối (Chủ TT, Giáo vụ). Mọi
 *      kiểm tra thật nằm trong module accounts; ở đây đọc form, gọi service rồi về trang kèm `anh=...`.
 * [EN] Avatar server actions (6.1, G2-09): submit one's photo, remove it, approve/reject (owners, staff). Every real
 *      check lives in the accounts module; this file reads the form, calls the service and returns with `anh=...`.
 * @req 6.1, 7
 */
"use server";
import { photoRuntime, removeMyPhoto, reviewPhoto, submitPhoto } from "@ttt/domain/accounts";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ME_PAGE, PHOTO_REVIEW_PAGE, type PhotoFailureReason } from "./photo-messages";
import { clientIp } from "./request-info";
import { requireSession } from "./session";

/** [VI] Trạng thái form ảnh. / [EN] Photo form state. */
export interface PhotoFormState {
  attempt: number;
  failure?: PhotoFailureReason;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] photo ${label} failed`, error instanceof Error ? error.message : "unknown");
}

/**
 * [VI] Gửi ảnh đại diện mới của mình. / [EN] Submits one's new avatar.
 * @req 6.1, 9
 */
export async function submitPhotoAction(
  previous: PhotoFormState,
  form: FormData,
): Promise<PhotoFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const file = form.get("photo");
  let done: string;
  try {
    const result = await submitPhoto(photoRuntime(), session, {
      file: file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null,
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) return { attempt, failure: result.reason };
    done = result.status === "APPROVED" ? "da-doi" : "cho-duyet";
  } catch (error) {
    logFailure("submit", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath("/", "layout");
  redirect(`${ME_PAGE}?anh=${done}`);
}

/**
 * [VI] Gỡ ảnh của mình (và hủy ảnh đang chờ). / [EN] Removes one's photo (and withdraws a pending one).
 * @req 6.1
 */
export async function removePhotoAction(previous: PhotoFormState): Promise<PhotoFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  try {
    const result = await removeMyPhoto(photoRuntime(), session, {
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("remove", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath("/", "layout");
  redirect(`${ME_PAGE}?anh=da-go`);
}

/**
 * [VI] Duyệt hoặc từ chối một ảnh chờ. / [EN] Approves or rejects a pending photo.
 * @req 6.1, 7
 */
export async function reviewPhotoAction(
  previous: PhotoFormState,
  form: FormData,
): Promise<PhotoFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const decision = field(form, "decision") === "reject" ? "reject" : "approve";
  try {
    const result = await reviewPhoto(photoRuntime(), session, {
      photoId: field(form, "photoId"),
      decision,
      reason: field(form, "reason"),
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("review", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath("/", "layout");
  redirect(`${PHOTO_REVIEW_PAGE}?anh=${decision === "approve" ? "da-duyet" : "tu-choi"}`);
}
