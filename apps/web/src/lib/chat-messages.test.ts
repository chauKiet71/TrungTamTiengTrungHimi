/**
 * [VI] Test chữ của Tin nhắn / Bạn bè / Giám sát (G3-14): đường dẫn, giờ ngắn theo giờ Việt Nam, câu báo lỗi.
 * [EN] Copy tests for Messages / Friends / Oversight (G3-14): paths, short times in Vietnam time, failure wording.
 * @req 4N, 4O, 10
 */
import { describe, expect, it } from "vitest";
import {
  attachmentHref,
  chatButtonLabel,
  chatHref,
  dayLabel,
  friendFailureText,
  listTime,
  openFailureText,
  oversightHref,
  sendFailureText,
} from "./chat-messages";

describe("chat-messages", () => {
  it("đường dẫn và nhãn nút / paths and button label", () => {
    expect(chatHref("abc")).toBe("/tin-nhan/abc");
    expect(attachmentHref("m1")).toBe("/tin-nhan/tep/m1");
    expect(oversightHref("c1")).toBe("/quan-tri/giam-sat-chat/c1");
    expect(chatButtonLabel(0)).toBe("Tin nhắn");
    expect(chatButtonLabel(4)).toBe("Tin nhắn, 4 chưa đọc");
  });

  it("giờ ngắn theo giờ Việt Nam / short times in Vietnam time", () => {
    // [VI] 10:00 ngày 19/12 giờ VN. / [EN] 10:00 on 19/12 Vietnam time.
    const now = new Date("2026-12-19T03:00:00.000Z");
    expect(listTime(new Date("2026-12-19T01:30:00.000Z"), now)).toBe("08:30");
    expect(listTime(new Date("2026-12-18T16:30:00.000Z"), now)).toBe("Hôm qua");
    expect(listTime(new Date("2026-12-15T01:00:00.000Z"), now)).toBe("15/12");
    expect(listTime(new Date("2025-11-02T01:00:00.000Z"), now)).toBe("02/11/2025");
    expect(dayLabel(new Date("2026-12-19T01:30:00.000Z"), now)).toBe("Hôm nay");
    expect(dayLabel(new Date("2026-12-18T16:30:00.000Z"), now)).toBe("Hôm qua");
    expect(dayLabel(new Date("2026-12-15T01:00:00.000Z"), now)).toBe("15/12/2026");
  });

  it("câu báo lỗi / failure wording", () => {
    expect(sendFailureText("suspended")).toMatch(/khóa/i);
    expect(sendFailureText("tooLong")).toMatch(/2\.000/);
    expect(sendFailureText("file_type")).toMatch(/ảnh/);
    expect(openFailureText(undefined)).toBeNull();
    expect(openFailureText("notFriends")).toMatch(/bạn bè/);
    expect(openFailureText("lạ")).toMatch(/thử lại/);
    expect(friendFailureText("notSharingClass")).toMatch(/chung ít nhất một lớp/);
    expect(friendFailureText("pending")).toMatch(/đang chờ/);
    expect(friendFailureText(undefined)).toBeNull();
  });
});
