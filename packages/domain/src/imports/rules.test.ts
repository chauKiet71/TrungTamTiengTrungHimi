/**
 * [VI] Test luật nhập Excel (G2-22): mã lô, đọc ngày (dd/mm/yyyy, yyyy-mm-dd, số ngày Excel, ngày không có thật), đổi
 *      ô ExcelJS thành chữ, thêm lại số 0 đầu SĐT, đọc "SĐT hoặc email", đọc lịch học, khớp tiêu đề không dấu, hạn hủy
 *      lô 7 ngày, đếm kết quả, câu lỗi tiếng Việt.
 * [EN] Excel import rule tests (G2-22): batch codes, date parsing (dd/mm/yyyy, yyyy-mm-dd, Excel serials, impossible
 *      dates), ExcelJS cells to text, restored phone zeros, "phone or email", schedules, diacritic-free header
 *      matching, the 7-day undo window, tallies and Vietnamese messages.
 * @req I.2
 */
import { describe, expect, it } from "vitest";
import {
  IMPORT_KINDS,
  IMPORT_SPECS,
  batchCode,
  canUndo,
  cellText,
  contactOf,
  issueText,
  matchHeaders,
  normalizeHeader,
  parseCellDate,
  parseMode,
  parsePriceUnit,
  parseSchedule,
  restorePhone,
  tallyRows,
  undoDeadline,
} from "./rules";

describe("batchCode", () => {
  it("pads to six digits", () => {
    expect(batchCode(12)).toBe("NL-000012");
    expect(batchCode(1234567)).toBe("NL-1234567");
  });
});

describe("parseCellDate", () => {
  it("reads Vietnamese and ISO dates", () => {
    expect(parseCellDate("15/08/2008")).toBe("2008-08-15");
    expect(parseCellDate("5-1-2027")).toBe("2027-01-05");
    expect(parseCellDate("2027-01-05")).toBe("2027-01-05");
  });

  it("reads Excel serial numbers", () => {
    expect(parseCellDate("45658")).toBe("2025-01-01");
  });

  it("keeps blanks blank and rejects impossible dates", () => {
    expect(parseCellDate("  ")).toBe("");
    expect(parseCellDate("31/02/2027")).toBeNull();
    expect(parseCellDate("13/13/2027")).toBeNull();
    expect(parseCellDate("hôm qua")).toBeNull();
  });
});

describe("cellText", () => {
  it("handles every ExcelJS value shape", () => {
    expect(cellText(null)).toBe("");
    expect(cellText("  An  ")).toBe("An");
    expect(cellText(24)).toBe("24");
    expect(cellText(new Date(Date.UTC(2027, 0, 5)))).toBe("05/01/2027");
    expect(cellText({ richText: [{ text: "Nguyễn " }, { text: "An" }] })).toBe("Nguyễn An");
    expect(cellText({ formula: "A1*2", result: 48 })).toBe("48");
    expect(cellText({ text: "an@example.com", hyperlink: "mailto:an@example.com" })).toBe(
      "an@example.com",
    );
  });
});

describe("phones and contacts", () => {
  it("restores the leading zero Excel drops", () => {
    expect(restorePhone("912345678")).toBe("0912345678");
    expect(restorePhone("0912345678")).toBe("0912345678");
    expect(restorePhone("12345")).toBe("12345");
  });

  it("splits phone from email", () => {
    expect(contactOf("An@Example.com")).toEqual({ phone: null, email: "an@example.com" });
    expect(contactOf("912345678")).toEqual({ phone: "0912345678", email: null });
    expect(contactOf("")).toEqual({ phone: null, email: null });
  });
});

describe("parseSchedule", () => {
  it("reads short and long weekday names", () => {
    expect(parseSchedule("T2 18:00-19:30; T5 18:00-19:30")).toEqual([
      { weekday: "1", start: "18:00", duration: "90" },
      { weekday: "4", start: "18:00", duration: "90" },
    ]);
    expect(parseSchedule("Thứ 7 8h00-10h00, Chủ nhật 9:30 - 11:00")).toEqual([
      { weekday: "6", start: "08:00", duration: "120" },
      { weekday: "7", start: "09:30", duration: "90" },
    ]);
  });

  it("rejects garbage and backwards times", () => {
    expect(parseSchedule("thứ hai buổi tối")).toBeNull();
    expect(parseSchedule("T2 19:30-18:00")).toBeNull();
    expect(parseSchedule("")).toBeNull();
  });
});

describe("headers", () => {
  it("normalises diacritics, case and stars", () => {
    expect(normalizeHeader("  Họ và tên * ")).toBe("ho va ten");
    expect(normalizeHeader("Đơn giá")).toBe("don gia");
  });

  it("maps template headers in any order and reports missing required ones", () => {
    const matched = matchHeaders("STUDENTS", ["Ngày sinh *", "HO VA TEN", "Ghi chú", "Cột lạ"]);
    expect(matched.ok).toBe(true);
    if (matched.ok) {
      expect(matched.columns.get(0)).toBe("dateOfBirth");
      expect(matched.columns.get(1)).toBe("fullName");
      expect(matched.columns.has(3)).toBe(false);
    }
    expect(matchHeaders("COURSES", ["Mã khóa", "Tên khóa"])).toEqual({
      ok: false,
      missing: ["Số buổi", "Phút mỗi buổi"],
    });
  });

  it("every kind has unique keys and at least one required column", () => {
    for (const kind of IMPORT_KINDS) {
      const keys = IMPORT_SPECS[kind].columns.map((c) => c.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(IMPORT_SPECS[kind].columns.some((c) => c.required)).toBe(true);
    }
  });
});

describe("price units and modes", () => {
  it("reads Vietnamese words", () => {
    expect(parsePriceUnit("")).toBe("COURSE");
    expect(parsePriceUnit("Tháng")).toBe("MONTH");
    expect(parsePriceUnit("buổi")).toBe("SESSION");
    expect(parsePriceUnit("năm")).toBeNull();
    expect(parseMode("Trực tiếp")).toBe("OFFLINE");
    expect(parseMode("online")).toBe("ONLINE");
    expect(parseMode("lai")).toBeNull();
  });
});

describe("undo window", () => {
  const committedAt = new Date("2027-01-01T03:00:00Z");

  it("allows undo for 7 days after commit only", () => {
    expect(undoDeadline(committedAt).toISOString()).toBe("2027-01-08T03:00:00.000Z");
    expect(canUndo({ status: "COMMITTED", committedAt }, new Date("2027-01-08T02:59:00Z"))).toBe(
      true,
    );
    expect(canUndo({ status: "COMMITTED", committedAt }, new Date("2027-01-08T03:01:00Z"))).toBe(
      false,
    );
    expect(canUndo({ status: "UNDONE", committedAt }, new Date("2027-01-02T00:00:00Z"))).toBe(
      false,
    );
    expect(
      canUndo({ status: "PREVIEW", committedAt: null }, new Date("2027-01-02T00:00:00Z")),
    ).toBe(false);
  });
});

describe("tallies and messages", () => {
  it("counts outcomes", () => {
    expect(
      tallyRows([
        { rowNo: 2, outcome: "create", label: "", messages: [] },
        { rowNo: 3, outcome: "error", label: "", messages: ["x"] },
        { rowNo: 4, outcome: "create", label: "", messages: [] },
        { rowNo: 5, outcome: "skip", label: "", messages: ["y"] },
      ]),
    ).toEqual({ create: 2, update: 0, skip: 1, error: 1 });
  });

  it("names the column in Vietnamese", () => {
    expect(issueText("STUDENTS", "dateOfBirth", "required")).toBe("Ngày sinh: chưa điền");
    expect(issueText("CLASSES", "schedule", "overlap")).toBe("Lịch học: trùng giờ");
    expect(issueText("COURSES", "unknown", "weird")).toBe("unknown: không hợp lệ");
  });
});
