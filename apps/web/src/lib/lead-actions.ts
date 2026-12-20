/**
 * [VI] Server action của trang Tuyển sinh (mục Q, G2B-01): thêm/sửa lead (trùng SĐT/email thì trả cảnh báo, bấm "Vẫn
 *      lưu" gửi `allowDuplicate`), đổi trạng thái. Mọi kiểm tra thật (quyền, dữ liệu, trạng thái) nằm trong module leads;
 *      ở đây chỉ đọc form, gọi service rồi chuyển trang kèm `xong=...`. Lỗi hệ thống chỉ ghi thông điệp lỗi, không ghi
 *      họ tên, SĐT hay ghi chú.
 * [EN] Server actions of the Enrolment pages (section Q, G2B-01): create/edit a lead (a duplicate phone/email returns
 *      a warning; "Save anyway" sends `allowDuplicate`), change the status. Every real check (permission, data, status)
 *      lives in the leads module; this file reads the form, calls the service, then redirects with `xong=...`. System
 *      errors log only the error message, never names, phones or notes.
 * @req Q
 */
"use server";
import {
  changeLeadStatus,
  createLead,
  leadsRuntime,
  updateLead,
  type LeadFieldIssue,
  type LeadInput,
} from "@ttt/domain/leads";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  leadHref,
  LEADS_PAGE,
  type LeadSaveFailureKey,
  type LeadStatusFailureKey,
} from "./lead-messages";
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
