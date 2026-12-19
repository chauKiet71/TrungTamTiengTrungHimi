/**
 * [VI] Server action cho màn hình hồ sơ GV (3C, G2-02): sửa hồ sơ, đổi trạng thái, thêm/xóa bằng cấp, lưu hợp đồng,
 *      đặt mức lương, mở file (link tạm 5 phút, ghi audit), tạo hồ sơ cho tài khoản GV cũ. Mọi kiểm tra thật (quyền,
 *      dữ liệu, file) nằm trong module teachers; ở đây chỉ đọc form, gọi service rồi về trang hồ sơ kèm `xong=...` để
 *      hiện lời báo.
 * [EN] Server actions for the teacher profile screens (3C, G2-02): edit the profile, change status, add/remove
 *      qualifications, save contracts, set pay, open files (5-minute links, audited), add a profile to an old teacher
 *      account. Every real check (permission, data, file) lives in the teachers module; this file reads the form, calls
 *      the service, then returns to the profile with `xong=...` for the success notice.
 * @req 3C, 9
 */
"use server";
import {
  addContract,
  addQualification,
  attachTeacherProfile,
  changeTeacherStatus,
  contractFileLink,
  qualificationFileLink,
  removeQualification,
  setPayRate,
  teachersRuntime,
  updateTeacherProfile,
} from "@ttt/domain/teachers";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp } from "./request-info";
import { requireSession } from "./session";
import { TEACHERS_PAGE, type TeacherFailure } from "./teacher-messages";

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Đọc file tải lên thành byte. / [EN] Reads an uploaded file into bytes. */
async function fileBytes(form: FormData, name: string): Promise<Uint8Array | null> {
  const value = form.get(name);
  return value instanceof File && value.size > 0 ? new Uint8Array(await value.arrayBuffer()) : null;
}

/** [VI] Trạng thái chung của form GV. / [EN] Shared teacher form state. */
export interface TeacherFormState {
  attempt: number;
  failure?: TeacherFailure;
}

type Outcome = { ok: true } | ({ ok: false } & TeacherFailure);

/**
 * [VI] Chạy một thao tác: lỗi hệ thống thành "unavailable" (không ghi dữ liệu người dùng vào log), xong thì về trang hồ
 *      sơ với lời báo.
 * [EN] Runs one action: system errors become "unavailable" (no user data in the log); on success, back to the profile
 *      with a notice.
 */
async function runTeacherAction(
  previous: TeacherFormState,
  label: string,
  teacherId: string,
  work: () => Promise<Outcome>,
  done: string | ((teacherId: string) => string),
): Promise<TeacherFormState> {
  const attempt = previous.attempt + 1;
  let result: Outcome;
  try {
    result = await work();
  } catch (error) {
    console.error(
      `[web] teacher ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: { reason: "unavailable" } };
  }
  if (!result.ok) {
    const failure: TeacherFailure =
      result.reason === "invalid"
        ? { reason: "invalid", errors: result.errors }
        : { reason: result.reason };
    return { attempt, failure };
  }
  revalidatePath(TEACHERS_PAGE);
  redirect(
    typeof done === "string" ? `${TEACHERS_PAGE}/${teacherId}?xong=${done}` : done(teacherId),
  );
}

/**
 * [VI] Lưu hồ sơ GV. / [EN] Saves the teacher profile.
 * @req 3C
 */
export async function updateTeacherAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const ipAddress = clientIp(await headers());
  return runTeacherAction(
    previous,
    "update",
    teacherId,
    () =>
      updateTeacherProfile(teachersRuntime(), session, {
        teacherId,
        profile: {
          fullName: field(form, "fullName"),
          phone: field(form, "phone"),
          email: field(form, "email"),
          specialization: field(form, "specialization"),
          startedOn: field(form, "startedOn"),
        },
        ipAddress,
      }),
    "ho-so",
  );
}

/**
 * [VI] GV nghỉ việc hoặc quay lại. / [EN] A teacher leaves or comes back.
 * @req 3C, 5
 */
export async function changeTeacherStatusAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const to = field(form, "to");
  const ipAddress = clientIp(await headers());
  return runTeacherAction(
    previous,
    "status",
    teacherId,
    () => changeTeacherStatus(teachersRuntime(), session, { teacherId, to, ipAddress }),
    to === "LEFT" ? "nghi-viec" : "quay-lai",
  );
}

/**
 * [VI] Thêm bằng cấp (scan tùy chọn). / [EN] Adds a qualification (optional scan).
 * @req 3C, 9
 */
export async function addQualificationAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const ipAddress = clientIp(await headers());
  const file = await fileBytes(form, "file");
  return runTeacherAction(
    previous,
    "qualification",
    teacherId,
    () =>
      addQualification(teachersRuntime(), session, {
        teacherId,
        qualification: {
          kind: field(form, "kind"),
          title: field(form, "title"),
          level: field(form, "level"),
          issuer: field(form, "issuer"),
          issuedOn: field(form, "issuedOn"),
          expiresOn: field(form, "expiresOn"),
        },
        file,
        ipAddress,
      }),
    "bang-cap",
  );
}

/**
 * [VI] Xóa một bằng cấp nhập nhầm. / [EN] Removes a mistyped qualification.
 * @req 3C
 */
export async function removeQualificationAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const ipAddress = clientIp(await headers());
  return runTeacherAction(
    previous,
    "qualification remove",
    teacherId,
    () =>
      removeQualification(teachersRuntime(), session, {
        teacherId,
        qualificationId: field(form, "qualificationId"),
        ipAddress,
      }),
    "xoa-bang-cap",
  );
}

/**
 * [VI] Lưu bản hợp đồng (chỉ Chủ TT). / [EN] Saves a contract copy (owners only).
 * @req 3C, 1, 9
 */
export async function addContractAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const ipAddress = clientIp(await headers());
  const file = await fileBytes(form, "file");
  return runTeacherAction(
    previous,
    "contract",
    teacherId,
    () =>
      addContract(teachersRuntime(), session, {
        teacherId,
        contract: {
          kind: field(form, "kind"),
          startsOn: field(form, "startsOn"),
          endsOn: field(form, "endsOn"),
          nonSolicitation: field(form, "nonSolicitation") === "1",
          note: field(form, "note"),
        },
        file,
        ipAddress,
      }),
    "hop-dong",
  );
}

/**
 * [VI] Đặt mức lương (chỉ Chủ TT). / [EN] Sets the pay rate (owners only).
 * @req 3C
 */
export async function setPayRateAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const teacherId = field(form, "teacherId");
  const ipAddress = clientIp(await headers());
  return runTeacherAction(
    previous,
    "pay",
    teacherId,
    () =>
      setPayRate(teachersRuntime(), session, {
        teacherId,
        rate: {
          unit: field(form, "unit"),
          amount: field(form, "amount"),
          effectiveFrom: field(form, "effectiveFrom"),
          note: field(form, "note"),
        },
        ipAddress,
      }),
    "luong",
  );
}

/**
 * [VI] Tạo hồ sơ cho một tài khoản GV chưa có hồ sơ, rồi mở hồ sơ mới. / [EN] Adds a profile to a teacher account that
 *      has none, then opens the new profile.
 * @req 3C
 */
export async function attachTeacherAction(
  previous: TeacherFormState,
  form: FormData,
): Promise<TeacherFormState> {
  const session = await requireSession();
  const ipAddress = clientIp(await headers());
  let teacherId = "";
  return runTeacherAction(
    previous,
    "attach",
    "",
    async () => {
      const result = await attachTeacherProfile(teachersRuntime(), session, {
        userId: field(form, "userId"),
        ipAddress,
      });
      if (result.ok) teacherId = result.teacherId;
      return result.ok ? { ok: true } : result;
    },
    () => `${TEACHERS_PAGE}/${teacherId}?xong=tao-ho-so`,
  );
}

/** [VI] Kết quả mở file. / [EN] File opening outcome. */
export type OpenFileResult = { ok: true; url: string } | { ok: false };

/**
 * [VI] Link tạm 5 phút tới file hợp đồng hoặc scan bằng cấp. Module teachers kiểm quyền và ghi audit.
 * [EN] A 5-minute link to a contract file or qualification scan. The teachers module checks access and audits.
 * @req 3C, 9
 */
export async function openTeacherFileAction(input: unknown): Promise<OpenFileResult> {
  if (typeof input !== "object" || input === null) return { ok: false };
  const { teacherId, documentId, kind } = input as Record<string, unknown>;
  if (typeof teacherId !== "string" || typeof documentId !== "string") return { ok: false };
  const session = await requireSession();
  try {
    const deps = teachersRuntime();
    const result =
      kind === "contract"
        ? await contractFileLink(deps, session, { teacherId, contractId: documentId })
        : await qualificationFileLink(deps, session, { teacherId, qualificationId: documentId });
    return result.ok ? { ok: true, url: result.url } : { ok: false };
  } catch (error) {
    console.error("[web] teacher file failed", error instanceof Error ? error.message : "unknown");
    return { ok: false };
  }
}
