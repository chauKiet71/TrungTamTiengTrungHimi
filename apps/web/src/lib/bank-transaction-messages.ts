/**
 * [VI] Chữ hiển thị của trang giao dịch ngân hàng và lịch sử nhắc học phí (I.5, I.2, G2-18): đường dẫn, thẻ, nhãn trạng
 *      thái/lý do/cách xử lý, lời báo xong việc, lời báo lỗi, giờ Việt Nam. Không đọc dữ liệu.
 * [EN] Display text for the bank transaction pages and the tuition reminder history (I.5, I.2, G2-18): paths, tabs,
 *      status/issue/resolution labels, done notices, failure notices, Vietnam time. Reads no data.
 * @req I.5, I.2, 10
 */
import type { Tone } from "@ttt/ui";
import type { Notice } from "./auth-messages";
import { vnClock, vnDay } from "./schedule-messages";

/** [VI] Trang giao dịch ngân hàng. / [EN] The bank transactions page. */
export const BANK_PAGE = "/quan-tri/hoc-phi/giao-dich";
/** [VI] Trang lịch sử nhắc học phí. / [EN] The reminder history page. */
export const REMINDER_HISTORY_PAGE = "/quan-tri/hoc-phi/lich-su-nhac";

/** [VI] Thẻ của trang giao dịch. / [EN] Tabs of the transactions page. */
export type BankTabId = "unmatched" | "review" | "day";

const TAB_PARAM: Record<BankTabId, string> = {
  unmatched: "chua-khop",
  review: "can-xu-ly",
  day: "theo-ngay",
};

/**
 * [VI] Thẻ từ tham số `?tab=` (mặc định "Chưa khớp"). / [EN] Tab from `?tab=` (default "Unmatched").
 * @req I.5
 */
export function bankTabOf(param: string | undefined): BankTabId {
  const found = (Object.keys(TAB_PARAM) as BankTabId[]).find((tab) => TAB_PARAM[tab] === param);
  return found ?? "unmatched";
}

/**
 * [VI] Đường dẫn một thẻ (thẻ theo ngày kèm ngày). / [EN] Link to a tab (the day tab takes a day).
 * @req I.5
 */
export function bankHref(tab: BankTabId, day?: string, done?: string): string {
  const params = new URLSearchParams();
  if (tab !== "unmatched") params.set("tab", TAB_PARAM[tab]);
  if (tab === "day" && day) params.set("ngay", day);
  if (done) params.set("xong", done);
  const query = params.toString();
  return query ? `${BANK_PAGE}?${query}` : BANK_PAGE;
}

/**
 * [VI] Đường dẫn trang một giao dịch. / [EN] Link to one transaction.
 * @req I.5
 */
export function bankTransactionHref(id: string, done?: string): string {
  const base = `${BANK_PAGE}/${encodeURIComponent(id)}`;
  return done ? `${base}?xong=${encodeURIComponent(done)}` : base;
}

/** [VI] Trạng thái giao dịch. / [EN] Transaction status. */
export type BankStatusId = "MATCHED" | "UNMATCHED" | "NEEDS_REVIEW" | "IGNORED";
/** [VI] Lý do chưa khớp/cần xử lý. / [EN] Unmatched/needs-review reason. */
export type BankIssueId =
  | "NO_CODE"
  | "UNKNOWN_CODE"
  | "MANY_CODES"
  | "OVERPAID"
  | "CLOSED_INSTALLMENT"
  | "CANCELLED_CHARGE";
/** [VI] Cách đã xử lý. / [EN] How it was handled. */
export type BankResolutionId = "APPLIED" | "REFUND_PROPOSED" | "REFUNDED" | "DISMISSED";

/** [VI] Nhãn và màu trạng thái. / [EN] Status labels and tones. */
export const BANK_STATUS: Readonly<Record<BankStatusId, { label: string; tone: Tone }>> = {
  MATCHED: { label: "Đã khớp", tone: "success" },
  UNMATCHED: { label: "Chưa khớp", tone: "warning" },
  NEEDS_REVIEW: { label: "Cần xử lý", tone: "danger" },
  IGNORED: { label: "Tiền ra", tone: "neutral" },
};

/** [VI] Lý do, nói cho Giáo vụ hiểu. / [EN] Reasons, worded for staff. */
export const BANK_ISSUE: Readonly<Record<BankIssueId, string>> = {
  NO_CODE: "Nội dung không có mã HM",
  UNKNOWN_CODE: "Mã HM không có trong hệ thống",
  MANY_CODES: "Có mã của nhiều đợt khác nhau",
  OVERPAID: "Chuyển thừa so với số còn nợ",
  CLOSED_INSTALLMENT: "Đợt này đã đóng đủ từ trước",
  CANCELLED_CHARGE: "Khoản thu đã bị hủy",
};

/** [VI] Cách đã xử lý. / [EN] Resolution labels. */
export const BANK_RESOLUTION: Readonly<Record<BankResolutionId, { label: string; tone: Tone }>> = {
  APPLIED: { label: "Đã trừ vào đợt khác", tone: "success" },
  REFUND_PROPOSED: { label: "Chờ Chủ TT duyệt hoàn", tone: "warning" },
  REFUNDED: { label: "Đã hoàn tiền", tone: "neutral" },
  DISMISSED: { label: "Không phải học phí", tone: "neutral" },
};

/** [VI] Lời báo sau khi làm xong (`?xong=`). / [EN] Done notices (`?xong=`). */
export const BANK_DONE: Readonly<Record<string, string>> = {
  gan: "Đã gán giao dịch vào đợt và tạo biên nhận. HV đã nhận thông báo.",
  "gan-thua": "Đã gán giao dịch. Phần chuyển thừa nằm ở mục Cần xử lý.",
  tru: "Đã trừ tiền thừa vào đợt và tạo biên nhận.",
  "tru-mot-phan": "Đã trừ một phần tiền thừa. Phần còn lại vẫn ở mục Cần xử lý.",
  "de-xuat": "Đã gửi đề xuất hoàn tiền cho Chủ trung tâm.",
  hoan: "Đã xác nhận hoàn tiền. Giao dịch đã xong.",
  "tu-choi": "Đã từ chối đề xuất hoàn tiền. Giao dịch quay lại mục Cần xử lý.",
  "bo-qua": "Đã đánh dấu giao dịch không phải tiền học phí.",
};

/** [VI] Lý do thao tác không làm được. / [EN] Failure reasons. */
export type BankFailureReason =
  | "forbidden"
  | "not_found"
  | "state"
  | "closed"
  | "other_student"
  | "note_required"
  | "unavailable";

/**
 * [VI] Lời báo khi thao tác không làm được. / [EN] The notice for a failed action.
 * @req I.5, 10
 */
export function noticeForBankFailure(reason: BankFailureReason): Notice {
  switch (reason) {
    case "state":
      return {
        tone: "warning",
        title: "Giao dịch vừa được người khác xử lý.",
        body: "Tải lại trang để xem tình trạng mới nhất.",
      };
    case "closed":
      return {
        tone: "warning",
        title: "Đợt này không nhận thêm tiền.",
        body: "Đợt đã đóng đủ hoặc khoản thu đã hủy. Chọn một đợt khác còn nợ.",
      };
    case "other_student":
      return {
        tone: "warning",
        title: "Chỉ trừ được vào đợt của cùng học viên.",
        body: "Tiền thừa của HV nào thì trừ vào đợt của HV đó. Trường hợp khác hãy đề xuất hoàn tiền.",
      };
    case "note_required":
      return { tone: "warning", title: "Ghi lý do ít nhất 5 ký tự." };
    case "not_found":
      return { tone: "warning", title: "Không tìm thấy giao dịch hoặc đợt này." };
    case "forbidden":
      return { tone: "danger", title: "Bạn không có quyền làm việc này." };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút, dữ liệu bạn nhập vẫn còn.",
      };
  }
}

/**
 * [VI] "14:05 19/12/2026" theo giờ Việt Nam. / [EN] "14:05 19/12/2026" in Vietnam time.
 * @req I.5
 */
export function vnDateTime(at: Date | string): string {
  const day = vnDay(at);
  return `${vnClock(at)} ${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

/**
 * [VI] Ngày "YYYY-MM-DD" cộng thêm số ngày. / [EN] Adds days to a "YYYY-MM-DD" day.
 * @req I.5
 */
export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * [VI] Nguồn giao dịch, nói ngắn. / [EN] Transaction source, short.
 * @req I.5
 */
export function sourceText(source: "WEBHOOK" | "RECONCILE", manual: boolean): string {
  if (manual) return "Giáo vụ gán tay";
  return source === "WEBHOOK" ? "SePay gửi ngay" : "Đối soát bù";
}
