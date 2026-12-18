/**
 * [VI] Xử lý chữ cho giao diện: so khớp tìm kiếm không phân biệt dấu ("lan" tìm ra "Lân", "đ" khớp "d"), chấm điểm
 *      để kết quả khớp đầu từ lên trước, và lấy chữ cái đầu cho avatar.
 * [EN] Text helpers for the UI: accent-insensitive search matching ("lan" finds "Lân", "đ" matches "d"), scoring so
 *      word-start matches rank first, and initials for avatars.
 * @req 10
 */
import { stripAccents } from "@ttt/shared";

const segmenter = new Intl.Segmenter("vi", { granularity: "grapheme" });

/** [VI] Tách chuỗi thành từng ký tự nhìn thấy (giữ dấu tổ hợp). / [EN] Splits text into visible characters (keeps combining marks). */
const graphemes = (text: string): string[] =>
  Array.from(segmenter.segment(text), (part) => part.segment);

/**
 * [VI] Chuẩn hóa để so khớp: bỏ dấu, chữ thường, gộp khoảng trắng. / [EN] Normalises for matching: no accents,
 *      lower case, collapsed spaces.
 * @req 10
 */
export function foldText(text: string): string {
  return stripAccents(text).toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * [VI] Điểm khớp của truy vấn với một chuỗi: 0 là không khớp. Mọi từ của truy vấn phải có mặt; từ khớp ở đầu chuỗi
 *      được 3 điểm, ở đầu một từ được 2, ở giữa từ được 1.
 * [EN] How well a query matches a string; 0 means no match. Every query word must appear; a word matching at the start
 *      of the string scores 3, at the start of a word 2, inside a word 1.
 * @req 10
 */
export function matchScore(query: string, text: string): number {
  const words = foldText(query).split(" ").filter(Boolean);
  if (words.length === 0) return 0;
  const haystack = foldText(text);
  let score = 0;
  for (const word of words) {
    const at = haystack.indexOf(word);
    if (at === -1) return 0;
    if (at === 0) score += 3;
    else if (haystack.includes(` ${word}`) || /[^a-z0-9]/.test(haystack.charAt(at - 1))) score += 2;
    else score += 1;
  }
  return score;
}

/**
 * [VI] Lọc và xếp danh sách theo truy vấn (điểm cao trước, bằng điểm giữ thứ tự cũ). Truy vấn rỗng trả nguyên danh sách.
 * [EN] Filters and ranks a list by a query (higher score first, ties keep their order). An empty query returns the list.
 * @req 10
 */
export function rankByQuery<T>(
  items: readonly T[],
  query: string,
  textOf: (item: T) => string,
): T[] {
  if (foldText(query) === "") return [...items];
  return items
    .map((item, index) => ({ item, index, score: matchScore(query, textOf(item)) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}

/**
 * [VI] Hai chữ cái đầu cho avatar theo cách gọi tên Việt: lấy chữ đầu của tên đệm cuối và tên ("Nguyễn Minh Anh" → "MA").
 *      Tên một chữ thì lấy 2 ký tự đầu. Giữ nguyên dấu và chữ Hán.
 * [EN] Two-letter avatar initials the Vietnamese way: the first letter of the last middle name and the given name
 *      ("Nguyễn Minh Anh" → "MA"). A one-word name uses its first 2 characters. Accents and Chinese stay as they are.
 * @req 10
 */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1)
    return graphemes(parts[0] ?? "")
      .slice(0, 2)
      .join("")
      .toUpperCase();
  const first = graphemes(parts[parts.length - 2] ?? "")[0] ?? "";
  const last = graphemes(parts[parts.length - 1] ?? "")[0] ?? "";
  return `${first}${last}`.toUpperCase();
}
