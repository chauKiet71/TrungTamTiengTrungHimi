/**
 * [VI] Server action cho tài liệu học tập (3H, G2-08): tải lên, xóa, xin link tạm 5 phút để mở file. Mọi kiểm tra thật
 *      (quyền, lớp còn mở, loại file, che liên lạc) nằm trong module materials; ở đây chỉ đọc form, gọi service rồi về
 *      trang tài liệu của lớp kèm `xong=...`.
 * [EN] Server actions for learning materials (3H, G2-08): upload, delete, and ask for a 5-minute link to open a file.
 *      Every real check (access, open class, file type, contact masking) lives in the materials module; this file
 *      reads the form, calls the service, then returns to the class materials page with `xong=...`.
 * @req 3H, 9
 */
"use server";
import {
  deleteMaterial,
  materialLink,
  materialsRuntime,
  uploadMaterial,
} from "@ttt/domain/materials";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  classMaterialsHref,
  MATERIALS_PAGE,
  type MaterialFailureReason,
} from "./material-messages";
import { clientIp } from "./request-info";
import { requireSession } from "./session";

/** [VI] Trạng thái form tải lên. / [EN] Upload form state. */
export interface MaterialFormState {
  attempt: number;
  failure?: MaterialFailureReason;
  errors?: Partial<Record<"title" | "description", "required" | "too_long">>;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(
    `[web] material ${label} failed`,
    error instanceof Error ? error.message : "unknown",
  );
}

/**
 * [VI] Tải một tài liệu lên lớp rồi về trang tài liệu của lớp. / [EN] Uploads a material, back to the class page.
 * @req 3H, 6.1, 9
 */
export async function uploadMaterialAction(
  previous: MaterialFormState,
  form: FormData,
): Promise<MaterialFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const classId = field(form, "classId");
  const file = form.get("file");
  let done: string;
  try {
    const result = await uploadMaterial(materialsRuntime(), session, {
      classId,
      title: field(form, "title"),
      description: field(form, "description"),
      fileName: file instanceof File ? file.name : "",
      file: file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null,
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) {
      return result.errors
        ? { attempt, failure: result.reason, errors: result.errors }
        : { attempt, failure: result.reason };
    }
    done = result.masked ? "tai-len-che" : "tai-len";
  } catch (error) {
    logFailure("upload", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(MATERIALS_PAGE, "layout");
  redirect(classMaterialsHref(classId, done));
}

/**
 * [VI] Xóa một tài liệu rồi về trang tài liệu của lớp. / [EN] Deletes a material, back to the class page.
 * @req 3H
 */
export async function deleteMaterialAction(
  previous: MaterialFormState,
  form: FormData,
): Promise<MaterialFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  let classId: string;
  try {
    const result = await deleteMaterial(materialsRuntime(), session, {
      materialId: field(form, "materialId"),
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) return { attempt, failure: result.reason };
    classId = result.classId;
  } catch (error) {
    logFailure("delete", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(MATERIALS_PAGE, "layout");
  redirect(classMaterialsHref(classId, "xoa"));
}

/** [VI] Kết quả xin link mở file. / [EN] File link outcome. */
export type OpenMaterialResult = { ok: true; url: string } | { ok: false };

/**
 * [VI] Link tạm 5 phút tới một tài liệu, chỉ khi người xem còn là thành viên lớp. / [EN] A 5-minute link to a
 *      material, only while the viewer is still a class member.
 * @req 3H, 9
 */
export async function openMaterialAction(materialId: unknown): Promise<OpenMaterialResult> {
  if (typeof materialId !== "string") return { ok: false };
  const session = await requireSession();
  try {
    const result = await materialLink(materialsRuntime(), session, materialId);
    return result.ok ? { ok: true, url: result.url } : { ok: false };
  } catch (error) {
    logFailure("link", error);
    return { ok: false };
  }
}
