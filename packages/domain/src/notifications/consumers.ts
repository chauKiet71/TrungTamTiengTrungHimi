/**
 * [VI] Consumer sự kiện của notifications (G2-13, ADR-0003):
 *      - `notifications.notifyOwners` nghe `bankAccount.changed`: báo mọi Chủ TT còn dùng tài khoản rằng tài khoản nhận
 *        học phí vừa đổi, kèm tên người đổi và giờ đổi, không kèm số tài khoản (I.1).
 *      - `notifications.photoReviewed` nghe `profilePhoto.reviewed`: báo người gửi ảnh kết quả duyệt (6.1).
 *      - `notifications.notifyClass` nghe `session.rescheduled` (G2-19): báo HV đang học và GV của buổi giờ mới (S).
 *      - `notifications.holidayAdded` nghe `holiday.confirmed` (G2-19): báo Chủ TT và Giáo vụ ngày nghỉ mới và số buổi
 *        học rơi vào ngày đó, kèm link trang Ngày nghỉ để dời buổi (S).
 *      Tất cả idempotent nhờ khóa chống trùng theo sự kiện/ảnh. Worker gom vào `apps/worker/src/events/registry.ts`.
 * [EN] Notification event consumers (G2-13, ADR-0003):
 *      - `notifications.notifyOwners` listens to `bankAccount.changed`: tells every usable owner account that the
 *        tuition bank account changed, with who and when, never the account number (I.1).
 *      - `notifications.photoReviewed` listens to `profilePhoto.reviewed`: tells the submitter the review outcome (6.1).
 *      - `notifications.notifyClass` listens to `session.rescheduled` (G2-19): tells current students and the session's
 *        teacher the new time (S).
 *      - `notifications.holidayAdded` listens to `holiday.confirmed` (G2-19): tells owners and staff about the new day
 *        off and how many sessions fall on it, linking the Days off page to move them (S).
 *      All are idempotent through per-event/per-photo dedupe keys. The worker lists them in the registry.
 * @req I.1, I.4, 6.1, 11, S
 * @see ADR-0003
 */
import { accountSummaries, accountsWithRole, userDisplayNames } from "../accounts";
import { classNamesById, sessionRoster } from "../classes";
import { defineConsumer } from "../kernel/consumers";
import { vnToday } from "../kernel/vn";
import { findSession, sessionsBetween, vnInstant } from "../schedule";
import { studentBriefs } from "../students";
import { teacherBriefs } from "../teachers";
import { notify } from "./service";

/** [VI] Đường dẫn trang liên quan. / [EN] Related pages. */
const TUITION_SETTINGS_PAGE = "/quan-tri/hoc-phi/cai-dat";
const ACCOUNT_PAGE = "/tai-khoan";
const HOLIDAYS_PAGE = "/quan-tri/ngay-nghi";
const sessionPage = (id: string) => `/lich-hoc/${id}`;
const DAY_MS = 24 * 60 * 60 * 1000;

/** [VI] "2027-01-01" → "01/01/2027". / [EN] "2027-01-01" → "01/01/2027". */
const vnDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * [VI] Giờ và ngày theo giờ Việt Nam, ví dụ "14:05 19/12". / [EN] Vietnam time and day, e.g. "14:05 19/12".
 */
function vnStamp(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("hour")}:${get("minute")} ${get("day")}/${get("month")}`;
}

/** [VI] Báo mọi Chủ TT khi tài khoản nhận tiền đổi. / [EN] Alerts every owner when the bank account changes. */
export const notifyOwnersConsumer = defineConsumer({
  name: "notifications.notifyOwners",
  type: "bankAccount.changed",
  version: 1,
  handle: async (tx, event) => {
    const owners = await accountsWithRole(tx, "OWNER", []);
    const names = await userDisplayNames(tx, [event.payload.changedById]);
    const who = names.get(event.payload.changedById) ?? "Một Chủ trung tâm";
    await notify(tx, {
      userIds: owners.map((owner) => owner.id),
      kind: "BANK_ACCOUNT_CHANGED",
      title: "Tài khoản nhận học phí vừa thay đổi",
      body: `${who} đã đổi tài khoản ngân hàng nhận học phí lúc ${vnStamp(event.occurredAt)}. Nếu bạn không biết việc này, hãy kiểm tra lại ngay.`,
      href: TUITION_SETTINGS_PAGE,
      dedupeKey: `bank:${event.eventId}`,
    });
  },
});

/** [VI] Báo người gửi ảnh kết quả duyệt. / [EN] Tells the submitter how the avatar review went. */
export const photoReviewedConsumer = defineConsumer({
  name: "notifications.photoReviewed",
  type: "profilePhoto.reviewed",
  version: 1,
  handle: async (tx, event) => {
    // [VI] Tài khoản đã bị xóa trước khi sự kiện tới thì bỏ qua. / [EN] Skip if the account was deleted meanwhile.
    const known = await accountSummaries(tx, [event.payload.userId]);
    if (!known.has(event.payload.userId)) return;
    const approved = event.payload.decision === "approved";
    await notify(tx, {
      userIds: [event.payload.userId],
      kind: approved ? "AVATAR_APPROVED" : "AVATAR_REJECTED",
      title: approved ? "Ảnh đại diện đã được duyệt" : "Ảnh đại diện chưa được duyệt",
      body: approved
        ? "Ảnh mới của bạn đã hiện với mọi người trong trung tâm."
        : "Ảnh bạn gửi chưa được duyệt. Xem lý do và gửi ảnh khác ở trang Tài khoản.",
      href: ACCOUNT_PAGE,
      dedupeKey: `photo:${event.payload.photoId}`,
    });
  },
});

/**
 * [VI] Báo lớp khi một buổi được dời: HV đang học vào ngày học mới và GV của buổi. Buổi đã bị xóa thì bỏ qua.
 * [EN] Tells the class when a session moves: students enrolled on the new day and the session's teacher. Skips
 *      sessions deleted meanwhile.
 */
export const notifyClassConsumer = defineConsumer({
  name: "notifications.notifyClass",
  type: "session.rescheduled",
  version: 1,
  handle: async (tx, event) => {
    const { sessionId, classId, fromStartsAt, toStartsAt, cause } = event.payload;
    const row = await findSession(tx, sessionId);
    if (!row) return;
    const roster = await sessionRoster(tx, classId, vnToday(new Date(toStartsAt)));
    const [students, teachers, names] = await Promise.all([
      studentBriefs(
        tx,
        roster.map((member) => member.studentId),
      ),
      teacherBriefs(tx, row.teacherId ? [row.teacherId] : []),
      classNamesById(tx, [classId]),
    ]);
    const userIds = [
      ...[...students.values()].flatMap((student) => (student.userId ? [student.userId] : [])),
      ...[...teachers.values()].map((teacher) => teacher.userId),
    ];
    if (userIds.length === 0) return;
    const className = names.get(classId) ?? "Lớp học";
    const why = cause === "holiday" ? " vì trùng ngày nghỉ" : "";
    await notify(tx, {
      userIds,
      kind: "SCHEDULE_CHANGED",
      title: `${className}: buổi học được dời lịch`,
      body: `Buổi ${vnStamp(fromStartsAt)} được dời sang ${vnStamp(toStartsAt)}${why}. Bấm để xem chi tiết buổi học.`,
      href: sessionPage(sessionId),
      dedupeKey: `moved:${event.eventId}`,
    });
  },
});

/**
 * [VI] Báo Chủ TT và Giáo vụ (trừ người vừa thêm) khi có ngày nghỉ mới, kèm số buổi học rơi vào khoảng đó.
 * [EN] Tells owners and staff (except whoever added it) about a new day off, with how many sessions fall on it.
 */
export const holidayAddedConsumer = defineConsumer({
  name: "notifications.holidayAdded",
  type: "holiday.confirmed",
  version: 1,
  handle: async (tx, event) => {
    const { holidayId, startDate, endDate } = event.payload;
    const except = event.actor.kind === "user" ? [event.actor.id] : [];
    const [owners, staff] = await Promise.all([
      accountsWithRole(tx, "OWNER", except),
      accountsWithRole(tx, "STAFF", except),
    ]);
    const userIds = [...new Set([...owners, ...staff].map((account) => account.id))];
    if (userIds.length === 0) return;
    const from = vnInstant(new Date(`${startDate}T00:00:00.000Z`), 0);
    const to = new Date(vnInstant(new Date(`${endDate}T00:00:00.000Z`), 0).getTime() + DAY_MS);
    const sessions = (await sessionsBetween(tx, { from, to })).filter(
      (row) => row.status === "SCHEDULED" && row.startsAt >= from,
    );
    const when =
      startDate === endDate ? vnDay(startDate) : `${vnDay(startDate)} – ${vnDay(endDate)}`;
    await notify(tx, {
      userIds,
      kind: "HOLIDAY_ADDED",
      title: `Ngày nghỉ mới: ${when}`,
      body:
        sessions.length > 0
          ? `Có ${String(sessions.length)} buổi học rơi vào ngày nghỉ này. Mở trang Ngày nghỉ để dời theo đề xuất.`
          : "Không có buổi học nào rơi vào ngày nghỉ này.",
      href: HOLIDAYS_PAGE,
      dedupeKey: `holiday:${holidayId}:${event.eventId}`.slice(0, 120),
    });
  },
});

/** [VI] Mọi consumer của notifications. / [EN] Every notifications consumer. */
export const NOTIFICATIONS_CONSUMERS = [
  notifyOwnersConsumer,
  photoReviewedConsumer,
  notifyClassConsumer,
  holidayAddedConsumer,
] as const;
