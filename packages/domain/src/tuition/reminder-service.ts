/**
 * [VI] Tác vụ nhắc học phí (I.4, G2-14), worker chạy 15 phút/lần. Mỗi lượt:
 *      1. Đọc cài đặt (số ngày nhắc trước hạn, giờ gửi).
 *      2. Lấy đợt chưa đóng đủ của khoản thu đang mở có hạn trong [hôm nay, hôm nay + số ngày nhắc].
 *      3. Bỏ qua HV không còn "Đang học" (bảo lưu, nghỉ, hoàn thành), HV chưa có tài khoản, tài khoản bị vô hiệu.
 *      4. Đến giờ nhắc thì gửi thông báo qua `notifications.notify` với khóa `nhac:<đợt>:<hạn>`: chạy lại hay chạy song
 *         song cũng không sinh thông báo thứ hai.
 *      Quá hạn thì không nhắc thêm. Trả số liệu để ghi vào nhịp chạy.
 * [EN] The tuition reminder job (I.4, G2-14), run by the worker every 15 minutes. Each run:
 *      1. Reads the settings (days before the due date, send hour).
 *      2. Loads unpaid installments of open charges due within [today, today + days-before].
 *      3. Skips students no longer "Studying" (paused, dropped, completed), students without an account, and
 *         deactivated accounts.
 *      4. Once the reminder time is reached, notifies via `notifications.notify` keyed `nhac:<installment>:<due>`:
 *         re-runs or parallel runs never add a second notification.
 *      Overdue installments get no more reminders. Returns figures for the heartbeat.
 * @req I.4, I.1, 9.1
 * @see ADR-0002
 */
import { can } from "@ttt/policy";
import { accountSummaries, toActor, userDisplayNames, type SessionView } from "../accounts";
import { classNamesById } from "../classes";
import { notify, sentNotifications } from "../notifications";
import { studentBriefs } from "../students";
import { reminderDecision, reminderKey, reminderText, reminderWindow } from "./reminder-rules";
import * as repo from "./repo";
import { installmentBrief, loadSettings, type InstallmentBrief, type TuitionDeps } from "./service";

/** [VI] Trang học phí của HV. / [EN] The student's tuition page. */
const MY_TUITION_PAGE = "/hoc-phi";

/** [VI] Số liệu một lượt nhắc. / [EN] Figures of one reminder run. */
export interface ReminderRunResult {
  /** [VI] Số đợt trong khoảng hạn được xét. / [EN] Installments in the window. */
  checked: number;
  /** [VI] Số thông báo mới đã gửi. / [EN] New notifications sent. */
  reminded: number;
  /** [VI] Đã nhắc trước đó (trùng khóa). / [EN] Already reminded (duplicate key). */
  alreadySent: number;
  /** [VI] Chưa tới giờ nhắc. / [EN] Not yet time. */
  waiting: number;
  /** [VI] Bỏ qua vì HV/tài khoản. / [EN] Skipped because of the student/account. */
  skipped: number;
}

/**
 * [VI] Chạy một lượt nhắc học phí lúc `now`. / [EN] Runs one tuition reminder pass at `now`.
 * @req I.4
 */
export async function runTuitionReminders(
  deps: TuitionDeps,
  now: Date = deps.now(),
): Promise<ReminderRunResult> {
  const settings = await loadSettings(deps.db);
  const window = reminderWindow(now, settings);
  const rows = await repo.installmentsDueBetween(deps.db, window.from, window.to);
  const result: ReminderRunResult = {
    checked: rows.length,
    reminded: 0,
    alreadySent: 0,
    waiting: 0,
    skipped: 0,
  };
  const due = rows.filter((row) => {
    const decision = reminderDecision(row, settings, now);
    if (decision === "wait") result.waiting += 1;
    return decision === "remind";
  });
  if (due.length === 0) return result;

  const students = await studentBriefs(
    deps.db,
    due.map((row) => row.charge.studentId),
  );
  const userIds = [...students.values()].flatMap((student) =>
    student.userId ? [student.userId] : [],
  );
  const [accounts, classNames] = await Promise.all([
    accountSummaries(deps.db, userIds),
    classNamesById(
      deps.db,
      due.map((row) => row.charge.classId),
    ),
  ]);

  for (const row of due) {
    const student = students.get(row.charge.studentId);
    const account = student?.userId ? accounts.get(student.userId) : undefined;
    if (!student || student.status !== "STUDYING" || !account || account.status === "DEACTIVATED") {
      result.skipped += 1;
      continue;
    }
    // [VI] G2-11: ma trận mục 7 "tuitionReminder.receive": chỉ HV chủ khoản thu nhận nhắc.
    // [EN] G2-11: matrix rule, only the student who owns the charge gets the reminder.
    const recipient = {
      userId: account.id,
      grants: [{ role: "STUDENT" as const, branchId: null }],
      recentTwoFactor: false,
    };
    if (
      !can(recipient, "tuitionReminder.receive", { ownerUserId: student.userId ?? undefined })
        .allowed
    ) {
      result.skipped += 1;
      continue;
    }
    const text = reminderText({
      className: classNames.get(row.charge.classId) ?? "của bạn",
      seq: row.seq,
      count: row.charge._count.installments,
      amountVnd: row.amountVnd,
      paidVnd: row.paidVnd,
      dueOn: row.dueOn,
    });
    const created = await notify(deps.db, {
      userIds: [account.id],
      kind: "TUITION_REMINDER",
      title: text.title,
      body: text.body,
      href: MY_TUITION_PAGE,
      dedupeKey: reminderKey(row.id, row.dueOn),
    });
    if (created > 0) result.reminded += 1;
    else result.alreadySent += 1;
  }
  return result;
}

// ───────────── Lịch sử nhắc (G2-18) / Reminder history (G2-18) ─────────────

/** [VI] Một lần nhắc đã gửi. / [EN] One sent reminder. */
export interface ReminderHistoryRow {
  id: string;
  sentAt: Date;
  /** [VI] Tên người nhận (HV). / [EN] Recipient (student) name. */
  recipient: string;
  title: string;
  read: boolean;
  /** [VI] Đợt được nhắc (null nếu đợt không còn). / [EN] The reminded installment (null if gone). */
  installment: Pick<InstallmentBrief, "chargeId" | "className" | "seq" | "count"> | null;
  /** [VI] Hạn tại lúc nhắc, "YYYY-MM-DD". / [EN] The due date when reminded. */
  dueOn: string | null;
}

const KEY_RE = /^nhac:([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2})$/i;

/**
 * [VI] Lịch sử nhắc học phí cho Chủ TT, Giáo vụ: ai đã được nhắc, lúc nào, cho đợt nào, đã đọc chưa. 30 dòng/trang,
 *      mới trước. Người khác nhận "forbidden".
 * [EN] Tuition reminder history for owners and staff: who was reminded, when, for which installment, read or not.
 *      30 rows a page, newest first. Others get "forbidden".
 * @req I.2, I.4
 */
export async function reminderHistory(
  deps: TuitionDeps,
  session: SessionView,
  input: { older?: string | null } = {},
): Promise<
  | { ok: true; rows: ReminderHistoryRow[]; older: string | null }
  | { ok: false; reason: "forbidden" }
> {
  if (!can(toActor(session, deps.now()), "charge.manage").allowed) {
    return { ok: false, reason: "forbidden" };
  }
  const page = await sentNotifications(deps.db, {
    kinds: ["TUITION_REMINDER", "TUITION_OVERDUE"],
    older: input.older ?? null,
  });
  const keys = new Map(
    page.items.map((item) => [item.id, KEY_RE.exec(item.dedupeKey ?? "")] as const),
  );
  const installmentIds = [
    ...new Set([...keys.values()].flatMap((match) => (match?.[1] ? [match[1]] : []))),
  ];
  const [names, briefs] = await Promise.all([
    userDisplayNames(
      deps.db,
      page.items.map((item) => item.userId),
    ),
    Promise.all(installmentIds.map((id) => installmentBrief(deps.db, id))),
  ]);
  const byId = new Map(briefs.flatMap((brief) => (brief ? [[brief.id, brief] as const] : [])));
  return {
    ok: true,
    older: page.older,
    rows: page.items.map((item) => {
      const match = keys.get(item.id);
      const brief = match?.[1] ? byId.get(match[1]) : undefined;
      return {
        id: item.id,
        sentAt: item.createdAt,
        recipient: names.get(item.userId) ?? "—",
        title: item.title,
        read: item.read,
        installment: brief
          ? {
              chargeId: brief.chargeId,
              className: brief.className,
              seq: brief.seq,
              count: brief.count,
            }
          : null,
        dueOn: match?.[2] ?? null,
      };
    }),
  };
}
