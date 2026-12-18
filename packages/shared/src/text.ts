/**
 * [VI] Xử lý chữ tiếng Việt dùng chung: bỏ dấu (SMS không dấu ở G1-10, gợi ý tên đăng nhập ở G1-11).
 * [EN] Shared Vietnamese text helpers: accent stripping (unaccented SMS in G1-10, username suggestions in G1-11).
 * @req 3A
 */

/**
 * [VI] Bỏ dấu tiếng Việt, đổi đ/Đ thành d/D. "Lê Bảo An" → "Le Bao An".
 * [EN] Removes Vietnamese accents and maps đ/Đ to d/D. "Lê Bảo An" → "Le Bao An".
 * @req 3A
 */
export function stripAccents(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

/**
 * [VI] Chuẩn hóa chữ để tìm không dấu (G2-01): NFC, bỏ dấu, chữ thường, gộp khoảng trắng. Khớp với hàm SQL
 *      `ttt_search_text` mà trigger dùng để điền cột `searchName`, nên "Nguyen  van" tìm ra "Nguyễn Văn".
 * [EN] Normalises text for accent-free search (G2-01): NFC, accents removed, lower case, collapsed spaces. Matches the
 *      SQL function `ttt_search_text` the trigger uses to fill `searchName`, so "Nguyen  van" finds "Nguyễn Văn".
 * @req 3B, 10
 */
export function toSearchText(text: string): string {
  return stripAccents(text.normalize("NFC")).toLowerCase().replace(/\s+/g, " ").trim();
}
