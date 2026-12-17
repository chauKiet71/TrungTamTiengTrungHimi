/**
 * [VI] Test luật mật khẩu mới: độ dài đếm theo ký tự tiếng Việt, chặn tên đăng nhập và mật khẩu phổ biến,
 *      nhưng không làm khó cụm từ dễ nhớ.
 * [EN] Tests for new-password rules: length counted in Vietnamese characters, username and common passwords blocked,
 *      memorable phrases still allowed.
 * @req 3A, 9
 */
import { describe, expect, it } from "vitest";
import { checkNewPassword, passwordLength } from "./password-policy";

describe("checkNewPassword", () => {
  it("accepts a memorable Vietnamese phrase with no digits or symbols", () => {
    expect(checkNewPassword("học tiếng Trung mỗi ngày", "hv.minh")).toEqual([]);
    expect(checkNewPassword("con mèo màu cam", "hv.minh")).toEqual([]);
  });

  it("needs at least 10 characters, counted as letters not bytes", () => {
    expect(checkNewPassword("ngắn quá", "hv.minh")).toEqual(["too_short"]);
    expect(passwordLength("mật khẩu")).toBe(8);
    expect(passwordLength("mật khẩu".normalize("NFD"))).toBe(8);
  });

  it("caps the length at 128", () => {
    expect(checkNewPassword("a b c d ".repeat(20), "x")).toEqual(["too_long"]);
  });

  it("rejects passwords containing the username, ignoring dots, case and marks", () => {
    expect(checkNewPassword("GVLan-2026-mùa-đông", "gv.lan")).toContain("contains_username");
    expect(checkNewPassword("bốn mùa xuân hạ", "gv.lan")).toEqual([]);
  });

  it("rejects well-known passwords even with digits and symbols around them", () => {
    for (const weak of [
      "matkhau123",
      "Mật khẩu 2026!",
      "123password!!",
      "1234567890",
      "aaaaaaaaaaaa",
    ]) {
      expect(checkNewPassword(weak, "hv.minh")).toContain("too_common");
    }
    expect(checkNewPassword("Woaini5201314", "hv.minh")).toContain("too_common");
  });
});
