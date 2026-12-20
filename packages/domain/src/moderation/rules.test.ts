/**
 * [VI] Test luật moderation (G3-12): tin nào tính vi phạm, ngưỡng 3 lần, đọc yêu cầu tạm khóa, thời điểm hết khóa, khóa
 *      còn hiệu lực không, câu báo người bị khóa.
 * [EN] Moderation rule tests (G3-12): which flags count, the 3-violation threshold, parsing suspension requests, end
 *      times, whether a suspension is in force, the notice text.
 * @req 6.5
 */
import { describe, expect, it } from "vitest";
import {
  countsAsViolation,
  parseSuspension,
  reachesThreshold,
  suspensionEnd,
  suspensionInForce,
  suspensionNotice,
} from "./rules";

const none = { phoneMasked: false, contactMasked: false, suspicious: false, ocrHit: false };

describe("moderation rules", () => {
  it("counts masked phones/contacts and OCR hits, not SUSPICIOUS alone", () => {
    expect(countsAsViolation({ ...none, phoneMasked: true })).toBe(true);
    expect(countsAsViolation({ ...none, contactMasked: true })).toBe(true);
    expect(countsAsViolation({ ...none, ocrHit: true })).toBe(true);
    expect(countsAsViolation({ ...none, suspicious: true })).toBe(false);
    expect(countsAsViolation(none)).toBe(false);
  });

  it("alerts from the third violation in the window", () => {
    expect(reachesThreshold(2)).toBe(false);
    expect(reachesThreshold(3)).toBe(true);
    expect(reachesThreshold(4)).toBe(true);
  });

  it("parses listed lengths and a 5–300 character reason", () => {
    expect(parseSuspension({ days: 7, reason: "  Gửi số điện thoại   nhiều lần " })).toEqual({
      ok: true,
      days: 7,
      reason: "Gửi số điện thoại nhiều lần",
    });
    expect(parseSuspension({ days: "0", reason: "Vi phạm nặng" })).toMatchObject({
      ok: true,
      days: 0,
    });
    expect(parseSuspension({ days: 2, reason: "Vi phạm nặng" })).toEqual({
      ok: false,
      issue: "days",
    });
    expect(parseSuspension({ days: 1, reason: "ngắn" })).toEqual({ ok: false, issue: "reason" });
    expect(parseSuspension({ days: 1, reason: "x".repeat(301) })).toEqual({
      ok: false,
      issue: "reason",
    });
    expect(parseSuspension({ days: 1, reason: 42 })).toEqual({ ok: false, issue: "reason" });
  });

  it("computes the end and whether a suspension is in force", () => {
    const start = new Date("2026-12-20T03:00:00Z");
    expect(suspensionEnd(start, 3)?.toISOString()).toBe("2026-12-23T03:00:00.000Z");
    expect(suspensionEnd(start, 0)).toBeNull();
    const row = { startsAt: start, endsAt: suspensionEnd(start, 1), liftedAt: null };
    expect(suspensionInForce(row, new Date("2026-12-20T10:00:00Z"))).toBe(true);
    expect(suspensionInForce(row, new Date("2026-12-21T03:00:00Z"))).toBe(false);
    expect(suspensionInForce({ ...row, liftedAt: start }, start)).toBe(false);
    expect(suspensionInForce({ ...row, endsAt: null }, new Date("2030-01-01T00:00:00Z"))).toBe(
      true,
    );
    expect(suspensionInForce(row, new Date("2026-12-19T00:00:00Z"))).toBe(false);
  });

  it("tells the person until when, in Vietnam time", () => {
    expect(suspensionNotice(null)).toContain("đến khi trung tâm mở lại");
    expect(suspensionNotice(new Date("2026-12-23T03:00:00Z"))).toContain("10:00");
    expect(suspensionNotice(new Date("2026-12-23T03:00:00Z"))).toContain("23/12/2026");
  });
});
