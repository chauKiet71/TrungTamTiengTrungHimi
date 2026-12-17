/**
 * [VI] Tên và thuộc tính cookie phiên. Tách riêng để proxy (chạy trước mọi trang) dùng được mà không kéo theo DB.
 *      Bản chạy thật dùng tiền tố `__Host-`: trình duyệt chỉ nhận cookie này qua HTTPS, đúng tên miền, path "/".
 * [EN] Session cookie name and attributes. Kept apart so the proxy (which runs before every page) can use it without
 *      pulling in the DB. Production uses the `__Host-` prefix: browsers accept it only over HTTPS, host-only, path "/".
 * @req 3A, 9
 * @see ADR-0005
 */
const isProduction = process.env.NODE_ENV === "production";

/** [VI] Tên cookie phiên. / [EN] Session cookie name. */
export const SESSION_COOKIE = isProduction ? "__Host-ttt_session" : "ttt_session";

/**
 * [VI] Thuộc tính cookie: JavaScript không đọc được, chỉ gửi kèm khi điều hướng cùng trang, sống tối đa 12 giờ
 *      (máy chủ vẫn tự hết phiên sớm hơn khi không hoạt động).
 * [EN] Cookie attributes: unreadable from JavaScript, sent only on same-site navigation, at most 12 hours long
 *      (the server still ends the session earlier on inactivity).
 * @req 3A
 */
export function sessionCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSeconds,
  } as const;
}
