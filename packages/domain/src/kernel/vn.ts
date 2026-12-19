/**
 * [VI] Luật thuần về ngày và số điện thoại ở Việt Nam, dùng chung cho các module (HV G1-10, GV G2-02): ngày hôm nay theo
 *      giờ VN, đọc ngày `YYYY-MM-DD`, chuẩn hóa số di động. Không đụng DB hay mạng, chạy được cả trên trình duyệt.
 * [EN] Pure rules for Vietnamese dates and phone numbers, shared by modules (students G1-10, teachers G2-02): today in
 *      VN time, `YYYY-MM-DD` parsing, mobile number normalisation. No DB or network; runs in the browser too.
 * @req 3A, 3B, 3C
 */

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * [VI] Ngày hôm nay ở Việt Nam (UTC+7, không đổi giờ), dạng nửa đêm UTC như cột `@db.Date`.
 * [EN] Today's date in Vietnam (UTC+7, no DST), as UTC midnight like a `@db.Date` column.
 * @req 3A
 */
export function vnToday(now: Date): Date {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

/**
 * [VI] Đọc chuỗi `YYYY-MM-DD` thành ngày (nửa đêm UTC); sai dạng hoặc ngày không có thật thì null.
 * [EN] Parses `YYYY-MM-DD` into a date (UTC midnight); malformed or impossible dates give null.
 * @req 3A
 */
export function parseIsoDate(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

/**
 * [VI] Chuẩn hóa số di động Việt Nam về dạng 10 số bắt đầu bằng 0: bỏ khoảng trắng, chấm, gạch; +84/84 thành 0.
 *      Không hợp lệ thì trả null. "+84 90 123 4567" → "0901234567".
 * [EN] Normalises a Vietnamese mobile number to 10 digits starting with 0: drops spaces, dots, dashes; +84/84 becomes 0.
 *      Returns null when invalid. "+84 90 123 4567" → "0901234567".
 * @req 3A, 3B
 */
export function normalizeVnPhone(raw: string): string | null {
  let digits = raw.replace(/[\s.()-]/g, "");
  if (digits.startsWith("+84")) digits = `0${digits.slice(3)}`;
  else if (/^84\d{9}$/.test(digits)) digits = `0${digits.slice(2)}`;
  return /^0[35789]\d{8}$/.test(digits) ? digits : null;
}
