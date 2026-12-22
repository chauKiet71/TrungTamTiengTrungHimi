/**
 * [VI] Test chữ của trang gửi thông báo (G6-05): đường dẫn chọn sẵn lớp, lỗi đúng ô, mọi lý do đều có lời báo, tên đích
 *      và số người đã đọc.
 * [EN] Copy tests for the send page (G6-05): the class link, field errors, a notice for every reason, target names and
 *      reader counts.
 * @req 3K
 */
import { describe, expect, it } from "vitest";
import {
  broadcastErrorTexts,
  broadcastHref,
  broadcastTargetText,
  classPhrase,
  noticeForBroadcastFailure,
  readText,
  type BroadcastUiFailure,
} from "./broadcast-messages";

describe("broadcast messages", () => {
  it("chỉ báo lỗi ô bị sai / flags only the broken fields", () => {
    expect(broadcastErrorTexts({ title: "too_long", classId: "missing" })).toEqual({
      title: "Tiêu đề tối đa 120 ký tự.",
      classId: "Chọn lớp nhận thông báo.",
    });
    expect(broadcastErrorTexts({})).toEqual({});
  });

  it("mọi lý do đều có lời báo / a notice for every reason", () => {
    const reasons: BroadcastUiFailure[] = [
      "forbidden",
      "invalid",
      "class_not_found",
      "person_not_found",
      "no_recipients",
      "already_sent",
      "unavailable",
    ];
    const titles = reasons.map((reason) => noticeForBroadcastFailure(reason).title);
    expect(new Set(titles).size).toBe(reasons.length);
  });

  it("đường dẫn, tên đích và số người đọc / link, target and readers", () => {
    expect(broadcastHref("abc")).toBe("/quan-tri/thong-bao?lop=abc");
    expect(classPhrase("HSK 3")).toBe("lớp HSK 3");
    expect(classPhrase("Lớp HSK 3")).toBe("Lớp HSK 3");
    expect(broadcastTargetText("CENTER", null)).toBe("Toàn trung tâm");
    expect(broadcastTargetText("CLASS", "HSK 3")).toBe("HSK 3");
    expect(broadcastTargetText("PERSON", null)).toBe("Tài khoản đã xóa");
    expect(readText(3, 12)).toBe("3/12 người đã đọc");
    expect(readText(12, 12)).toBe("Mọi người đã đọc");
    expect(readText(0, 1)).toBe("Chưa đọc");
    expect(readText(1, 1)).toBe("Đã đọc");
  });
});
