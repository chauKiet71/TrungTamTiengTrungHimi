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
import { accountSummaries } from "../accounts";
import { classNamesById } from "../classes";
import { notify } from "../notifications";
import { studentBriefs } from "../students";
import { reminderDecision, reminderKey, reminderText, reminderWindow } from "./reminder-rules";
import * as repo from "./repo";
import { loadSettings, type TuitionDeps } from "./service";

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
