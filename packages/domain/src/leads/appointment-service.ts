/**
 * [VI] Lịch hẹn và nhắc việc tuyển sinh (mục Q, G2B-02), chỉ Chủ TT và Giáo vụ (`lead.manage`):
 *      - Đặt lịch gọi lại, test xếp lớp hoặc học thử cho một lead, chọn người được nhắc (mặc định người đặt). Đặt hẹn
 *        tính là một lần liên hệ; hẹn test/học thử với lead "Mới"/"Đã liên hệ" thì lead sang "Hẹn test/học thử".
 *      - Đánh dấu lịch "Đã xong" (ghi lần liên hệ) hoặc "Đã hủy".
 *      - Lịch hẹn của một lead, và lịch của tôi tới hết hôm nay (kể cả lịch đã qua giờ chưa đóng).
 *      - Tác vụ worker mỗi phút: lịch tới giờ thì nhắc người được giao trong tài khoản, mỗi lịch đúng một lần.
 *      Audit chỉ ghi loại hẹn và kết quả, không ghi ghi chú hay danh tính lead.
 * [EN] Enrolment appointments and reminders (section Q, G2B-02), owners and staff only (`lead.manage`):
 *      - Book a callback, placement test or trial lesson for a lead and pick who gets reminded (the booker by default).
 *        Booking counts as a contact; a test/trial for a "new"/"contacted" lead moves it to "scheduled".
 *      - Mark an appointment "done" (recording a contact) or "cancelled".
 *      - A lead's appointments, and mine up to the end of today (overdue open ones included).
 *      - A per-minute worker job: due appointments remind the assignee in-app, exactly once each.
 *      Audits hold only the kind and outcome, never notes or the lead's identity.
 * @req Q, 7
 */
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import { toActor, userDisplayNames, type SessionView } from "../accounts";
import { vnToday } from "../kernel/vn";
import { notify } from "../notifications";
import {
  APPOINTMENT_KIND_LABEL,
  APPOINTMENT_LIMITS,
  parseAppointmentInput,
  reminderText,
  statusAfterBooking,
  type AppointmentFieldIssue,
  type AppointmentInput,
  type AppointmentKindId,
  type AppointmentStatusId,
} from "./appointment-rules";
import * as repo from "./repo";
import { leadCode, type LeadStatusId } from "./rules";
import { assigneeOptions, type LeadsDeps } from "./service";

const LEAD_PAGE = "/quan-tri/tuyen-sinh";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

const mayManage = (session: SessionView, now: Date) =>
  can(toActor(session, now), "lead.manage").allowed;

const actorOf = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: session.user.roles[0] ?? "STAFF",
});

/** [VI] "HH:MM" và "dd/mm" theo giờ VN. / [EN] Vietnam-time "HH:MM" and "dd/mm". */
function vnParts(at: Date): { clock: string; day: string } {
  const local = new Date(at.getTime() + VN_OFFSET_MS).toISOString();
  return { clock: local.slice(11, 16), day: `${local.slice(8, 10)}/${local.slice(5, 7)}` };
}

/** [VI] Một lịch hẹn để hiển thị. / [EN] One appointment for display. */
export interface AppointmentView {
  id: string;
  leadId: string;
  leadCode: string;
  leadName: string;
  kind: AppointmentKindId;
  at: Date;
  status: AppointmentStatusId;
  note: string | null;
  assigneeId: string;
  assigneeName: string | null;
  /** [VI] Đã qua giờ mà chưa đóng. / [EN] Past its time and still open. */
  overdue: boolean;
}

async function toViews(
  deps: LeadsDeps,
  rows: repo.AppointmentRow[],
  now: Date,
): Promise<AppointmentView[]> {
  const names = await userDisplayNames(
    deps.db,
    rows.map((row) => row.assigneeId),
  );
  return rows.map((row) => ({
    id: row.id,
    leadId: row.leadId,
    leadCode: leadCode(row.lead.number),
    leadName: row.lead.fullName,
    kind: row.kind,
    at: row.at,
    status: row.status,
    note: row.note,
    assigneeId: row.assigneeId,
    assigneeName: names.get(row.assigneeId) ?? null,
    overdue: row.status === "PLANNED" && row.at.getTime() < now.getTime(),
  }));
}

/**
 * [VI] Lịch hẹn của một lead (đang hẹn trước). Không có quyền hoặc id sai thì null.
 * [EN] A lead's appointments (planned first). Null without permission or for a bad id.
 * @req Q, 7
 */
export async function leadAppointments(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
): Promise<AppointmentView[] | null> {
  const now = deps.now();
  if (!mayManage(session, now) || !UUID_RE.test(leadId)) return null;
  return toViews(deps, await repo.appointmentsOfLead(deps.db, leadId), now);
}

/**
 * [VI] Lịch đang hẹn của tôi tới hết hôm nay theo giờ VN (gồm lịch đã qua giờ chưa đóng), tối đa 20. Rỗng nếu không
 *      có quyền.
 * [EN] My planned appointments up to the end of today in Vietnam time (overdue open ones included), at most 20.
 *      Empty without permission.
 * @req Q, 10
 */
export async function myAppointmentsToday(
  deps: LeadsDeps,
  session: SessionView,
): Promise<AppointmentView[]> {
  const now = deps.now();
  if (!mayManage(session, now)) return [];
  const endOfToday = new Date(vnToday(now).getTime() + DAY_MS - VN_OFFSET_MS);
  return toViews(deps, await repo.plannedFor(deps.db, session.user.id, endOfToday, 20), now);
}

/** [VI] Kết quả đặt lịch. / [EN] Booking outcome. */
export type BookAppointmentResult =
  | { ok: true; appointmentId: string; movedTo: LeadStatusId | null }
  | { ok: false; reason: "forbidden" | "not_found" | "locked" | "too_many" }
  | {
      ok: false;
      reason: "invalid";
      errors: Partial<Record<keyof AppointmentInput, AppointmentFieldIssue>>;
    };

/**
 * [VI] Đặt lịch hẹn cho lead. Lead đã đăng ký thì khóa; mỗi lead tối đa 10 lịch đang hẹn. Người được nhắc phải là Chủ
 *      TT hoặc Giáo vụ còn hoạt động. Ghi lần liên hệ, tự chuyển "Hẹn test/học thử" khi hợp, báo người được giao (nếu
 *      không phải mình). Audit `lead.appointmentBooked` (loại hẹn) và `lead.statusChanged` nếu có chuyển.
 * [EN] Books an appointment. Enrolled leads are locked; at most 10 planned per lead. The assignee must be an active
 *      owner or staff member. Records a contact, moves to "scheduled" when it fits, notifies the assignee (if not the
 *      caller). Audits `lead.appointmentBooked` (the kind) and `lead.statusChanged` when moved.
 * @req Q, 8.1
 */
export async function bookAppointment(
  deps: LeadsDeps,
  session: SessionView,
  leadId: string,
  input: AppointmentInput,
): Promise<BookAppointmentResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  const lead = UUID_RE.test(leadId) ? await repo.findLead(deps.db, leadId) : null;
  if (!lead) return { ok: false, reason: "not_found" };
  if (lead.status === "ENROLLED") return { ok: false, reason: "locked" };
  const parsed = parseAppointmentInput(input, now);
  if (!parsed.ok) return { ok: false, reason: "invalid", errors: parsed.errors };
  const data = parsed.value;
  const assignable = await assigneeOptions(deps.db);
  if (!assignable.some((option) => option.id === data.assigneeId)) {
    return { ok: false, reason: "invalid", errors: { assigneeId: "invalid" } };
  }
  if ((await repo.countPlanned(deps.db, lead.id)) >= APPOINTMENT_LIMITS.plannedPerLead) {
    return { ok: false, reason: "too_many" };
  }
  const movedTo = statusAfterBooking(lead.status, data.kind);
  const id = await deps.transact(async (tx) => {
    const created = await repo.insertAppointment(tx, {
      leadId: lead.id,
      kind: data.kind,
      at: data.at,
      assigneeId: data.assigneeId,
      note: data.note,
      createdById: session.user.id,
    });
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.appointmentBooked",
      resource: { type: "Lead", id: lead.id },
      metadata: { kind: data.kind, appointmentId: created.id },
    });
    const moved =
      movedTo !== null &&
      (await repo.setLeadStatus(tx, lead.id, {
        from: lead.status,
        to: movedTo,
        lostReason: null,
        at: now,
      })) === 1;
    if (moved) {
      await recordAudit(tx, {
        actor: actorOf(session),
        action: "lead.statusChanged",
        resource: { type: "Lead", id: lead.id },
        metadata: { from: lead.status, to: movedTo },
      });
    } else {
      await repo.touchLead(tx, lead.id, now);
    }
    if (data.assigneeId !== session.user.id) {
      const when = vnParts(data.at);
      await notify(tx, {
        userIds: [data.assigneeId],
        kind: "GENERAL",
        title: "Bạn có lịch hẹn tuyển sinh mới",
        body: `${APPOINTMENT_KIND_LABEL[data.kind]} lead ${leadCode(lead.number)} lúc ${when.clock} ngày ${when.day}.`,
        href: `${LEAD_PAGE}/${lead.id}`,
        dedupeKey: `lead-appt-new:${created.id}`,
      });
    }
    return created.id;
  });
  return { ok: true, appointmentId: id, movedTo };
}

/** [VI] Kết quả đóng lịch. / [EN] Close outcome. */
export type CloseAppointmentResult =
  | { ok: true; leadId: string }
  | { ok: false; reason: "forbidden" | "not_found" | "invalid" | "closed" };

/**
 * [VI] Đóng lịch đang hẹn: "DONE" (ghi lần liên hệ của lead) hoặc "CANCELLED". Lịch đã đóng thì trả "closed".
 *      Audit `lead.appointmentClosed` (loại hẹn, kết quả).
 * [EN] Closes a planned appointment: "DONE" (recording a contact) or "CANCELLED". Already closed gives "closed".
 *      Audits `lead.appointmentClosed` (kind, outcome).
 * @req Q, 8.1
 */
export async function closeAppointment(
  deps: LeadsDeps,
  session: SessionView,
  appointmentId: string,
  result: string,
): Promise<CloseAppointmentResult> {
  const now = deps.now();
  if (!mayManage(session, now)) return { ok: false, reason: "forbidden" };
  if (result !== "DONE" && result !== "CANCELLED") return { ok: false, reason: "invalid" };
  const row = UUID_RE.test(appointmentId)
    ? await repo.findAppointment(deps.db, appointmentId)
    : null;
  if (!row) return { ok: false, reason: "not_found" };
  const closed = await deps.transact(async (tx) => {
    if ((await repo.closeAppointmentRow(tx, row.id, result, now)) === 0) return false;
    if (result === "DONE") await repo.touchLead(tx, row.leadId, now);
    await recordAudit(tx, {
      actor: actorOf(session),
      action: "lead.appointmentClosed",
      resource: { type: "Lead", id: row.leadId },
      metadata: { kind: row.kind, result, appointmentId: row.id },
    });
    return true;
  });
  return closed ? { ok: true, leadId: row.leadId } : { ok: false, reason: "closed" };
}

/** [VI] Số liệu một lượt nhắc. / [EN] Figures of one reminder pass. */
export interface AppointmentReminderResult {
  reminded: number;
  checked: number;
}

/**
 * [VI] Tác vụ worker mỗi phút: lịch đang hẹn đã tới giờ mà chưa nhắc thì nhắc người được giao trong tài khoản. Giữ chỗ
 *      `remindedAt` trước rồi mới gửi, cùng khóa chống trùng `lead-appt:<id>`, nên mỗi lịch chỉ nhắc một lần kể cả khi
 *      worker chạy lại. Lời nhắc chỉ có mã lead và giờ hẹn.
 * [EN] Per-minute worker job: due, not-yet-reminded planned appointments remind their assignee in-app. It claims
 *      `remindedAt` first and sends with the `lead-appt:<id>` dedupe key, so each appointment is reminded once even on
 *      reruns. The reminder holds only the lead code and time.
 * @req Q
 */
export async function remindDueAppointments(deps: LeadsDeps): Promise<AppointmentReminderResult> {
  const now = deps.now();
  const due = await repo.dueAppointments(deps.db, now, APPOINTMENT_LIMITS.batch);
  let reminded = 0;
  for (const row of due) {
    const sent = await deps.transact(async (tx) => {
      if (!(await repo.claimReminder(tx, row.id, now))) return false;
      const text = reminderText(row.kind, leadCode(row.lead.number), vnParts(row.at).clock);
      await notify(tx, {
        userIds: [row.assigneeId],
        kind: "GENERAL",
        title: text.title,
        body: text.body,
        href: `${LEAD_PAGE}/${row.leadId}`,
        dedupeKey: `lead-appt:${row.id}`,
      });
      return true;
    });
    if (sent) reminded += 1;
  }
  return { reminded, checked: due.length };
}
