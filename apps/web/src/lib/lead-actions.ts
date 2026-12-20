/**
 * [VI] Server action của trang Tuyển sinh (mục Q, G2B-01, G2B-02): thêm/sửa lead (trùng SĐT/email thì trả cảnh báo,
 *      bấm "Vẫn lưu" gửi `allowDuplicate`), đổi trạng thái, đặt và đóng lịch hẹn, ghi kết quả test xếp lớp, gắn/bỏ học
 *      thử và nhận xét học thử của GV. Mọi kiểm tra thật (quyền, dữ liệu, trạng thái) nằm trong module leads;
 *      ở đây chỉ đọc form, gọi service rồi chuyển trang kèm `xong=...`. Lỗi hệ thống chỉ ghi thông điệp lỗi, không ghi
 *      họ tên, SĐT hay ghi chú.
 * [EN] Server actions of the Enrolment pages (section Q, G2B-01): create/edit a lead (a duplicate phone/email returns
 *      a warning; "Save anyway" sends `allowDuplicate`), change the status, book and close appointments, record
 *      placement test results, attach/remove trial lessons and the teacher's trial review. Every real check
 *      (permission, data, status)
 *      lives in the leads module; this file reads the form, calls the service, then redirects with `xong=...`. System
 *      errors log only the error message, never names, phones or notes.
 * @req Q
 */
"use server";
import { classesRuntime } from "@ttt/domain/classes";
import {
  admitFromWaitlist,
  bookAppointment,
  bookTrial,
  cancelTrial,
  changeLeadStatus,
  closeAppointment,
  convertLead,
  createLead,
  leadsRuntime,
  leaveWaitlist,
  recordPlacementTest,
  reviewTrial,
  updateLead,
  waitlistLead,
  waitlistStudentForClass,
  type EnrolPlacement,
  type AppointmentFieldIssue,
  type AppointmentInput,
  type LeadFieldIssue,
  type LeadInput,
  type PlacementFieldIssue,
  type PlacementInput,
  type TrialReviewInput,
  type TrialReviewIssue,
} from "@ttt/domain/leads";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  leadHref,
  LEADS_PAGE,
  type AppointmentCloseFailureKey,
  type AppointmentFailureKey,
  type LeadSaveFailureKey,
  type LeadStatusFailureKey,
  type PlacementFailureKey,
  type ConvertFailureKey,
  type TrialFailureKey,
  type TrialReviewFailureKey,
  type WaitlistFailureKey,
} from "./lead-messages";
import type { CreateAccountFailure } from "./account-messages";
import { studentsDeps } from "./runtime";
import { requireSession } from "./session";

/** [VI] Trạng thái form lead. / [EN] Lead form state. */
export interface LeadFormState {
  attempt: number;
  failure?: LeadSaveFailureKey;
  errors?: Partial<Record<keyof LeadInput, LeadFieldIssue>>;
  duplicate?: { id: string; code: string; fullName: string };
}

/** [VI] Trạng thái form đổi trạng thái. / [EN] Status form state. */
export interface LeadStatusState {
  attempt: number;
  failure?: LeadStatusFailureKey;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] lead ${label} failed`, error instanceof Error ? error.message : "unknown");
}

const inputOf = (form: FormData): LeadInput => ({
  fullName: field(form, "fullName"),
  phone: field(form, "phone"),
  email: field(form, "email"),
  birthYear: field(form, "birthYear"),
  source: field(form, "source"),
  need: field(form, "need"),
  preferredTime: field(form, "preferredTime"),
  note: field(form, "note"),
  assigneeId: field(form, "assigneeId"),
  consentMethod: field(form, "consentMethod"),
});

/**
 * [VI] Thêm hoặc sửa lead (có `leadId` là sửa). Xong thì mở trang chi tiết lead.
 * [EN] Creates or edits a lead (`leadId` means edit). Then opens the lead page.
 * @req Q
 */
export async function saveLeadAction(
  previous: LeadFormState,
  form: FormData,
): Promise<LeadFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  const payload = { ...inputOf(form), allowDuplicate: field(form, "allowDuplicate") === "1" };
  let savedId: string;
  try {
    const result = leadId
      ? await updateLead(leadsRuntime(), session, leadId, payload)
      : await createLead(leadsRuntime(), session, payload);
    if (!result.ok) {
      if (result.reason === "invalid")
        return { attempt, failure: "invalid", errors: result.errors };
      if (result.reason === "duplicate") {
        return { attempt, failure: "duplicate", duplicate: result.duplicate };
      }
      return { attempt, failure: result.reason };
    }
    savedId = result.leadId;
  } catch (error) {
    logFailure("save", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(leadHref(savedId, leadId ? "da-luu" : "da-them"));
}

/**
 * [VI] Đổi trạng thái lead (ghi lần liên hệ cuối). / [EN] Changes a lead's status (records the last contact).
 * @req Q
 */
export async function changeLeadStatusAction(
  previous: LeadStatusState,
  form: FormData,
): Promise<LeadStatusState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  try {
    const result = await changeLeadStatus(leadsRuntime(), session, leadId, {
      status: field(form, "status"),
      lostReason: field(form, "lostReason") || null,
    });
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("status", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(leadHref(leadId, "da-doi"));
}

/** [VI] Trạng thái form đặt lịch hẹn. / [EN] Booking form state. */
export interface AppointmentFormState {
  attempt: number;
  failure?: AppointmentFailureKey;
  errors?: Partial<Record<keyof AppointmentInput, AppointmentFieldIssue>>;
}

/** [VI] Trạng thái nút đóng lịch hẹn. / [EN] Close button state. */
export interface AppointmentCloseState {
  attempt: number;
  failure?: AppointmentCloseFailureKey;
}

/**
 * [VI] Đặt lịch hẹn cho lead (G2B-02). Xong thì về trang lead kèm lời báo (có nói nếu lead đã tự chuyển trạng thái).
 * [EN] Books an appointment (G2B-02). Then returns to the lead page with a notice (saying so if the status moved).
 * @req Q
 */
export async function bookAppointmentAction(
  previous: AppointmentFormState,
  form: FormData,
): Promise<AppointmentFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  let moved = false;
  try {
    const result = await bookAppointment(leadsRuntime(), session, leadId, {
      kind: field(form, "kind"),
      day: field(form, "day"),
      time: field(form, "time"),
      note: field(form, "note"),
      assigneeId: field(form, "assigneeId"),
    });
    if (!result.ok) {
      if (result.reason === "invalid")
        return { attempt, failure: "invalid", errors: result.errors };
      return { attempt, failure: result.reason };
    }
    moved = result.movedTo !== null;
  } catch (error) {
    logFailure("appointment", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(leadHref(leadId, moved ? "da-hen-chuyen" : "da-hen"));
}

/**
 * [VI] Đóng lịch hẹn: "Xong" (ghi lần liên hệ) hoặc "Hủy hẹn" (G2B-02).
 * [EN] Closes an appointment: "Done" (records a contact) or "Cancel" (G2B-02).
 * @req Q
 */
export async function closeAppointmentAction(
  previous: AppointmentCloseState,
  form: FormData,
): Promise<AppointmentCloseState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const outcome = field(form, "result");
  let leadId: string;
  try {
    const result = await closeAppointment(
      leadsRuntime(),
      session,
      field(form, "appointmentId"),
      outcome,
    );
    if (!result.ok) return { attempt, failure: result.reason };
    leadId = result.leadId;
  } catch (error) {
    logFailure("appointment close", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(leadHref(leadId, outcome === "DONE" ? "hen-xong" : "hen-huy"));
}

/** [VI] Trạng thái form ghi kết quả test. / [EN] Placement form state. */
export interface PlacementFormState {
  attempt: number;
  failure?: PlacementFailureKey;
  errors?: Partial<Record<keyof PlacementInput, PlacementFieldIssue>>;
}

/**
 * [VI] Ghi kết quả test xếp lớp (G2B-03). Xong thì về trang lead, phần lớp gợi ý hiện theo kết quả mới.
 * [EN] Records a placement result (G2B-03). Then returns to the lead page, where suggestions follow the new result.
 * @req Q
 */
export async function recordPlacementAction(
  previous: PlacementFormState,
  form: FormData,
): Promise<PlacementFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  let moved = false;
  try {
    const result = await recordPlacementTest(leadsRuntime(), session, leadId, {
      listening: field(form, "listening"),
      speaking: field(form, "speaking"),
      reading: field(form, "reading"),
      writing: field(form, "writing"),
      level: field(form, "level"),
      note: field(form, "note"),
    });
    if (!result.ok) {
      if (result.reason === "invalid")
        return { attempt, failure: "invalid", errors: result.errors };
      return { attempt, failure: result.reason };
    }
    moved = result.movedTo !== null;
  } catch (error) {
    logFailure("placement", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(`${leadHref(leadId, moved ? "da-test-chuyen" : "da-test")}#lop-goi-y`);
}

/** [VI] Trạng thái form gắn/bỏ học thử. / [EN] Trial booking/removal form state. */
export interface TrialFormState {
  attempt: number;
  failure?: TrialFailureKey;
}

/**
 * [VI] Gắn lead vào một buổi học thử (G2B-04). Xong thì về trang lead, phần học thử.
 * [EN] Attaches a lead to a trial session (G2B-04). Then returns to the lead page's trial block.
 * @req Q
 */
export async function bookTrialAction(
  previous: TrialFormState,
  form: FormData,
): Promise<TrialFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  const sessionId = field(form, "sessionId");
  if (!sessionId) return { attempt, failure: "invalid" };
  let moved = false;
  try {
    const result = await bookTrial(leadsRuntime(), session, leadId, sessionId);
    if (!result.ok) return { attempt, failure: result.reason };
    moved = result.movedTo !== null;
  } catch (error) {
    logFailure("trial", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(`${leadHref(leadId, moved ? "hoc-thu-chuyen" : "hoc-thu")}#hoc-thu`);
}

/**
 * [VI] Bỏ buổi học thử chưa có nhận xét (G2B-04). / [EN] Removes a trial without a review (G2B-04).
 * @req Q
 */
export async function cancelTrialAction(
  previous: TrialFormState,
  form: FormData,
): Promise<TrialFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  let leadId: string;
  try {
    const result = await cancelTrial(leadsRuntime(), session, field(form, "trialId"));
    if (!result.ok) return { attempt, failure: result.reason };
    leadId = result.leadId;
  } catch (error) {
    logFailure("trial cancel", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  redirect(`${leadHref(leadId, "bo-hoc-thu")}#hoc-thu`);
}

/** [VI] Trạng thái form nhận xét học thử. / [EN] Trial review form state. */
export interface TrialReviewState {
  attempt: number;
  /** [VI] Mã học thử vừa gửi (để lỗi hiện đúng người). / [EN] The trial just sent (errors go to the right guest). */
  trialId?: string;
  failure?: TrialReviewFailureKey;
  errors?: Partial<Record<keyof TrialReviewInput, TrialReviewIssue>>;
}

/**
 * [VI] GV ghi có đến/không đến và nhận xét học thử (G2B-04). Xong thì về trang điểm danh, phần học thử.
 * [EN] The teacher records attended/absent and a trial comment (G2B-04). Then returns to the attendance page.
 * @req Q
 */
export async function reviewTrialAction(
  previous: TrialReviewState,
  form: FormData,
): Promise<TrialReviewState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const trialId = field(form, "trialId");
  let sessionId: string;
  try {
    const result = await reviewTrial(leadsRuntime(), session, trialId, {
      outcome: field(form, "outcome"),
      comment: field(form, "comment"),
    });
    if (!result.ok) {
      if (result.reason === "invalid")
        return { attempt, trialId, failure: "invalid", errors: result.errors };
      return { attempt, trialId, failure: result.reason };
    }
    sessionId = result.sessionId;
  } catch (error) {
    logFailure("trial review", error);
    return { attempt, trialId, failure: "unavailable" };
  }
  revalidatePath(`/lich-hoc/${sessionId}`, "layout");
  revalidatePath(LEADS_PAGE, "layout");
  redirect(`/lich-hoc/${sessionId}/diem-danh?xong=hoc-thu#hoc-thu`);
}

/** [VI] HV vừa tạo từ lead, hiện cho Giáo vụ một lần. / [EN] The student just created from a lead, shown once. */
export interface EnrolledStudent {
  studentId: string;
  studentCode: string;
  fullName: string;
  username: string;
  temporaryPassword: string;
  pendingConsent: boolean;
  placement: EnrolPlacement;
  className: string | null;
  recruiting: boolean;
  classFailure: string | null;
}

/** [VI] Trạng thái form đăng ký học. / [EN] Enrolment form state. */
export interface ConvertFormState {
  attempt: number;
  failure?: ConvertFailureKey;
  account?: CreateAccountFailure;
  created?: EnrolledStudent;
}

/**
 * [VI] Đăng ký học cho lead trong một thao tác (G2B-05): tạo hồ sơ + tài khoản HV, xếp lớp hoặc vào danh sách chờ.
 *      Trả về mật khẩu tạm để hiện một lần (không chuyển trang).
 * [EN] Enrols a lead in one action (G2B-05): creates the student profile + account, enrols or waitlists. Returns the
 *      temporary password to show once (no redirect).
 * @req Q, 3A
 */
export async function convertLeadAction(
  previous: ConvertFormState,
  form: FormData,
): Promise<ConvertFormState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  try {
    const leads = leadsRuntime();
    const result = await convertLead(
      { leads, students: await studentsDeps(), classes: classesRuntime() },
      session,
      leadId,
      {
        dateOfBirth: field(form, "dateOfBirth"),
        username: field(form, "username"),
        classId: field(form, "classId"),
        guardianName: field(form, "guardianName"),
        guardianRelationship: field(form, "guardianRelationship"),
        guardianPhone: field(form, "guardianPhone"),
      },
    );
    if (!result.ok) {
      if (result.reason === "account") return { attempt, account: result.failure };
      return { attempt, failure: result.reason };
    }
    revalidatePath(LEADS_PAGE, "layout");
    revalidatePath("/quan-tri/hoc-vien");
    revalidatePath("/quan-tri/lop-hoc", "layout");
    return {
      attempt,
      created: {
        studentId: result.studentId,
        studentCode: result.studentCode,
        fullName: field(form, "fullName"),
        username: result.username,
        temporaryPassword: result.temporaryPassword,
        pendingConsent: result.pendingConsent,
        placement: result.placement,
        className: result.className,
        recruiting: result.recruiting,
        classFailure: result.classFailure,
      },
    };
  } catch (error) {
    logFailure("convert", error);
    return { attempt, failure: "unavailable" };
  }
}

/** [VI] Trạng thái các nút danh sách chờ. / [EN] Waiting-list control state. */
export interface WaitlistState {
  attempt: number;
  failure?: WaitlistFailureKey;
  done?: string;
}

/**
 * [VI] Đưa lead vào danh sách chờ của lớp đã đầy (G2B-05). / [EN] Waitlists a lead for a full class (G2B-05).
 * @req Q
 */
export async function waitlistLeadAction(
  previous: WaitlistState,
  form: FormData,
): Promise<WaitlistState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const leadId = field(form, "leadId");
  const classId = field(form, "classId");
  if (!classId) return { attempt, failure: "invalid" };
  try {
    const result = await waitlistLead(leadsRuntime(), session, leadId, classId);
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("waitlist", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(LEADS_PAGE, "layout");
  revalidatePath(`/quan-tri/lop-hoc/${classId}`);
  redirect(`${leadHref(leadId, "cho-lop")}#dang-ky`);
}

/**
 * [VI] Bỏ một người khỏi danh sách chờ (trang lead hoặc trang lớp). / [EN] Drops someone from a waiting list.
 * @req Q
 */
export async function leaveWaitlistAction(
  previous: WaitlistState,
  form: FormData,
): Promise<WaitlistState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  try {
    const result = await leaveWaitlist(leadsRuntime(), session, field(form, "entryId"));
    if (!result.ok) return { attempt, failure: result.reason };
    revalidatePath(`/quan-tri/lop-hoc/${result.classId}`);
    revalidatePath(LEADS_PAGE, "layout");
    return { attempt, done: "Đã bỏ khỏi danh sách chờ." };
  } catch (error) {
    logFailure("waitlist leave", error);
    return { attempt, failure: "unavailable" };
  }
}

/**
 * [VI] Xếp HV đang chờ vào lớp khi có chỗ (trang lớp). / [EN] Admits a waiting student once a seat frees (class page).
 * @req Q, 3D
 */
export async function admitWaitlistAction(
  previous: WaitlistState,
  form: FormData,
): Promise<WaitlistState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  try {
    const result = await admitFromWaitlist(
      { leads: leadsRuntime(), classes: classesRuntime() },
      session,
      field(form, "entryId"),
    );
    if (!result.ok) return { attempt, failure: result.reason };
    revalidatePath(`/quan-tri/lop-hoc/${result.classId}`);
    revalidatePath("/quan-tri/lop-hoc");
    return { attempt, done: "Đã xếp HV vào lớp." };
  } catch (error) {
    logFailure("waitlist admit", error);
    return { attempt, failure: "unavailable" };
  }
}

/** [VI] Kết quả đưa HV vào danh sách chờ từ hộp "Thêm HV". / [EN] Outcome of waitlisting from the add dialog. */
export type WaitlistStudentResult = { ok: true } | { ok: false; failure: WaitlistFailureKey };

/**
 * [VI] Đưa HV vào danh sách chờ của lớp đã đầy (hộp "Thêm HV" ở trang lớp). / [EN] Waitlists a student (class page).
 * @req Q
 */
export async function waitlistStudentAction(input: unknown): Promise<WaitlistStudentResult> {
  if (typeof input !== "object" || input === null) return { ok: false, failure: "not_found" };
  const { classId, studentId } = input as Record<string, unknown>;
  if (typeof classId !== "string" || typeof studentId !== "string") {
    return { ok: false, failure: "not_found" };
  }
  const session = await requireSession();
  try {
    const result = await waitlistStudentForClass(leadsRuntime(), session, classId, studentId);
    if (!result.ok) return { ok: false, failure: result.reason };
    revalidatePath(`/quan-tri/lop-hoc/${classId}`);
    return { ok: true };
  } catch (error) {
    logFailure("waitlist student", error);
    return { ok: false, failure: "unavailable" };
  }
}
