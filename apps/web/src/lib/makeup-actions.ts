/**
 * [VI] Server action của trang "Học bù" và "Quy định học vụ" (mục R, G2-20): xếp học bù vào một buổi gợi ý, hủy lượt
 *      bù, giữ lượt bù sau khi buổi đích bị dời, Chủ TT lưu quy định học vụ. Mọi kiểm tra thật (quyền, số buổi bù, chỗ
 *      trống, đúng bài) nằm trong module academic; ở đây chỉ đọc form, gọi service, xong thì về trang kèm `xong=...`.
 *      Lỗi hệ thống chỉ ghi thông điệp lỗi, không ghi dữ liệu người dùng nhập.
 * [EN] Server actions of the "Make-ups" and "Academic policy" pages (section R, G2-20): book a make-up into a suggested
 *      session, cancel a booking, keep a booking after its target moved, the owner saves the academic policy. Every
 *      real check (permission, allowance, seats, same lesson) lives in the academic module; this file reads the form,
 *      calls the service, then returns with `xong=...`. System errors log only the error message, never user input.
 * @req R, 3E
 */
"use server";
import {
  academicRuntime,
  bookMakeup,
  cancelMakeup,
  keepMakeup,
  updateAcademicPolicy,
  type MakeupActionResult,
} from "@ttt/domain/academic";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ACADEMIC_POLICY_PAGE,
  makeupsHref,
  MAKEUPS_PAGE,
  policyFieldError,
  type MakeupFailureKey,
} from "./makeup-messages";
import { TIMETABLE_PAGE } from "./schedule-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái nút học bù. / [EN] Make-up button state. */
export interface MakeupActionState {
  attempt: number;
  failure?: MakeupFailureKey;
}

/** [VI] Trạng thái form quy định. / [EN] Policy form state. */
export interface PolicyFormState {
  attempt: number;
  failure?: "invalid" | "forbidden" | "unavailable";
  errors?: Record<string, string>;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Chạy một thao tác học bù rồi về trang. / [EN] Runs a make-up action then returns to the page. */
async function runMakeup(
  previous: MakeupActionState,
  label: string,
  work: () => Promise<MakeupActionResult>,
  done: string,
): Promise<MakeupActionState> {
  const attempt = previous.attempt + 1;
  let result: MakeupActionResult;
  try {
    result = await work();
  } catch (error) {
    console.error(
      `[web] makeup ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return { attempt, failure: result.reason };
  revalidatePath(MAKEUPS_PAGE);
  revalidatePath(TIMETABLE_PAGE, "layout");
  redirect(makeupsHref(done));
}

/**
 * [VI] Xếp học bù vào buổi gợi ý. / [EN] Books a make-up into a suggested session.
 * @req R
 */
export async function bookMakeupAction(
  previous: MakeupActionState,
  form: FormData,
): Promise<MakeupActionState> {
  const session = await requireSession();
  return runMakeup(
    previous,
    "book",
    () =>
      bookMakeup(academicRuntime(), session, {
        studentId: field(form, "studentId"),
        absentSessionId: field(form, "absentSessionId"),
        targetSessionId: field(form, "targetSessionId"),
      }),
    "xep",
  );
}

/**
 * [VI] Hủy một lượt bù chưa diễn ra. / [EN] Cancels a make-up that has not started.
 * @req R
 */
export async function cancelMakeupAction(
  previous: MakeupActionState,
  form: FormData,
): Promise<MakeupActionState> {
  const session = await requireSession();
  return runMakeup(
    previous,
    "cancel",
    () => cancelMakeup(academicRuntime(), session, { bookingId: field(form, "bookingId") }),
    "huy",
  );
}

/**
 * [VI] Giữ lượt bù sau khi buổi đích bị dời. / [EN] Keeps a booking after its target moved.
 * @req R
 */
export async function keepMakeupAction(
  previous: MakeupActionState,
  form: FormData,
): Promise<MakeupActionState> {
  const session = await requireSession();
  return runMakeup(
    previous,
    "keep",
    () => keepMakeup(academicRuntime(), session, { bookingId: field(form, "bookingId") }),
    "giu",
  );
}

/**
 * [VI] Chủ TT lưu quy định học vụ. / [EN] The owner saves the academic policy.
 * @req R
 */
export async function saveAcademicPolicyAction(
  previous: PolicyFormState,
  form: FormData,
): Promise<PolicyFormState> {
  const session = await requireSession();
  const attempt = previous.attempt + 1;
  let result: Awaited<ReturnType<typeof updateAcademicPolicy>>;
  try {
    result = await updateAcademicPolicy(academicRuntime(), session, {
      makeupMaxPerCourse: field(form, "makeupMaxPerCourse"),
      makeupForUnexcused: field(form, "makeupForUnexcused") === "1",
      reservationMaxMonths: field(form, "reservationMaxMonths"),
      cancellationFeePercent: field(form, "cancellationFeePercent"),
      reservationExpiry: field(form, "reservationExpiry"),
    });
  } catch (error) {
    console.error(
      "[web] academic policy failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) {
    if (result.reason === "forbidden") return { attempt, failure: "forbidden" };
    return {
      attempt,
      failure: "invalid",
      errors: Object.fromEntries(
        Object.entries(result.errors).map(([key, issue]) => [key, policyFieldError(key, issue)]),
      ),
    };
  }
  revalidatePath(ACADEMIC_POLICY_PAGE);
  revalidatePath(MAKEUPS_PAGE);
  redirect(`${ACADEMIC_POLICY_PAGE}?xong=quy-dinh`);
}
