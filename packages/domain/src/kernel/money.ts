/**
 * [VI] Tiền Việt Nam dùng chung: đọc số tiền người dùng gõ (lương GV G2-02, học phí lớp G2-03). Số tiền luôn là số
 *      nguyên đồng (ADR-0003 mục 6: `amountVnd`).
 * [EN] Shared Vietnamese money helpers: reads amounts users type (teacher pay G2-02, class fees G2-03). Amounts are
 *      always whole dong (ADR-0003 section 6: `amountVnd`).
 * @req 3C, 3D, I.1
 */

/**
 * [VI] Đọc số tiền gõ kiểu Việt Nam: "180.000", "180 000 đ", "180000" đều là 180000. Có phần lẻ hay chữ lạ thì null.
 * [EN] Reads an amount typed the Vietnamese way: "180.000", "180 000 đ", "180000" all mean 180000. Decimals or stray
 *      text give null.
 * @req 3C, 3D
 */
export function parseVndAmount(text: string): number | null {
  const cleaned = text.replace(/\s|đ|vnd|vnđ/gi, "");
  if (!/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(cleaned)) return null;
  const value = Number(cleaned.replace(/[.,]/g, ""));
  return Number.isSafeInteger(value) ? value : null;
}
