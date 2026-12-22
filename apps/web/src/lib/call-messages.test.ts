/**
 * [VI] Test chữ gọi video. / [EN] Video call copy tests.
 * @req 4P
 */
import { describe, expect, it } from "vitest";
import { callBlockLine, callRoomHref, noticeForCallFailure } from "./call-messages";

describe("Chữ gọi video / Video call copy", () => {
  it("links the room under the session page", () => {
    expect(callRoomHref("abc")).toBe("/lich-hoc/abc/phong-hoc");
  });

  it("explains which day the room can open", () => {
    expect(callBlockLine("too_early")).toContain("Chưa tới ngày học");
    expect(callBlockLine("too_late")).toContain("đã qua ngày");
    expect(callBlockLine("holiday")).toContain("ngày nghỉ");
  });

  it("explains host controls only reach the session's students", () => {
    expect(callBlockLine("not_student")).toContain("học viên của buổi");
  });

  it("warns for temporary problems and refuses the rest", () => {
    expect(noticeForCallFailure("busy").tone).toBe("warning");
    expect(noticeForCallFailure("forbidden").tone).toBe("danger");
  });
});
