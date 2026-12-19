/**
 * [VI] Test chữ của tài liệu (G2-08): đường dẫn, dung lượng, ghi chú lớp kết thúc, đủ lời báo cho mọi lý do.
 * [EN] Material copy tests (G2-08): links, sizes, the ended-class note, a notice for every reason.
 * @req 3H, 5
 */
import { describe, expect, it } from "vitest";
import {
  accessNote,
  classMaterialsHref,
  noticeForMaterialFailure,
  sizeText,
  type MaterialFailureReason,
} from "./material-messages";

describe("material messages", () => {
  it("đường dẫn lớp kèm lời báo / class links with a notice", () => {
    expect(classMaterialsHref("abc")).toBe("/tai-lieu/abc");
    expect(classMaterialsHref("abc", "xoa")).toBe("/tai-lieu/abc?xong=xoa");
  });

  it("dung lượng dễ đọc / readable sizes", () => {
    expect(sizeText(10)).toBe("1 KB");
    expect(sizeText(820 * 1024)).toBe("820 KB");
    expect(sizeText(1.5 * 1024 * 1024)).toBe("1,5 MB");
  });

  it("ghi chú lớp kết thúc / ended-class note", () => {
    expect(accessNote("open", null)).toBeNull();
    expect(accessNote("readonly", new Date("2027-03-31T00:00:00Z"))).toBe(
      "Lớp đã kết thúc. Tài liệu còn xem được đến hết ngày 31/03/2027.",
    );
    expect(accessNote("closed", null)).toContain("90 ngày");
  });

  it("mọi lý do đều có lời báo / every reason has a notice", () => {
    const reasons: MaterialFailureReason[] = [
      "forbidden",
      "not_found",
      "closed",
      "invalid",
      "file_missing",
      "file_too_large",
      "file_type",
      "unavailable",
    ];
    for (const reason of reasons) expect(noticeForMaterialFailure(reason).title).not.toBe("");
  });
});
