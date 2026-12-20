/**
 * [VI] Test luật test xếp lớp (G2B-03). / [EN] Tests for the placement test rules (G2B-03).
 * @req Q
 */
import { describe, expect, it } from "vitest";
import {
  averageScore,
  parsePlacementInput,
  statusAfterTest,
  suggestLevel,
  type PlacementInput,
  type PlacementScores,
} from "./placement-rules";

const scores = (over: Partial<PlacementScores> = {}): PlacementScores => ({
  listening: null,
  speaking: null,
  reading: null,
  writing: null,
  ...over,
});

const input = (over: Partial<PlacementInput> = {}): PlacementInput => ({
  listening: "",
  speaking: "",
  reading: "",
  writing: "",
  level: "HSK2",
  note: "",
  ...over,
});

describe("averageScore", () => {
  it("averages only the scored skills", () => {
    expect(averageScore(scores({ listening: 40, reading: 51 }))).toBe(46);
    expect(averageScore(scores())).toBeNull();
    expect(averageScore(scores({ writing: 0 }))).toBe(0);
  });
});

describe("suggestLevel", () => {
  it("maps averages to HSK bands at the edges", () => {
    expect(suggestLevel(scores({ listening: 19 }), "HSK")).toBe("HSK1");
    expect(suggestLevel(scores({ listening: 20 }), "HSK")).toBe("HSK2");
    expect(suggestLevel(scores({ listening: 35 }), null)).toBe("HSK3");
    expect(suggestLevel(scores({ listening: 50, speaking: 50 }), "WORK")).toBe("HSK4");
    expect(suggestLevel(scores({ reading: 65 }), "STUDY_ABROAD")).toBe("HSK5");
    expect(suggestLevel(scores({ reading: 100, writing: 80 }), "HSK")).toBe("HSK6");
  });

  it("suggests conversation for conversation learners and nothing without scores", () => {
    expect(suggestLevel(scores({ speaking: 90 }), "COMMUNICATION")).toBe("CONVERSATION");
    expect(suggestLevel(scores(), "HSK")).toBeNull();
  });
});

describe("parsePlacementInput", () => {
  it("keeps empty skills as null and trims the note", () => {
    expect(
      parsePlacementInput(input({ listening: " 45 ", speaking: "0", note: "  khá  " })),
    ).toEqual({
      ok: true,
      value: {
        scores: { listening: 45, speaking: 0, reading: null, writing: null },
        level: "HSK2",
        note: "khá",
      },
    });
  });

  it("reports bad scores, a missing score, level and long notes", () => {
    expect(parsePlacementInput(input({ listening: "abc", speaking: "101", level: "" }))).toEqual({
      ok: false,
      errors: { listening: "invalid", speaking: "range", level: "required" },
    });
    expect(parsePlacementInput(input({ level: "HSK9", note: "x".repeat(501) }))).toEqual({
      ok: false,
      errors: { listening: "no_score", level: "invalid", note: "too_long" },
    });
    expect(parsePlacementInput(input({ reading: "-5" }))).toEqual({
      ok: false,
      errors: { reading: "invalid" },
    });
  });
});

describe("statusAfterTest", () => {
  it("moves untested leads to tried only", () => {
    expect(statusAfterTest("NEW")).toBe("TRIED");
    expect(statusAfterTest("CONTACTED")).toBe("TRIED");
    expect(statusAfterTest("SCHEDULED")).toBe("TRIED");
    expect(statusAfterTest("TRIED")).toBeNull();
    expect(statusAfterTest("LOST")).toBeNull();
  });
});
