/**
 * [VI] Luật thuần của lương GV (3J, G6-02): tháng lương theo giờ Việt Nam, chọn mức lương đang áp dụng vào ngày dạy,
 *      tiền một buổi (theo giờ: đơn giá × phút / 60, làm tròn đồng; theo buổi: đơn giá), cộng theo GV, khi nào được chốt
 *      (tháng đã qua hết). Chỉ buổi đã được Giáo vụ xác nhận mới được đưa vào đây. Không đụng DB.
 * [EN] Pure teacher payroll rules (3J, G6-02): payroll months in Vietnam time, picking the rate in force on the teaching
 *      day, one session's pay (hourly: rate × minutes / 60, rounded to the dong; per session: the rate), totals per
 *      teacher, and when a month may be closed (once it is fully over). Only staff-confirmed sessions are fed in. No DB.
 * @req 3J
 */

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** [VI] Đơn vị tính lương. / [EN] Pay unit. */
export type PayUnit = "HOUR" | "SESSION";

/** [VI] Một mức lương có ngày áp dụng. / [EN] A pay rate with its effective day. */
export interface RateEntry {
  unit: PayUnit;
  amountVnd: number;
  effectiveFrom: Date;
}

/** [VI] Một buổi đã xác nhận đưa vào tính lương. / [EN] A confirmed session fed into payroll. */
export interface PaySession {
  sessionId: string;
  classId: string;
  teacherId: string | null;
  startsAt: Date;
  endsAt: Date;
}

/** [VI] Một buổi đã tính tiền. / [EN] One priced session. */
export interface PayItem extends PaySession {
  minutes: number;
  unit: PayUnit | null;
  rateVnd: number | null;
  amountVnd: number;
}

/** [VI] Lương một GV trong tháng. / [EN] One teacher's pay for the month. */
export interface PayLine {
  teacherId: string;
  sessions: number;
  minutes: number;
  /** [VI] Số buổi chưa có mức lương (không tính tiền). / [EN] Sessions without a rate (unpaid). */
  unpriced: number;
  amountVnd: number;
  items: PayItem[];
}

/**
 * [VI] Đọc tháng dạng "YYYY-MM" thành ngày đầu tháng (nửa đêm UTC của ngày lịch); sai dạng thì null.
 * [EN] Reads a "YYYY-MM" month as its first day (UTC midnight of the calendar day); null when malformed.
 * @req 3J
 */
export function parseMonth(raw: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})$/.exec(raw?.trim() ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return new Date(Date.UTC(year, month - 1, 1));
}

/**
 * [VI] Tháng (ngày đầu tháng) chứa thời điểm `at` theo giờ Việt Nam. / [EN] The month (first day) containing `at` in
 *      Vietnam time.
 * @req 3J
 */
export function monthOf(at: Date): Date {
  const vn = new Date(at.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), 1));
}

/**
 * [VI] Tháng liền trước/sau. / [EN] The month before/after.
 * @req 3J
 */
export function shiftMonth(month: Date, by: number): Date {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + by, 1));
}

/**
 * [VI] Khoảng thời điểm [from, to) của một tháng theo giờ Việt Nam (0 giờ ngày 1 tới 0 giờ ngày 1 tháng sau).
 * [EN] The [from, to) instants of a month in Vietnam time (00:00 on the 1st to 00:00 on the next 1st).
 * @req 3J
 */
export function monthRange(month: Date): { from: Date; to: Date } {
  return {
    from: new Date(month.getTime() - VN_OFFSET_MS),
    to: new Date(shiftMonth(month, 1).getTime() - VN_OFFSET_MS),
  };
}

/**
 * [VI] "YYYY-MM" của một tháng (cho đường dẫn). / [EN] A month as "YYYY-MM" (for links).
 * @req 3J
 */
export function monthKey(month: Date): string {
  return `${String(month.getUTCFullYear())}-${String(month.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * [VI] Chốt được tháng khi tháng đã qua hết theo giờ VN (để không sót buổi cuối tháng).
 * [EN] A month may be closed once it is fully over in Vietnam time (so no late-month session is missed).
 * @req 3J
 */
export function canCloseMonth(month: Date, now: Date): boolean {
  return now.getTime() >= monthRange(month).to.getTime();
}

/**
 * [VI] Ngày lịch Việt Nam (nửa đêm UTC) của một thời điểm. / [EN] The Vietnam calendar day (UTC midnight) of an instant.
 * @req 3J
 */
function vnDay(at: Date): Date {
  const vn = new Date(at.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()));
}

/**
 * [VI] Mức lương đang áp dụng vào một ngày: mức có ngày áp dụng gần nhất không sau ngày đó. `history` sắp mới trước.
 * [EN] The rate in force on a day: the latest one effective on or before it. `history` is newest first.
 * @req 3J
 */
export function rateOn(history: readonly RateEntry[], day: Date): RateEntry | null {
  return history.find((entry) => entry.effectiveFrom.getTime() <= day.getTime()) ?? null;
}

/**
 * [VI] Tiền một buổi: theo giờ thì đơn giá × phút / 60 (làm tròn tới đồng), theo buổi thì đúng đơn giá.
 * [EN] One session's pay: hourly is rate × minutes / 60 (rounded to the dong), per session is the rate itself.
 * @req 3J
 */
export function sessionPay(minutes: number, rate: Pick<RateEntry, "unit" | "amountVnd">): number {
  if (rate.unit === "SESSION") return rate.amountVnd;
  return Math.round((rate.amountVnd * minutes) / 60);
}

/**
 * [VI] Tính lương tháng từ các buổi đã xác nhận: mỗi buổi lấy mức lương của GV dạy buổi đó vào ngày dạy; buổi không có
 *      GV bị bỏ; buổi GV chưa có mức lương thì tính 0 đồng và đếm vào "chưa có đơn giá" để Chủ TT bổ sung trước khi chốt.
 *      Kết quả sắp theo GV (theo thứ tự xuất hiện), buổi theo giờ bắt đầu.
 * [EN] Computes a month's pay from confirmed sessions: each session uses its teacher's rate on the teaching day;
 *      sessions without a teacher are skipped; sessions whose teacher has no rate pay 0 and count as "unpriced" so the
 *      owner can add a rate before closing. Lines follow first appearance; items are by start time.
 * @req 3J
 */
export function computePayroll(
  sessions: readonly PaySession[],
  rates: ReadonlyMap<string, readonly RateEntry[]>,
): { lines: PayLine[]; totalVnd: number } {
  const byTeacher = new Map<string, PayLine>();
  const sorted = [...sessions].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  for (const session of sorted) {
    if (!session.teacherId) continue;
    const minutes = Math.max(
      0,
      Math.round((session.endsAt.getTime() - session.startsAt.getTime()) / 60_000),
    );
    const rate = rateOn(rates.get(session.teacherId) ?? [], vnDay(session.startsAt));
    const amountVnd = rate ? sessionPay(minutes, rate) : 0;
    const line = byTeacher.get(session.teacherId) ?? {
      teacherId: session.teacherId,
      sessions: 0,
      minutes: 0,
      unpriced: 0,
      amountVnd: 0,
      items: [],
    };
    line.sessions += 1;
    line.minutes += minutes;
    if (!rate) line.unpriced += 1;
    line.amountVnd += amountVnd;
    line.items.push({
      ...session,
      minutes,
      unit: rate?.unit ?? null,
      rateVnd: rate?.amountVnd ?? null,
      amountVnd,
    });
    byTeacher.set(session.teacherId, line);
  }
  const lines = [...byTeacher.values()];
  return { lines, totalVnd: lines.reduce((sum, line) => sum + line.amountVnd, 0) };
}
