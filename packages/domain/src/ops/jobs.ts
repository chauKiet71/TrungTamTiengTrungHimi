/**
 * [VI] Danh sách tác vụ định kỳ của worker và lịch chạy của từng tác vụ. Worker dùng danh sách này để hẹn giờ. Ô "Tình
 *      trạng hệ thống" dùng nó để biết tác vụ nào chạy trễ. Các tác vụ ở G2, G2B (nhắc học phí, đối soát SePay…) thêm
 *      dòng vào đây.
 * [EN] The worker's scheduled jobs and their timing. The worker uses this list to schedule them; the system health tile
 *      uses it to tell which jobs are late. G2/G2B jobs (tuition reminders, SePay reconciliation…) add their rows here.
 * @req 9.1
 */

/** [VI] Lịch chạy: theo chu kỳ phút, hoặc mỗi ngày một lần lúc HH:MM giờ Việt Nam. / [EN] Every N minutes, or daily at HH:MM Vietnam time. */
export type JobSchedule =
  { kind: "interval"; minutes: number } | { kind: "daily"; at: `${number}:${number}` };

/** [VI] Mô tả một tác vụ định kỳ. / [EN] Describes one scheduled job. */
export interface JobDefinition {
  /** [VI] Tên hiện cho Chủ TT. / [EN] Name shown to the owner. */
  label: string;
  schedule: JobSchedule;
  /** [VI] Quá số phút này mà chưa chạy xong lần nào thì coi là trễ. / [EN] Late once no success for this many minutes. */
  lateAfterMinutes: number;
}

/**
 * [VI] Các tác vụ hiện có. Giờ chạy hằng ngày rơi vào 03:00–03:30, sau bản sao lưu 02:30, lúc trung tâm vắng nhất.
 * [EN] Current jobs. Daily runs fall at 03:00–03:30, after the 02:30 backup, when the centre is quietest.
 * @req 9.1, 8.1, 3M
 */
export const JOBS = {
  "system-metrics": {
    label: "Thu số liệu máy chủ",
    schedule: { kind: "interval", minutes: 1 },
    lateAfterMinutes: 10,
  },
  "https-certificate": {
    label: "Kiểm tra chứng chỉ HTTPS",
    schedule: { kind: "interval", minutes: 60 },
    lateAfterMinutes: 180,
  },
  "audit-partitions": {
    label: "Tạo trước bảng nhật ký thao tác",
    schedule: { kind: "daily", at: "03:00" },
    lateAfterMinutes: 26 * 60,
  },
  "auth-session-cleanup": {
    label: "Xóa phiên đăng nhập cũ",
    schedule: { kind: "daily", at: "03:10" },
    lateAfterMinutes: 26 * 60,
  },
  "error-log-cleanup": {
    label: "Xóa nhật ký lỗi cũ",
    schedule: { kind: "daily", at: "03:20" },
    lateAfterMinutes: 26 * 60,
  },
  // [VI] G2-04: lượt phát sự kiện định kỳ (ghi nhịp chạy). Ngoài lượt này, worker còn phát ngay khi DB báo
  //      `outbox_new` hoặc mỗi giây.
  // [EN] G2-04: the periodic event dispatch sweep (records a heartbeat). Besides it, the worker dispatches as soon
  //      as the DB signals `outbox_new`, or every second.
  "event-dispatch": {
    label: "Phát sự kiện cho các phần liên quan",
    schedule: { kind: "interval", minutes: 1 },
    lateAfterMinutes: 10,
  },
  "event-cleanup": {
    label: "Dọn sự kiện đã xử lý quá 30 ngày",
    schedule: { kind: "daily", at: "03:30" },
    lateAfterMinutes: 26 * 60,
  },
  // [VI] G2-14: nhắc học phí 15 phút/lần (giờ gửi thật theo cài đặt). Cả ngày không chạy được thì ô tình trạng đỏ.
  // [EN] G2-14: tuition reminders every 15 minutes (the real send time follows the settings). A full day without a
  //      successful run turns the health tile red.
  "tuition-reminders": {
    label: "Nhắc học phí",
    schedule: { kind: "interval", minutes: 15 },
    lateAfterMinutes: 24 * 60,
  },
  // [VI] G2-17: đối soát SePay 15 phút/lần để bù webhook bị lỡ. Một giờ không chạy được thì ô tình trạng đỏ.
  // [EN] G2-17: SePay reconciliation every 15 minutes to make up missed webhooks. An hour without a successful run
  //      turns the health tile red.
  "sepay-reconcile": {
    label: "Đối soát SePay",
    schedule: { kind: "interval", minutes: 15 },
    lateAfterMinutes: 60,
  },
  // [VI] G2-21: quét bảo lưu hằng ngày (nhắc trước 14 ngày, xử lý khi hết hạn theo quy định học vụ).
  // [EN] G2-21: the daily reservation sweep (reminds 14 days ahead, applies the academic policy on expiry).
  "academic-sweep": {
    label: "Quét bảo lưu sắp hết hạn",
    schedule: { kind: "daily", at: "03:40" },
    lateAfterMinutes: 26 * 60,
  },
  // [VI] G4-02: mỗi phút đóng phòng gọi video đã quá 15 phút sau giờ học và đưa mọi người ra.
  // [EN] G4-02: every minute, closes video call rooms more than 15 minutes past the session and removes everyone.
  "call-close": {
    label: "Đóng phòng gọi video hết giờ",
    schedule: { kind: "interval", minutes: 1 },
    lateAfterMinutes: 30,
  },
  // [VI] G4-06: mỗi phút gửi hàng đợi thông báo đẩy (chưa cấu hình VAPID thì bỏ qua).
  // [EN] G4-06: every minute, sends the push queue (skipped without VAPID keys).
  "push-send": {
    label: "Gửi thông báo đẩy",
    schedule: { kind: "interval", minutes: 1 },
    lateAfterMinutes: 30,
  },
  // [VI] G2-22: dọn lô nhập Excel hằng ngày (lô chỉ xem trước quá 1 ngày, file gốc quá 30 ngày, giá trị cũ quá 7 ngày).
  // [EN] G2-22: the daily import cleanup (preview-only batches after 1 day, originals after 30 days, old values after 7).
  "imports-sweep": {
    label: "Dọn lô nhập Excel",
    schedule: { kind: "daily", at: "03:50" },
    lateAfterMinutes: 26 * 60,
  },
  // [VI] G2B-01: xóa lead chưa đăng ký quá 12 tháng kể từ lần liên hệ cuối (mục 8.1).
  // [EN] G2B-01: deletes non-enrolled leads 12 months after their last contact (section 8.1).
  "leads-sweep": {
    label: "Xóa lead quá hạn lưu",
    schedule: { kind: "daily", at: "04:00" },
    lateAfterMinutes: 26 * 60,
  },
  // [VI] G2B-02: nhắc lịch hẹn tuyển sinh mỗi phút để đúng giờ hẹn. 30 phút không chạy được thì ô tình trạng đỏ.
  // [EN] G2B-02: enrolment appointment reminders every minute to hit the set time. 30 minutes without a successful run
  //      turns the health tile red.
  "lead-reminders": {
    label: "Nhắc lịch hẹn tuyển sinh",
    schedule: { kind: "interval", minutes: 1 },
    lateAfterMinutes: 30,
  },
  // [VI] G3-09: tạo bù nhóm chat cho lớp còn chạy chưa có nhóm, khóa nhóm của lớp đã kết thúc (lưới an toàn cho sự kiện).
  // [EN] G3-09: creates missing class chat groups and locks groups of ended classes (a safety net for events).
  "chat-sync": {
    label: "Đồng bộ nhóm chat lớp",
    schedule: { kind: "daily", at: "04:10" },
    lateAfterMinutes: 26 * 60,
  },
  "invoice-issue": {
    label: "Phát hành hóa đơn điện tử",
    schedule: { kind: "interval", minutes: 1 },
    lateAfterMinutes: 30,
  },
} as const satisfies Record<string, JobDefinition>;

/** [VI] Tên một tác vụ. / [EN] A job name. */
export type JobName = keyof typeof JOBS;

/** [VI] Mọi tên tác vụ, theo thứ tự khai báo. / [EN] Every job name, in declaration order. */
export const JOB_NAMES = Object.keys(JOBS) as JobName[];

/**
 * [VI] Kiểm tra một chuỗi có phải tên tác vụ đã khai báo không. / [EN] Whether a string is a declared job name.
 * @req 9.1
 */
export function isJobName(value: string): value is JobName {
  return Object.hasOwn(JOBS, value);
}
