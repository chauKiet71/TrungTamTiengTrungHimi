/**
 * [VI] Test luật tuyển sinh (G2B-01): kiểm hồ sơ lead, đọc lựa chọn theo nhãn không dấu, chuyển trạng thái, hạn xóa 12
 *      tháng, mã lead.
 * [EN] Enrolment rule tests (G2B-01): lead profile checks, accent-free label matching, status moves, the 12-month
 *      purge and lead codes.
 * @req Q, 8.1
 */
import { describe, expect, it } from "vitest";
import {
  LEAD_NEED_LABEL,
  LEAD_SOURCE_LABEL,
  leadCode,
  matchChoice,
  parseLeadInput,
  purgeDate,
  retentionCutoff,
  statusMove,
  type LeadInput,
} from "./rules";

const TODAY = new Date("2026-12-20T00:00:00Z");

const base: LeadInput = {
  fullName: "  Trần   Thị Mai ",
  phone: "+84 912 345 678",
  email: "",
  birthYear: "1998",
  source: "FACEBOOK",
  need: "COMMUNICATION",
  preferredTime: "Tối T3, T5",
  note: "",
  assigneeId: "",
  consentMethod: "PHONE",
};

describe("parseLeadInput", () => {
  it("chuẩn hóa họ tên và SĐT / normalises name and phone", () => {
    const parsed = parseLeadInput(base, TODAY);
    expect(parsed).toEqual({
      ok: true,
      value: {
        fullName: "Trần Thị Mai",
        phone: "0912345678",
        email: null,
        birthYear: 1998,
        source: "FACEBOOK",
        need: "COMMUNICATION",
        preferredTime: "Tối T3, T5",
        note: null,
        assigneeId: null,
        consentMethod: "PHONE",
      },
    });
  });

  it("cần SĐT hoặc email / requires a phone or an email", () => {
    const parsed = parseLeadInput({ ...base, phone: "", email: "" }, TODAY);
    expect(parsed).toEqual({ ok: false, errors: { phone: "contact_required" } });
    const byEmail = parseLeadInput({ ...base, phone: "", email: "Mai@Example.com" }, TODAY);
    expect(byEmail.ok && byEmail.value.email).toBe("mai@example.com");
  });

  it("bắt buộc ghi nhận cách đồng ý lưu dữ liệu / requires the consent method", () => {
    expect(parseLeadInput({ ...base, consentMethod: "" }, TODAY)).toEqual({
      ok: false,
      errors: { consentMethod: "required" },
    });
  });

  it("báo lỗi từng ô / reports each bad field", () => {
    const parsed = parseLeadInput(
      {
        ...base,
        fullName: "A",
        phone: "12345",
        email: "khong-phai-email",
        birthYear: "2025",
        source: "TIVI",
        need: "",
        assigneeId: "abc",
        preferredTime: "x".repeat(121),
      },
      TODAY,
    );
    expect(parsed).toEqual({
      ok: false,
      errors: {
        fullName: "too_short",
        phone: "invalid",
        email: "invalid",
        birthYear: "range",
        source: "invalid",
        need: "required",
        assigneeId: "invalid",
        preferredTime: "too_long",
      },
    });
  });
});

describe("matchChoice", () => {
  it("nhận mã hoặc nhãn, bỏ qua dấu và hoa thường / accepts code or label, accents and case ignored", () => {
    expect(matchChoice("walk_in", LEAD_SOURCE_LABEL)).toBe("WALK_IN");
    expect(matchChoice("den  truc tiep", LEAD_SOURCE_LABEL)).toBe("WALK_IN");
    expect(matchChoice("Người quen giới thiệu", LEAD_SOURCE_LABEL)).toBe("REFERRAL");
    expect(matchChoice("hsk", LEAD_NEED_LABEL)).toBe("HSK");
    expect(matchChoice("Đi chợ", LEAD_NEED_LABEL)).toBeNull();
    expect(matchChoice("  ", LEAD_NEED_LABEL)).toBeNull();
  });
});

describe("statusMove", () => {
  it("không đặt tay Đã đăng ký, lead đã đăng ký thì khóa / no manual enrol; enrolled is locked", () => {
    expect(statusMove("TRIED", "ENROLLED", null)).toBe("manual_enroll");
    expect(statusMove("ENROLLED", "CONTACTED", null)).toBe("locked");
  });

  it("Không đăng ký cần lý do hợp lệ / lost needs a valid reason", () => {
    expect(statusMove("CONTACTED", "LOST", null)).toBe("reason_required");
    expect(statusMove("CONTACTED", "LOST", "WEATHER")).toBe("invalid");
    expect(statusMove("CONTACTED", "LOST", "PRICE")).toBe("ok");
    expect(statusMove("LOST", "LOST", "SCHEDULE")).toBe("ok");
  });

  it("đi tới, lùi lại, giữ nguyên / forward, back, same", () => {
    expect(statusMove("NEW", "SCHEDULED", null)).toBe("ok");
    expect(statusMove("LOST", "CONTACTED", null)).toBe("ok");
    expect(statusMove("CONTACTED", "CONTACTED", null)).toBe("same");
    expect(statusMove("NEW", "DONE", null)).toBe("invalid");
  });
});

describe("hạn xóa 12 tháng / 12-month purge", () => {
  it("mốc lùi đúng 12 tháng lịch / cutoff is 12 calendar months back", () => {
    expect(retentionCutoff(new Date("2026-12-20T21:00:00Z")).toISOString()).toBe(
      "2025-12-20T21:00:00.000Z",
    );
  });

  it("ngày xóa của lead, không có với lead đã đăng ký / purge date, none once enrolled", () => {
    const last = new Date("2026-03-01T02:00:00Z");
    expect(purgeDate("CONTACTED", last)?.toISOString()).toBe("2027-03-01T02:00:00.000Z");
    expect(purgeDate("ENROLLED", last)).toBeNull();
  });
});

it("mã lead / lead code", () => {
  expect(leadCode(12)).toBe("TS-000012");
});
