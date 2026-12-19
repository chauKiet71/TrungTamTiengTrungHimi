/**
 * [VI] Test chữ trang chủ (G2-10): so doanh thu tháng, màu và chữ chuyên cần, tỷ lệ gộp theo buổi, ngày giờ Việt Nam,
 *      tài liệu mới, giờ buổi học.
 * [EN] Tests for the home page text (G2-10): monthly revenue trend, attendance colour and text, rate across sessions,
 *      Vietnam dates, fresh materials, lesson timing.
 * @req 10, 3F, I.2
 */
import { describe, expect, it } from "vitest";
import {
  homeDoneHref,
  isFreshMaterial,
  lessonWhen,
  monthTrend,
  overallRate,
  rateText,
  rateTone,
  vnLongDate,
  vnMonthLabel,
} from "./home-messages";

describe("home messages", () => {
  it("so doanh thu với tháng trước / compares revenue with last month", () => {
    expect(monthTrend(11_200_000, 10_000_000)).toEqual({
      text: "+12% so với tháng trước",
      tone: "success",
    });
    expect(monthTrend(7_500_000, 10_000_000)).toEqual({
      text: "-25% so với tháng trước",
      tone: "warning",
    });
    expect(monthTrend(10_000_000, 10_000_000).text).toBe("Bằng tháng trước");
    expect(monthTrend(5_000_000, 0).text).toBe("Tháng trước chưa thu khoản nào");
    expect(monthTrend(0, 0).text).toBe("Chưa thu khoản nào");
  });

  it("màu và chữ chuyên cần / attendance colour and text", () => {
    expect(rateTone(85)).toBe("success");
    expect(rateTone(84)).toBe("warning");
    expect(rateTone(70)).toBe("warning");
    expect(rateTone(69)).toBe("danger");
    expect(rateTone(null)).toBe("neutral");
    expect(rateText(92)).toBe("92%");
    expect(rateText(null)).toBe("Chưa điểm danh");
  });

  it("gộp tỷ lệ theo số buổi, không lấy trung bình % / rate by sessions, not average of %", () => {
    expect(
      overallRate([
        { counts: { present: 9, late: 0, total: 10 } },
        { counts: { present: 0, late: 1, total: 2 } },
      ]),
    ).toBe(83);
    expect(overallRate([{ counts: { present: 0, late: 0, total: 0 } }])).toBeNull();
    expect(overallRate([])).toBeNull();
  });

  it("ngày giờ Việt Nam / Vietnam dates", () => {
    // [VI] 17:30 UTC ngày 19/12 = 00:30 ngày 20/12 giờ VN. / [EN] 17:30 UTC 19 Dec = 00:30 20 Dec in Vietnam.
    const lateNight = new Date("2026-12-19T17:30:00Z");
    expect(vnLongDate(lateNight)).toBe("Chủ Nhật, 20/12/2026");
    expect(vnMonthLabel(new Date("2026-11-30T18:00:00Z"))).toBe("tháng 12/2026");
    expect(homeDoneHref("tu-choi")).toBe("/?xong=tu-choi");
  });

  it("tài liệu mới trong 7 ngày / materials new within 7 days", () => {
    const now = new Date("2026-12-20T03:00:00Z");
    expect(isFreshMaterial(new Date("2026-12-14T03:00:00Z"), now)).toBe(true);
    expect(isFreshMaterial(new Date("2026-12-13T02:59:00Z"), now)).toBe(false);
    expect(isFreshMaterial(null, now)).toBe(false);
  });

  it("giờ buổi học / lesson timing", () => {
    const now = new Date("2026-12-20T03:00:00Z"); // 10:00 VN
    const at = (iso: string) => new Date(iso);
    expect(lessonWhen(at("2026-12-20T02:30:00Z"), at("2026-12-20T04:00:00Z"), now)).toBe(
      "Đang học",
    );
    expect(lessonWhen(at("2026-12-20T03:25:00Z"), at("2026-12-20T05:00:00Z"), now)).toBe(
      "Còn 25 phút",
    );
    expect(lessonWhen(at("2026-12-20T11:00:00Z"), at("2026-12-20T12:30:00Z"), now)).toBe("Hôm nay");
    // [VI] 18:00 UTC 20/12 = 01:00 ngày 21/12 giờ VN. / [EN] 18:00 UTC 20 Dec = 01:00 21 Dec in Vietnam.
    expect(lessonWhen(at("2026-12-20T18:00:00Z"), at("2026-12-20T19:00:00Z"), now)).toBe(
      "Ngày mai",
    );
    expect(lessonWhen(at("2026-12-23T03:00:00Z"), at("2026-12-23T04:30:00Z"), now)).toBeNull();
  });
});
