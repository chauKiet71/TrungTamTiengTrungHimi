/**
 * [VI] Chữ và màu của học phí (I.2, I.3, G2-07): đường dẫn trang công nợ, khoản thu, học phí của HV, biên nhận; nhãn
 *      trạng thái khoản thu và đợt; loại giảm giá; cách đóng; "Hạn 20/12/2026 · còn 3 ngày"; lời báo khi thao tác
 *      không được và khi xong. Thuần, không đụng máy chủ, có test riêng.
 * [EN] Tuition copy and colours (I.2, I.3, G2-07): links to the debt page, a charge, the student's tuition and
 *      receipts; charge and installment state labels; discount kinds; payment methods; "Due 20/12/2026 · 3 days
 *      left"; failure and success notices. Pure, no server access, tested on its own.
 * @req I.2, I.3
 */
import type {
  ChargeDiscountKindId,
  ChargeState,
  InstallmentState,
} from "@ttt/domain/tuition/client";
import type { Tone } from "@ttt/ui";
import type { Notice } from "./auth-messages";
import { formatVnd } from "./teacher-messages";

export { formatVnd };

/** [VI] Trang công nợ của Chủ TT, Giáo vụ. / [EN] The owners'/staff debt page. */
export const TUITION_PAGE = "/quan-tri/hoc-phi";
/** [VI] Trang học phí của HV. / [EN] The student's tuition page. */
export const MY_TUITION_PAGE = "/hoc-phi";

/**
 * [VI] Đường dẫn trang một khoản thu. / [EN] Link to one charge.
 * @req I.2
 */
export function chargeHref(chargeId: string, done?: string): string {
  const base = `${TUITION_PAGE}/${encodeURIComponent(chargeId)}`;
  return done ? `${base}?xong=${done}` : base;
}

/**
 * [VI] Đường dẫn trang biên nhận. / [EN] Link to a receipt.
 * @req I.2, I.3
 */
export function receiptHref(receiptId: string): string {
  return `${MY_TUITION_PAGE}/bien-nhan/${encodeURIComponent(receiptId)}`;
}

/** [VI] Thẻ của trang công nợ. / [EN] Debt page tabs. */
export type TuitionTabId = "open" | "overdue" | "paid" | "void" | "approvals";

const TAB_PARAM: Record<TuitionTabId, string> = {
  open: "con-no",
  overdue: "qua-han",
  paid: "da-dong",
  void: "da-huy",
  approvals: "cho-duyet",
};

/**
 * [VI] Giá trị tham số `tab` của một thẻ (thẻ mặc định là chuỗi rỗng). / [EN] The `tab` param value of a tab.
 * @req I.2
 */
export function tuitionTabParam(tab: TuitionTabId): string {
  return tab === "open" ? "" : TAB_PARAM[tab];
}

/**
 * [VI] Đọc thẻ từ tham số `tab` (mặc định "Còn nợ"). / [EN] Reads the tab from the `tab` param (open by default).
 * @req I.2
 */
export function tuitionTabOf(value: string | undefined): TuitionTabId {
  const found = (Object.keys(TAB_PARAM) as TuitionTabId[]).find((key) => TAB_PARAM[key] === value);
  return found ?? "open";
}

/**
 * [VI] Đường dẫn một thẻ (giữ ô tìm). / [EN] Link to one tab (keeping the search).
 * @req I.2
 */
export function tuitionHref(tab: TuitionTabId, search = "", page = 1): string {
  const params = new URLSearchParams();
  if (tab !== "open") params.set("tab", TAB_PARAM[tab]);
  if (search) params.set("q", search);
  if (page > 1) params.set("trang", String(page));
  const query = params.toString();
  return query ? `${TUITION_PAGE}?${query}` : TUITION_PAGE;
}

/** [VI] Nhãn và màu trạng thái khoản thu. / [EN] Charge state labels and tones. */
export const CHARGE_STATE: Readonly<Record<ChargeState, { label: string; tone: Tone }>> = {
  open: { label: "Còn nợ", tone: "info" },
  overdue: { label: "Quá hạn", tone: "danger" },
  paid: { label: "Đã đóng đủ", tone: "success" },
  void: { label: "Đã hủy", tone: "neutral" },
};

/** [VI] Nhãn và màu trạng thái đợt. / [EN] Installment state labels and tones. */
export const INSTALLMENT_STATE: Readonly<Record<InstallmentState, { label: string; tone: Tone }>> =
  {
    paid: { label: "Đã đóng", tone: "success" },
    partial: { label: "Đóng một phần", tone: "warning" },
    due: { label: "Chờ đóng", tone: "info" },
    overdue: { label: "Quá hạn", tone: "danger" },
  };

/** [VI] Tên loại giảm giá (I.1). / [EN] Discount kind names (I.1). */
export const DISCOUNT_KIND: Readonly<Record<ChargeDiscountKindId, string>> = {
  PAY_ONCE: "Đóng một lần",
  SIBLING: "Anh chị em ruột",
  RETURNING: "Học viên cũ",
  PROMO: "Mã khuyến mãi",
  OTHER: "Khác",
  SETTLEMENT: "Tất toán khi rời lớp",
};

/** [VI] Tên cách đóng. / [EN] Payment method names. */
export const PAYMENT_METHOD: Readonly<Record<"CASH" | "BANK_TRANSFER" | "BALANCE", string>> = {
  CASH: "Tiền mặt",
  BANK_TRANSFER: "Chuyển khoản",
  BALANCE: "Trừ số dư",
};

/**
 * [VI] "dd/mm/yyyy" của một ngày lịch (Date 00:00 UTC hoặc chuỗi ISO). / [EN] "dd/mm/yyyy" of a calendar day.
 * @req I.3
 */
export function dayText(day: Date | string): string {
  const iso = (typeof day === "string" ? day : day.toISOString()).slice(0, 10);
  const [year, month, date] = iso.split("-");
  return `${date ?? ""}/${month ?? ""}/${year ?? ""}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * [VI] Số ngày từ `today` tới `day` (âm là đã qua). Cả hai là ngày lịch. / [EN] Days from `today` to `day`.
 * @req I.3
 */
export function daysUntil(day: Date | string, today: Date | string): number {
  const at = (value: Date | string) =>
    new Date(`${(typeof value === "string" ? value : value.toISOString()).slice(0, 10)}T00:00:00Z`);
  return Math.round((at(day).getTime() - at(today).getTime()) / DAY_MS);
}

/**
 * [VI] "Hạn 20/12/2026 · còn 3 ngày" / "· hôm nay" / "· quá 5 ngày". / [EN] Due-date wording with the gap to today.
 * @req I.3, I.4
 */
export function dueText(dueOn: Date | string, today: Date | string): string {
  const days = daysUntil(dueOn, today);
  const gap =
    days === 0 ? "hôm nay" : days > 0 ? `còn ${String(days)} ngày` : `quá ${String(-days)} ngày`;
  return `Hạn ${dayText(dueOn)} · ${gap}`;
}

/**
 * [VI] "Đợt 2/3", hoặc "Một lần" khi chỉ có một đợt. / [EN] "Installment 2/3", or "Single payment".
 * @req I.1, I.3
 */
export function installmentLabel(seq: number, count: number): string {
  return count <= 1 ? "Một lần" : `Đợt ${String(seq)}/${String(count)}`;
}

/**
 * [VI] Phần trăm giảm so với giá gốc, một chữ số lẻ: "13,3%". / [EN] Discount as a percentage of list price.
 * @req I.1
 */
export function percentText(part: number, whole: number): string {
  if (whole <= 0) return "0%";
  const value = Math.round((part * 1000) / whole) / 10;
  return `${String(value).replace(".", ",")}%`;
}

/** [VI] Lý do thao tác học phí không được (phía giao diện). / [EN] Tuition failure reasons (UI side). */
export type TuitionFailureReason =
  | "forbidden"
  | "not_found"
  | "conflict"
  | "closed"
  | "cash_disabled"
  | "kind_invalid"
  | "reason_required"
  | "note_too_long"
  | "has_payments"
  | "pending_exists"
  | "amount_invalid"
  | "too_much"
  | "already_paid"
  | "date_invalid"
  | "not_later"
  | "past"
  | "too_far"
  | "unavailable";

/**
 * [VI] Lời báo khi thao tác học phí không được. / [EN] Notice when a tuition action fails.
 * @req I.2
 */
export function noticeForTuitionFailure(reason: TuitionFailureReason): Notice {
  switch (reason) {
    case "amount_invalid":
      return {
        tone: "warning",
        title: "Số tiền chưa đúng.",
        body: "Gõ số nguyên đồng, ví dụ 1.500.000.",
      };
    case "too_much":
      return {
        tone: "warning",
        title: "Số tiền lớn hơn số còn phải đóng.",
        body: "Chỉ ghi nhận tới đúng số còn thiếu.",
      };
    case "already_paid":
      return { tone: "info", title: "Đợt này đã đóng đủ.", body: "Không cần ghi nhận thêm." };
    case "cash_disabled":
      return {
        tone: "warning",
        title: "Trung tâm đang tắt thu tiền mặt.",
        body: "Chủ trung tâm bật lại trong cài đặt học phí.",
      };
    case "date_invalid":
      return { tone: "warning", title: "Chọn ngày hạn mới." };
    case "not_later":
      return { tone: "warning", title: "Hạn mới phải sau hạn hiện tại." };
    case "past":
      return { tone: "warning", title: "Hạn mới không được trước hôm nay." };
    case "too_far":
      return { tone: "warning", title: "Chỉ gia hạn tối đa 180 ngày tính từ hôm nay." };
    case "reason_required":
      return {
        tone: "warning",
        title: "Cần ghi lý do (ít nhất 5 ký tự).",
        body: "Lý do được lưu lại để Chủ trung tâm xem.",
      };
    case "note_too_long":
      return { tone: "warning", title: "Ghi chú quá dài.", body: "Rút gọn rồi lưu lại." };
    case "kind_invalid":
      return { tone: "warning", title: "Chọn loại giảm giá." };
    case "has_payments":
      return {
        tone: "warning",
        title: "Khoản thu đã có tiền đóng nên không hủy được.",
        body: "Dùng hoàn phí khi HV nghỉ giữa khóa.",
      };
    case "pending_exists":
      return {
        tone: "info",
        title: "Đã có một yêu cầu cùng loại đang chờ Chủ trung tâm duyệt.",
        body: "Chờ yêu cầu đó được duyệt hoặc từ chối rồi gửi tiếp.",
      };
    case "closed":
      return {
        tone: "info",
        title: "Khoản thu này đã đóng đủ hoặc đã hủy.",
        body: "Tải lại trang để xem trạng thái mới.",
      };
    case "conflict":
      return {
        tone: "warning",
        title: "Khoản thu vừa được người khác thay đổi.",
        body: "Tải lại trang để xem số mới rồi thử lại.",
      };
    case "forbidden":
      return {
        tone: "danger",
        title: "Bạn không làm được việc này.",
        body: "Chủ trung tâm và Giáo vụ ghi nhận tiền; Chủ trung tâm duyệt các việc vượt quyền.",
      };
    case "not_found":
      return {
        tone: "warning",
        title: "Không tìm thấy khoản thu.",
        body: "Tải lại trang rồi thử lại.",
      };
    case "unavailable":
      return {
        tone: "danger",
        title: "Chưa lưu được.",
        body: "Hệ thống đang bận. Thử lại sau ít phút.",
      };
  }
}

/** [VI] Lời báo khi xong (tham số `xong`). / [EN] Success notices (`xong` param). */
export const TUITION_DONE: Readonly<Record<string, string>> = {
  "tien-mat": "Đã ghi nhận tiền mặt và tạo biên nhận.",
  "gia-han": "Đã gia hạn đợt đóng.",
  "giam-gia": "Đã áp giảm giá.",
  "gui-giam-gia": "Đã gửi yêu cầu giảm giá cho Chủ trung tâm duyệt.",
  huy: "Đã hủy khoản thu.",
  "gui-huy": "Đã gửi đề nghị hủy khoản thu cho Chủ trung tâm duyệt.",
  duyet: "Đã duyệt yêu cầu.",
  "tu-choi": "Đã từ chối yêu cầu.",
};

/** [VI] Phần của một yêu cầu cần để tóm tắt. / [EN] The parts of a request needed for a summary. */
export interface ApprovalLike {
  kind: "DISCOUNT" | "VOID";
  discountKind: ChargeDiscountKindId | null;
  amountVnd: number | null;
  percentAfter: number | null;
  studentName: string;
  className: string;
}

/**
 * [VI] Một câu tóm tắt yêu cầu chờ duyệt: "Giảm 500.000 ₫ (Học bổng) cho … · tổng giảm 30% giá gốc" hoặc "Hủy khoản
 *      thu của …". Dùng ở thẻ "Chờ duyệt" và trang chủ Chủ TT.
 * [EN] A one-line summary of a pending request, used on the approvals tab and the owner home.
 * @req I.1
 */
export function approvalSummary(row: ApprovalLike): string {
  if (row.kind === "VOID") return `Hủy khoản thu của ${row.studentName} · ${row.className}`;
  const kind = row.discountKind ? DISCOUNT_KIND[row.discountKind] : "Giảm giá";
  const percent =
    row.percentAfter === null
      ? ""
      : ` · tổng giảm ${String(row.percentAfter).replace(".", ",")}% giá gốc`;
  return `Giảm ${formatVnd(row.amountVnd ?? 0)} (${kind}) cho ${row.studentName} · ${row.className}${percent}`;
}
