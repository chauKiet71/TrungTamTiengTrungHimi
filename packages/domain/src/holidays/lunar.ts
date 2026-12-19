/**
 * [VI] Đổi ngày âm lịch Việt Nam sang dương lịch (mục S: Tết Nguyên đán, Giỗ Tổ Hùng Vương). Thuật toán thiên văn của
 *      Hồ Ngọc Đức (tính điểm sóc và trung khí theo Jean Meeus), múi giờ UTC+7 nên khớp lịch Việt Nam (có năm lệch lịch
 *      Trung Quốc). Hàm thuần, không đụng DB; giáo vụ vẫn xác nhận lại mỗi năm.
 * [EN] Converts Vietnamese lunar dates to Gregorian ones (section S: Lunar New Year, Hung Kings' day). Ho Ngoc Duc's
 *      astronomical algorithm (new moons and solar terms after Jean Meeus) at UTC+7, so it matches the Vietnamese
 *      calendar (which sometimes differs from the Chinese one). Pure, no DB; staff still confirm each year.
 * @req S
 */

const TIME_ZONE = 7;
const { floor, sin, PI } = Math;

/** [VI] Số ngày Julius của một ngày dương lịch. / [EN] Julian day number of a Gregorian date. */
function jdFromDate(day: number, month: number, year: number): number {
  const a = floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    floor((153 * m + 2) / 5) +
    365 * y +
    floor(y / 4) -
    floor(y / 100) +
    floor(y / 400) -
    32045
  );
}

/** [VI] Ngày dương lịch của một số ngày Julius. / [EN] Gregorian date of a Julian day number. */
function jdToDate(jd: number): { day: number; month: number; year: number } {
  const a = jd + 32044;
  const b = floor((4 * a + 3) / 146097);
  const c = a - floor((b * 146097) / 4);
  const d = floor((4 * c + 3) / 1461);
  const e = c - floor((1461 * d) / 4);
  const m = floor((5 * e + 2) / 153);
  return {
    day: e - floor((153 * m + 2) / 5) + 1,
    month: m + 3 - 12 * floor(m / 10),
    year: b * 100 + d - 4800 + floor(m / 10),
  };
}

/** [VI] Thời điểm sóc thứ k tính từ 1/1/1900 (ngày Julius, có phần lẻ). / [EN] The k-th new moon since 1900. */
function newMoon(k: number): number {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const dr = PI / 180;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3;
  jd1 += 0.00033 * sin((166.56 + 132.87 * t - 0.009173 * t2) * dr);
  const m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const mpr = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  let c1 = (0.1734 - 0.000393 * t) * sin(m * dr) + 0.0021 * sin(2 * dr * m);
  c1 = c1 - 0.4068 * sin(mpr * dr) + 0.0161 * sin(dr * 2 * mpr);
  c1 -= 0.0004 * sin(dr * 3 * mpr);
  c1 = c1 + 0.0104 * sin(dr * 2 * f) - 0.0051 * sin(dr * (m + mpr));
  c1 = c1 - 0.0074 * sin(dr * (m - mpr)) + 0.0004 * sin(dr * (2 * f + m));
  c1 = c1 - 0.0004 * sin(dr * (2 * f - m)) - 0.0006 * sin(dr * (2 * f + mpr));
  c1 = c1 + 0.001 * sin(dr * (2 * f - mpr)) + 0.0005 * sin(dr * (2 * mpr + m));
  const deltaT =
    t < -11
      ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
      : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return jd1 + c1 - deltaT;
}

/** [VI] Kinh độ mặt trời (radian) tại một ngày Julius. / [EN] Sun longitude (radians) at a Julian day. */
function sunLongitude(jdn: number): number {
  const t = (jdn - 2451545.0) / 36525;
  const t2 = t * t;
  const dr = PI / 180;
  const m = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  let dl = (1.9146 - 0.004817 * t - 0.000014 * t2) * sin(dr * m);
  dl = dl + (0.019993 - 0.000101 * t) * sin(dr * 2 * m) + 0.00029 * sin(dr * 3 * m);
  let l = (l0 + dl) * dr;
  l -= PI * 2 * floor(l / (PI * 2));
  return l;
}

/** [VI] Cung hoàng đạo (0–11) của mặt trời trong ngày. / [EN] The sun's 30° sector (0–11) on that day. */
function sunSector(dayNumber: number): number {
  return floor((sunLongitude(dayNumber - 0.5 - TIME_ZONE / 24) / PI) * 6);
}

/** [VI] Ngày (số Julius) của điểm sóc thứ k theo giờ VN. / [EN] Day number of the k-th new moon, Vietnam time. */
function newMoonDay(k: number): number {
  return floor(newMoon(k) + 0.5 + TIME_ZONE / 24);
}

/** [VI] Ngày đầu tháng 11 âm lịch của năm. / [EN] First day of the 11th lunar month of the year. */
function lunarMonth11(year: number): number {
  const off = jdFromDate(31, 12, year) - 2415021;
  const k = floor(off / 29.530588853);
  const nm = newMoonDay(k);
  return sunSector(nm) >= 9 ? newMoonDay(k - 1) : nm;
}

/** [VI] Vị trí tháng nhuận sau tháng 11. / [EN] Offset of the leap month after month 11. */
function leapMonthOffset(a11: number): number {
  const k = floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last: number;
  let i = 1;
  let arc = sunSector(newMoonDay(k + i));
  do {
    last = arc;
    i += 1;
    arc = sunSector(newMoonDay(k + i));
  } while (arc !== last && i < 14);
  return i - 1;
}

/**
 * [VI] Ngày dương lịch (dạng "YYYY-MM-DD") của một ngày âm lịch; `leap` cho tháng nhuận. Tháng nhuận không có thật
 *      trong năm đó thì null.
 * [EN] The Gregorian date ("YYYY-MM-DD") of a lunar date; `leap` marks a leap month. Null when that leap month does
 *      not exist that year.
 * @req S
 */
export function lunarToSolar(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  leap = false,
): string | null {
  let a11: number;
  let b11: number;
  if (lunarMonth < 11) {
    a11 = lunarMonth11(lunarYear - 1);
    b11 = lunarMonth11(lunarYear);
  } else {
    a11 = lunarMonth11(lunarYear);
    b11 = lunarMonth11(lunarYear + 1);
  }
  const k = floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = leapMonthOffset(a11);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (leap && lunarMonth !== leapMonth) return null;
    if (leap || off >= leapOff) off += 1;
  } else if (leap) {
    return null;
  }
  const { day, month, year } = jdToDate(newMoonDay(k + off) + lunarDay - 1);
  return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
