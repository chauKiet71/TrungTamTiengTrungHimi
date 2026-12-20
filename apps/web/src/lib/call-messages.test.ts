/**
 * [VI] Test chữ gọi video. / [EN] Video call copy tests.
 * @req 4P
 */
import { describe, expect, it } from "vitest";
import { callBlockLine, callRoomHref, noticeForCallFailure } from "./call-messages";

const window = {
  opensAt: new Date("2027-03-03T11:15:00Z"),
  closesAt: new Date("2027-03-03T13:15:00Z"),
};

describe("Chữ gọi video / Video call copy", () => {
  it("links the room under the session page", () => {
    expect(callRoomHref("abc")).toBe("/lich-hoc/abc/phong-hoc");
  });

  it("explains the window in Vietnam time", () => {
    expect(callBlockLine("too_early", window)).toContain("18:15");
    expect(callBlockLine("too_late", window)).toContain("20:15");
    expect(callBlockLine("holiday", window)).toContain("ngày nghỉ");
  });

  it("explains host controls only reach the session's students", () => {
    expect(callBlockLine("not_student", window)).toContain("học viên của buổi");
  });

  it("warns for temporary problems and refuses the rest", () => {
    expect(noticeForCallFailure("busy", window).tone).toBe("warning");
    expect(noticeForCallFailure("forbidden", window).tone).toBe("danger");
  });
});
