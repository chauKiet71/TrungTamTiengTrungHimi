/**
 * [VI] Test phần chấm kết quả quét (6.3.6): chữ sạch là `clean`; SĐT, email, `@tên`, link liên lạc trong chữ OCR hay
 *      chữ trong file là `hit` đúng loại; mã QR nào cũng là phát hiện; liên lạc trong tên file ghi thêm `file_name`;
 *      file không đọc được chữ ghi `unreadable`. Không che nhầm ngày, giờ, số tiền.
 * [EN] Tests for scan judging (6.3.6): clean text is `clean`; phones, emails, handles, contact links in OCR or document
 *      text are a `hit` of the right kind; any QR code is a finding; a contact in the file name adds `file_name`; a
 *      file without readable text gives `unreadable`. Dates, times and amounts are not flagged.
 * @req 6.3.6, 6.4
 */
import { describe, expect, it } from "vitest";
import { contactKinds, judgeScan } from "./judge";

describe("contactKinds", () => {
  it("names each contact kind", () => {
    expect(contactKinds("Gọi 0912 345 678 nhé")).toEqual(["phone"]);
    expect(contactKinds("mail lan.nguyen@gmail.com")).toEqual(["email"]);
    expect(contactKinds("tìm mình @lanhsk2026")).toEqual(["handle"]);
    expect(contactKinds("https://zalo.me/0912345678")).toContain("link");
  });

  it("leaves lesson text, dates, times and amounts alone", () => {
    expect(contactKinds("Buổi 12 lúc 19:30 ngày 17/12/2026, học phí 1.500.000đ")).toEqual([]);
    expect(contactKinds("我的电话号码是… 第三课")).toEqual([]);
  });
});

describe("judgeScan", () => {
  it("is clean when nothing is found", () => {
    expect(judgeScan({ parts: [{ source: "ocr", text: "你好 Xin chào lớp HSK2" }] })).toEqual({
      verdict: "clean",
      findings: [],
    });
    expect(judgeScan({ parts: [] })).toEqual({ verdict: "clean", findings: [] });
  });

  it("flags a phone read from an image", () => {
    expect(judgeScan({ parts: [{ source: "ocr", text: "Lan\n+84 912 345 678" }] })).toEqual({
      verdict: "hit",
      findings: ["phone"],
    });
  });

  it("flags any QR code, and its contact kind when readable", () => {
    expect(judgeScan({ parts: [{ source: "qr", text: "xyz-opaque-123" }] }).findings).toEqual([
      "qr",
    ]);
    expect(
      judgeScan({ parts: [{ source: "qr", text: "https://zalo.me/g/abcdef" }] }).findings,
    ).toEqual(["link", "qr"]);
  });

  it("marks contacts in the file name", () => {
    const result = judgeScan({
      parts: [
        { source: "file_name", text: "bai-tap-0912.345.678.pdf" },
        { source: "document", text: "Bài 3: 你好" },
      ],
    });
    expect(result).toEqual({ verdict: "hit", findings: ["phone", "file_name"] });
  });

  it("sends unreadable files to review", () => {
    expect(judgeScan({ parts: [], unreadable: true })).toEqual({
      verdict: "hit",
      findings: ["unreadable"],
    });
  });

  it("lists findings in a fixed order without duplicates", () => {
    const result = judgeScan({
      parts: [
        { source: "document", text: "a@b.co 0912345678" },
        { source: "ocr", text: "0987654321 lan@gmail.com" },
      ],
    });
    expect(result.findings).toEqual(["phone", "email"]);
  });
});
