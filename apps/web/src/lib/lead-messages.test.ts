/**
 * [VI] Test chữ và hàm thuần của trang "Tuyển sinh" (G2B-01). / [EN] Tests for the Enrolment page copy and helpers.
 * @req Q, 10
 */
import { LEAD_STATUSES } from "@ttt/domain/leads/client";
import { describe, expect, it } from "vitest";
import {
  appointmentFieldError,
  nextHourSlot,
  noticeForAppointment,
  noticeForAppointmentClose,
  noticeForPlacement,
  percentText,
  placementFieldError,
  seatsText,
  leadDay,
  leadFieldError,
  leadHref,
  leadsHref,
  leadWhen,
  noticeForLeadSave,
  noticeForLeadStatus,
  purgeText,
  statusOfSlug,
  STATUS_SLUG,
} from "./lead-messages";

describe("lead messages", () => {
  it("maps every status slug both ways and ignores unknown slugs", () => {
    for (const status of LEAD_STATUSES) expect(statusOfSlug(STATUS_SLUG[status])).toBe(status);
    expect(statusOfSlug("la")).toBeUndefined();
    expect(statusOfSlug(undefined)).toBeUndefined();
  });

  it("builds list and detail links", () => {
    expect(leadsHref({})).toBe("/quan-tri/tuyen-sinh");
    expect(leadsHref({ status: "SCHEDULED", mine: true, q: "lan", page: 2 })).toBe(
      "/quan-tri/tuyen-sinh?trang-thai=da-hen&cua-toi=1&q=lan&trang=2",
    );
    expect(leadsHref({ page: 1 })).toBe("/quan-tri/tuyen-sinh");
    expect(leadHref("abc")).toBe("/quan-tri/tuyen-sinh/abc");
    expect(leadHref("abc", "da-luu")).toBe("/quan-tri/tuyen-sinh/abc?xong=da-luu");
  });

  it("explains field errors in plain words", () => {
    expect(leadFieldError("phone", "contact_required")).toContain("số điện thoại hoặc email");
    expect(leadFieldError("consentMethod", "required")).toContain("đồng ý");
    expect(leadFieldError("phone", "invalid")).toContain("0912345678");
    expect(leadFieldError("fullName", "required")).toBe("Chưa điền họ và tên.");
  });

  it("shows the twin lead on a duplicate and a calm notice on conflicts", () => {
    const notice = noticeForLeadSave("duplicate", { code: "TS-000004", fullName: "Lan" });
    expect(notice.title).toContain("TS-000004");
    expect(notice.body).toContain("Vẫn lưu");
    expect(noticeForLeadStatus("conflict").tone).toBe("warning");
    expect(noticeForLeadStatus("reason_required").title).toContain("lý do");
  });

  it("formats dates in Vietnam time and states the purge date", () => {
    const late = new Date("2026-12-20T18:30:00Z");
    expect(leadDay(late)).toBe("21/12/2026");
    expect(leadWhen(late)).toBe("01:30 · 21/12/2026");
    expect(purgeText(new Date("2027-12-20T03:00:00Z"))).toContain("20/12/2027");
    expect(purgeText(null)).toContain("Đã đăng ký");
  });

  it("explains booking errors and failures (G2B-02)", () => {
    expect(appointmentFieldError("day", "past")).toBe("Giờ hẹn đã qua, chọn giờ muộn hơn.");
    expect(appointmentFieldError("day", "too_far")).toContain("180 ngày");
    expect(appointmentFieldError("assigneeId", "required")).toBe("Chọn người được nhắc.");
    expect(appointmentFieldError("time", "invalid")).toContain("18:30");
    expect(noticeForAppointment("too_many").title).toContain("10 lịch");
    expect(noticeForAppointmentClose("closed").tone).toBe("warning");
  });

  it("suggests the next whole hour in Vietnam time", () => {
    expect(nextHourSlot(new Date("2026-12-20T03:20:00Z"))).toEqual({
      day: "2026-12-20",
      time: "11:00",
    });
    expect(nextHourSlot(new Date("2026-12-20T16:59:00Z"))).toEqual({
      day: "2026-12-21",
      time: "00:00",
    });
  });

  it("explains placement errors and seats (G2B-03)", () => {
    expect(placementFieldError("listening", "no_score")).toBe("Nhập điểm ít nhất một kỹ năng.");
    expect(placementFieldError("speaking", "invalid")).toBe("Điểm là số nguyên từ 0 đến 100.");
    expect(placementFieldError("level", "required")).toBe("Chọn trình độ đề xuất.");
    expect(noticeForPlacement("locked").tone).toBe("info");
    expect(seatsText(1)).toBe("Còn 1 chỗ cuối");
    expect(seatsText(4)).toBe("Còn 4 chỗ");
  });
});

describe("báo cáo tuyển sinh / enrolment report (G2B-06)", () => {
  it("formats rates as rounded percents, a dash when there are none", () => {
    expect(percentText(null)).toBe("—");
    expect(percentText(0)).toBe("0%");
    expect(percentText(2 / 3)).toBe("67%");
    expect(percentText(1)).toBe("100%");
  });
});
