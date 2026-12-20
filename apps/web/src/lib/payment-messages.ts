/**
 * [VI] Chữ và đường dẫn của trang chuyển khoản học phí (I.5, G2-15): link trang thanh toán và link hỏi trạng thái,
 *      nhịp hỏi lại 3 giây, số tài khoản chia nhóm 4 số cho dễ đọc, số tiền dạng chữ số để chép vào app ngân hàng.
 * [EN] Copy and links for the tuition transfer page (I.5, G2-15): payment page and status links, the 3-second poll
 *      interval, account numbers grouped by 4 for reading, amounts as plain digits for pasting into banking apps.
 * @req I.5, 10
 */

/** [VI] Nhịp hỏi lại trạng thái khi trang đang mở. / [EN] Status poll interval while the page is visible. */
export const TRANSFER_POLL_MS = 3000;

/**
 * [VI] Khi đã nối realtime (G4-08) thì chỉ hỏi lại thưa để phòng tín hiệu bị lỡ.
 * [EN] With realtime connected (G4-08) the page only polls rarely, in case a signal was missed.
 */
export const TRANSFER_SAFETY_POLL_MS = 30_000;

/**
 * [VI] Trang chuyển khoản của một đợt. / [EN] The transfer page of one installment.
 * @req I.5
 */
export function transferHref(installmentId: string): string {
  return `/hoc-phi/thanh-toan/${installmentId}`;
}

/**
 * [VI] Đường dẫn hỏi trạng thái của một đợt (JSON). / [EN] The status endpoint of one installment (JSON).
 * @req I.5
 */
export function transferStatusHref(installmentId: string): string {
  return `${transferHref(installmentId)}/trang-thai`;
}

/**
 * [VI] Số tài khoản chia nhóm 4 số: "0123 4567 89". / [EN] Account number in groups of 4: "0123 4567 89".
 * @req I.5, 10
 */
export function groupAccount(accountNumber: string): string {
  return accountNumber.replace(/(.{4})(?=.)/g, "$1 ");
}

/**
 * [VI] Số tiền dạng chữ số trơn để dán vào app ngân hàng. / [EN] The amount as plain digits for banking apps.
 * @req I.5
 */
export function amountDigits(amountVnd: number): string {
  return String(Math.round(amountVnd));
}

/**
 * [VI] Nhãn đọc màn hình cho mã QR. / [EN] Screen-reader label for the QR code.
 * @req I.5, 10
 */
export function qrLabel(bankShort: string, code: string): string {
  return `Mã QR chuyển khoản tới ${bankShort}, nội dung ${code}`;
}
