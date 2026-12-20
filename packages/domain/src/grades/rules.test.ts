/**
 * [VI] Test luật điểm số (G6-01): đọc điểm gõ tay, kiểm bài đánh giá, kiểm danh sách điểm, phần trăm, trung bình, mức.
 * [EN] Grade rule tests (G6-01): typed scores, assessment checks, entry checks, percentages, averages, bands.
 * @req 3G
 */
import { describe, expect, it } from "vitest";
import {
  averagePercent,
  parseAssessment,
  parseDay,
  parseEntries,
  parseScore,
  percentOf,
  readNumber,
  scoreBand,
} from "./rules";

const TODAY = new Date(Date.UTC(2026, 11, 20));
const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

describe("readNumber / parseScore", () => {
  it("accepts comma and dot decimals up to 2 places", () => {
    expect(readNumber("8,5")).toBe(8.5);
    expect(readNumber(" 9.25 ")).toBe(9.25);
    expect(readNumber("10")).toBe(10);
    expect(readNumber("8.555")).toBeNull();
    expect(readNumber("-1")).toBeNull();
    expect(readNumber("abc")).toBeNull();
  });

  it("treats blank as no score and caps at the scale", () => {
    expect(parseScore("", 10)).toEqual({ ok: true, score: null });
    expect(parseScore("0", 10)).toEqual({ ok: true, score: 0 });
    expect(parseScore("10", 10)).toEqual({ ok: true, score: 10 });
    expect(parseScore("10,5", 10)).toEqual({ ok: false, issue: "above_max" });
    expect(parseScore("x", 10)).toEqual({ ok: false, issue: "not_number" });
  });
});

describe("parseAssessment", () => {
  it("accepts a valid test and tidies the title", () => {
    const result = parseAssessment(
      { kind: "HSK_MOCK", title: "  Thi thử   HSK 3 ", takenOn: "2026-12-18", maxScore: "300" },
      TODAY,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "HSK_MOCK",
        title: "Thi thử HSK 3",
        takenOn: new Date(Date.UTC(2026, 11, 18)),
        maxScore: 300,
      },
    });
  });

  it("reports every bad field in Vietnamese", () => {
    const result = parseAssessment(
      { kind: "EXAM", title: " ", takenOn: "2026-02-30", maxScore: "0" },
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["kind", "maxScore", "takenOn", "title"]);
  });

  it("refuses days far in the future and scales above 1000", () => {
    const result = parseAssessment(
      { kind: "QUIZ", title: "Bài 1", takenOn: "2027-03-01", maxScore: "1001" },
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.takenOn).toBeDefined();
    expect(result.errors.maxScore).toBeDefined();
  });

  it("parses real calendar days only", () => {
    expect(parseDay("2028-02-29")).toEqual(new Date(Date.UTC(2028, 1, 29)));
    expect(parseDay("2027-02-29")).toBeNull();
    expect(parseDay("20-12-2026")).toBeNull();
  });
});

describe("parseEntries", () => {
  const allowed = new Set([A, B]);

  it("keeps partial lists and tidies comments", () => {
    expect(
      parseEntries(
        [
          { studentId: A, score: "7,5", comment: "  Tiến bộ   tốt " },
          { studentId: B, score: "", comment: "" },
        ],
        allowed,
        10,
      ),
    ).toEqual({
      ok: true,
      entries: [
        { studentId: A, score: 7.5, comment: "Tiến bộ tốt" },
        { studentId: B, score: null, comment: null },
      ],
    });
  });

  it("refuses strangers, duplicates, bad scores and long comments", () => {
    const other = "00000000-0000-4000-8000-00000000000c";
    expect(parseEntries([{ studentId: other, score: "1", comment: "" }], allowed, 10)).toEqual({
      ok: false,
      issue: { kind: "unknown_student" },
    });
    expect(
      parseEntries(
        [
          { studentId: A, score: "1", comment: "" },
          { studentId: A, score: "2", comment: "" },
        ],
        allowed,
        10,
      ),
    ).toEqual({ ok: false, issue: { kind: "duplicate" } });
    expect(parseEntries([{ studentId: A, score: "11", comment: "" }], allowed, 10)).toEqual({
      ok: false,
      issue: { kind: "score", studentId: A, issue: "above_max" },
    });
    expect(
      parseEntries([{ studentId: B, score: "", comment: "x".repeat(501) }], allowed, 10),
    ).toEqual({ ok: false, issue: { kind: "comment_too_long", studentId: B } });
  });
});

describe("percent, average, band", () => {
  it("weighs tests on different scales equally", () => {
    expect(percentOf(8, 10)).toBe(80);
    expect(percentOf(180, 300)).toBe(60);
    expect(
      averagePercent([
        { score: 8, maxScore: 10 },
        { score: 180, maxScore: 300 },
        { score: null, maxScore: 10 },
      ]),
    ).toBe(70);
    expect(averagePercent([{ score: null, maxScore: 10 }])).toBeNull();
  });

  it("bands at 80% and 50%", () => {
    expect(scoreBand(80)).toBe("good");
    expect(scoreBand(79.9)).toBe("pass");
    expect(scoreBand(50)).toBe("pass");
    expect(scoreBand(49.9)).toBe("low");
  });
});
