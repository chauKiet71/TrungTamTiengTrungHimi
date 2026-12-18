/**
 * [VI] Lời nhắn tiếng Việt cho màn hình đăng nhập và cách ghi lý do hết phiên lên URL (`?ly-do=het-phien`).
 *      Hàm thuần, chạy được cả ở máy chủ lẫn trình duyệt, để giao diện và test dùng chung một nguồn chữ.
 *      Không nói tên đăng nhập có tồn tại hay không: tên sai và mật khẩu sai dùng cùng một câu.
 * [EN] Vietnamese copy for the sign-in screen and how a session-end reason is written to the URL (`?ly-do=het-phien`).
 *      Pure functions that run on server and browser, so the UI and tests share one source of text.
 *      Never says whether a username exists: unknown name and wrong password share one sentence.
 * @req 3A
 */

/** [VI] Lý do phiên kết thúc, như module accounts trả về. / [EN] Session end reasons as the accounts module returns them. */
export type EndReason =
  | "SIGNED_OUT"
  | "IDLE"
  | "EXPIRED"
  | "ACCOUNT_LOCKED"
  | "ACCOUNT_DEACTIVATED"
  | "PASSWORD_CHANGED"
  | "PASSWORD_RESET"
  | "TWO_FACTOR_RESET";

const END_REASON_PARAM: Record<EndReason, string> = {
  SIGNED_OUT: "da-dang-xuat",
  IDLE: "het-phien",
  EXPIRED: "het-han",
  ACCOUNT_LOCKED: "bi-khoa",
  ACCOUNT_DEACTIVATED: "ngung-hoat-dong",
  PASSWORD_CHANGED: "doi-mat-khau",
  PASSWORD_RESET: "dat-lai-mat-khau",
  TWO_FACTOR_RESET: "dat-lai-2fa",
};

/** [VI] Một lời nhắn có giọng điệu. / [EN] A message with a tone. */
export interface Notice {
  tone: "info" | "warning" | "danger";
  title: string;
  body?: string;
}

const END_NOTICE: Record<EndReason, Notice> = {
  SIGNED_OUT: { tone: "info", title: "Bạn đã đăng xuất." },
  IDLE: {
    tone: "info",
    title: "Bạn đã được đăng xuất vì không hoạt động.",
    body: "Để bảo vệ tài khoản, hệ thống tự đăng xuất sau một thời gian không thao tác. Đăng nhập lại để tiếp tục.",
  },
  EXPIRED: {
    tone: "info",
    title: "Phiên làm việc đã hết hạn.",
    body: "Mỗi phiên dùng được tối đa 12 giờ. Đăng nhập lại để tiếp tục.",
  },
  ACCOUNT_LOCKED: {
    tone: "danger",
    title: "Tài khoản đã bị khóa.",
    body: "Liên hệ trung tâm để được hỗ trợ.",
  },
  ACCOUNT_DEACTIVATED: { tone: "danger", title: "Tài khoản không còn hoạt động." },
  PASSWORD_CHANGED: {
    tone: "info",
    title: "Mật khẩu vừa được đổi.",
    body: "Đăng nhập lại bằng mật khẩu mới.",
  },
  // [VI] G1-11: admin đặt lại thay người dùng. / [EN] G1-11: an admin reset it for the user.
  PASSWORD_RESET: {
    tone: "info",
    title: "Mật khẩu đã được trung tâm đặt lại.",
    body: "Đăng nhập bằng mật khẩu tạm trung tâm đưa cho bạn, rồi đặt mật khẩu mới.",
  },
  TWO_FACTOR_RESET: {
    tone: "info",
    title: "Xác thực hai lớp đã được đặt lại.",
    body: "Đăng nhập lại và bật xác thực hai lớp với điện thoại mới.",
  },
};

/**
 * [VI] Lý do → tham số URL. / [EN] Reason → URL parameter.
 * @req 3A
 */
export function endReasonToParam(reason: EndReason): string {
  return END_REASON_PARAM[reason];
}

/**
 * [VI] Tham số URL → lời nhắn. Giá trị lạ thì không hiện gì (không phản chiếu chữ tùy ý lên trang).
 * [EN] URL parameter → notice. Unknown values show nothing (arbitrary text is never reflected onto the page).
 * @req 3A
 */
export function noticeForParam(param: string | undefined): Notice | undefined {
  const reason = (Object.keys(END_REASON_PARAM) as EndReason[]).find(
    (key) => END_REASON_PARAM[key] === param,
  );
  return reason ? END_NOTICE[reason] : undefined;
}

/** [VI] Lỗi đăng nhập trả về form. / [EN] Sign-in failure handed back to the form. */
export type SignInFailure =
  | { reason: "invalid_input" | "unavailable" }
  | { reason: "invalid_credentials"; failuresLeft: number }
  | { reason: "locked_out" | "too_many_attempts"; retryAfterSeconds: number }
  | { reason: "pending_consent" | "account_locked" | "account_deactivated" | "no_role" };

/**
 * [VI] Lỗi đăng nhập → lời nhắn. Chỉ báo số lần thử còn lại khi còn 2 lần trở xuống, để không dọa người gõ nhầm một lần.
 * [EN] Sign-in failure → notice. Attempts left are shown only at 2 or fewer, so a single typo does not alarm anyone.
 * @req 3A
 */
export function noticeForFailure(failure: SignInFailure): Notice {
  switch (failure.reason) {
    case "invalid_input":
      return { tone: "warning", title: "Nhập tên đăng nhập và mật khẩu." };
    case "invalid_credentials":
      return {
        tone: "danger",
        title: "Tên đăng nhập hoặc mật khẩu không đúng.",
        body:
          failure.failuresLeft <= 2
            ? `Còn ${String(failure.failuresLeft)} lần thử, sai tiếp sẽ bị tạm khóa 15 phút.`
            : undefined,
      };
    case "locked_out": {
      const minutes = Math.max(1, Math.ceil(failure.retryAfterSeconds / 60));
      return {
        tone: "danger",
        title: "Tài khoản tạm khóa do nhập sai nhiều lần.",
        body: `Thử lại sau ${String(minutes)} phút. Quên mật khẩu thì liên hệ Giáo vụ để đặt lại.`,
      };
    }
    case "too_many_attempts": {
      const minutes = Math.max(1, Math.ceil(failure.retryAfterSeconds / 60));
      return {
        tone: "danger",
        title: "Có quá nhiều lần đăng nhập sai từ mạng này.",
        body: `Tạm dừng để bảo vệ tài khoản. Thử lại sau ${String(minutes)} phút, hoặc liên hệ Giáo vụ nếu cần gấp.`,
      };
    }
    case "pending_consent":
      return {
        tone: "warning",
        title: "Tài khoản chưa được kích hoạt.",
        body: "Học viên dưới 18 tuổi cần sự đồng ý của phụ huynh. Liên hệ Giáo vụ để hoàn tất.",
      };
    case "account_locked":
      return {
        tone: "danger",
        title: "Tài khoản đang bị khóa.",
        body: "Liên hệ trung tâm để được hỗ trợ.",
      };
    case "account_deactivated":
      return { tone: "danger", title: "Tài khoản không còn hoạt động." };
    case "no_role":
      return {
        tone: "warning",
        title: "Tài khoản chưa được phân vai trò.",
        body: "Liên hệ Giáo vụ để được cấp quyền.",
      };
    case "unavailable":
      return {
        tone: "warning",
        title: "Hệ thống đang bận.",
        body: "Thử lại sau ít phút. Nếu vẫn lỗi, báo cho trung tâm.",
      };
  }
}

/**
 * [VI] Đường dẫn quay về sau khi đăng nhập. Chỉ nhận đường dẫn nội bộ (`/…`), chặn `//evil.com` và `/\evil.com`
 *      để không ai dùng trang đăng nhập chuyển người dùng sang trang lừa đảo.
 * [EN] Where to go after signing in. Only internal paths (`/…`) are accepted; `//evil.com` and `/\evil.com` are
 *      refused so the sign-in page cannot be used to bounce users to a phishing site.
 * @req 3A, 9
 */
export function safeNextPath(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 512) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(raw)) return "/";
  if (raw === "/dang-nhap" || raw.startsWith("/dang-nhap?")) return "/";
  return raw;
}
