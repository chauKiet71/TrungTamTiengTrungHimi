/**
 * [VI] Server action của phần học vụ (mục R, G2-21): chuyển lớp, bảo lưu, quay lại sau bảo lưu, nghỉ học kèm đề xuất
 *      hoàn phí, Chủ TT duyệt/từ chối hoàn, Giáo vụ ghi nhận đã chi. Mọi kiểm tra thật (quyền, chỗ trống, số tháng, số
 *      tiền, số dư) nằm trong module academic và tuition; ở đây chỉ đọc form, gọi service, xong thì về bàn học vụ kèm
 *      `xong=...`. Lỗi hệ thống chỉ ghi thông điệp lỗi, không ghi dữ liệu người dùng nhập.
 * [EN] Server actions for academic moves (section R, G2-21): transfer, reserve, resume, withdraw with a refund
 *      proposal, owners approve/reject refunds, staff record payouts. Every real check (permission, seats, months,
 *      amounts, balance) lives in the academic and tuition modules; this file reads the form, calls the service, then
 *      returns to the desk with `xong=...`. System errors log only the error message, never user input.
 * @req R
 */
"use server";
import {
  academicRuntime,
  reserveEnrollment,
  resumeReservation,
  transferStudent,
  withdrawEnrollment,
  type MoveFail,
} from "@ttt/domain/academic";
import { decideRefund, payRefund, tuitionRuntime } from "@ttt/domain/tuition";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ACADEMIC_DESK_PAGE,
  deskHref,
  refundSlipHref,
  type MoveFailureKey,
  type RefundFailureKey,
} from "./academic-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái form học vụ. / [EN] Academic form state. */
export interface MoveFormState {
  attempt: number;
  failure?: MoveFailureKey;
}

/** [VI] Trạng thái nút hoàn phí. / [EN] Refund button state. */
export interface RefundActionState {
  attempt: number;
  failure?: RefundFailureKey;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Chạy một thao tác học vụ rồi về bàn học vụ. / [EN] Runs a move then returns to the desk. */
async function runMove(
  previous: MoveFormState,
  label: string,
  work: () => Promise<{ ok: true } | MoveFail>,
  done: string | ((result: { ok: true }) => string),
): Promise<MoveFormState> {
  const attempt = previous.attempt + 1;
  let result: { ok: true } | MoveFail;
  try {
    result = await work();
  } catch (error) {
    console.error(
      `[web] academic ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return { attempt, failure: result.reason };
  revalidatePath(ACADEMIC_DESK_PAGE, "layout");
  revalidatePath("/quan-tri/lop-hoc", "layout");
  revalidatePath("/quan-tri/hoc-phi", "layout");
  redirect(deskHref(typeof done === "string" ? done : done(result)));
}

/**
 * [VI] Chuyển lớp. / [EN] Transfers a student.
 * @req R
 */
export async function transferAction(
  previous: MoveFormState,
  form: FormData,
): Promise<MoveFormState> {
  const session = await requireSession();
  return runMove(
    previous,
    "transfer",
    () =>
      transferStudent(academicRuntime(), session, {
        enrollmentId: field(form, "enrollmentId"),
        toClassId: field(form, "toClassId"),
      }),
    "chuyen-lop",
  );
}

/**
 * [VI] Bảo lưu cho học viên. / [EN] Puts the student on reservation.
 * @req R
 */
export async function reserveAction(
  previous: MoveFormState,
  form: FormData,
): Promise<MoveFormState> {
  const session = await requireSession();
  return runMove(
    previous,
    "reserve",
    () =>
      reserveEnrollment(academicRuntime(), session, {
        enrollmentId: field(form, "enrollmentId"),
        months: field(form, "months"),
      }),
    "bao-luu",
  );
}

/**
 * [VI] Cho HV quay lại sau bảo lưu. / [EN] Resumes after a reservation.
 * @req R
 */
export async function resumeAction(
  previous: MoveFormState,
  form: FormData,
): Promise<MoveFormState> {
  const session = await requireSession();
  return runMove(
    previous,
    "resume",
    () =>
      resumeReservation(academicRuntime(), session, {
        reservationId: field(form, "reservationId"),
        classId: field(form, "classId"),
      }),
    "quay-lai",
  );
}

/**
 * [VI] Cho HV nghỉ học (kèm đề xuất hoàn nếu có tiền chưa học). / [EN] Withdraws (with a refund proposal if any).
 * @req R
 */
export async function withdrawAction(
  previous: MoveFormState,
  form: FormData,
): Promise<MoveFormState> {
  const session = await requireSession();
  let proposed = false;
  return runMove(
    previous,
    "withdraw",
    async () => {
      const result = await withdrawEnrollment(academicRuntime(), session, {
        enrollmentId: field(form, "enrollmentId"),
        amount: field(form, "amount"),
      });
      if (result.ok) proposed = result.refundProposed;
      return result;
    },
    () => (proposed ? "nghi-hoc" : "nghi-hoc-giu"),
  );
}

/**
 * [VI] Chạy một thao tác hoàn phí rồi về bàn học vụ (hoặc trang `target`). / [EN] Runs a refund action then returns to
 *      the desk (or the `target` page).
 */
async function runRefund(
  previous: RefundActionState,
  label: string,
  work: () => Promise<{ ok: true } | { ok: false; reason: RefundFailureKey }>,
  done: string,
  target?: string,
): Promise<RefundActionState> {
  const attempt = previous.attempt + 1;
  let result: { ok: true } | { ok: false; reason: RefundFailureKey };
  try {
    result = await work();
  } catch (error) {
    console.error(
      `[web] refund ${label} failed`,
      error instanceof Error ? error.message : "unknown",
    );
    return { attempt, failure: "unavailable" };
  }
  if (!result.ok) return { attempt, failure: result.reason };
  revalidatePath(ACADEMIC_DESK_PAGE, "layout");
  redirect(target ?? deskHref(done));
}

/**
 * [VI] Chủ TT duyệt hoặc từ chối hoàn phí. / [EN] An owner approves or rejects a refund.
 * @req R
 */
export async function decideRefundAction(
  previous: RefundActionState,
  form: FormData,
): Promise<RefundActionState> {
  const session = await requireSession();
  const approve = field(form, "decision") === "approve";
  return runRefund(
    previous,
    "decide",
    () => decideRefund(tuitionRuntime(), session, { refundId: field(form, "refundId"), approve }),
    approve ? "duyet-hoan" : "tu-choi-hoan",
  );
}

/**
 * [VI] Giáo vụ ghi nhận đã chi tiền hoàn. / [EN] Staff record a refund payout.
 * @req R
 */
export async function payRefundAction(
  previous: RefundActionState,
  form: FormData,
): Promise<RefundActionState> {
  const session = await requireSession();
  const refundId = field(form, "refundId");
  return runRefund(
    previous,
    "pay",
    () => payRefund(tuitionRuntime(), session, { refundId }),
    "da-chi",
    `${refundSlipHref(refundId)}?xong=da-chi`,
  );
}
