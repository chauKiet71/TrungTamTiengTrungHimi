/**
 * [VI] Test dạng che mục 6.1 (8 sao cố định) và bước thay đoạn vào văn bản gốc.
 * [EN] Tests for the section 6.1 masked forms (fixed 8 stars) and splicing spans into the original text.
 * @req 6.1
 */
import { describe, expect, it } from "vitest";
import {
  MASK_STARS,
  applyReplacements,
  maskEmailValue,
  maskHandleValue,
  maskPhoneValue,
} from "./mask";

describe("dạng che / masked forms", () => {
  it("SĐT: 3 số đầu + 8 sao + 2 số cuối / phone", () => {
    expect(maskPhoneValue("0651234505")).toBe("065********05");
    expect(maskPhoneValue("02838123456")).toBe("028********56");
    expect(MASK_STARS).toHaveLength(8);
  });

  it("email: 2 ký tự đầu + 8 sao + tên miền / email", () => {
    expect(maskEmailValue("ngocanh", "gmail.com")).toBe("ng********@gmail.com");
    expect(maskEmailValue("n", "gmail.com")).toBe("n********@gmail.com");
  });

  it("@tên và ID: 2 ký tự đầu + 8 sao, giữ @ / handles and IDs keep @", () => {
    expect(maskHandleValue("@lanhoa")).toBe("@la********");
    expect(maskHandleValue("lan_hsk")).toBe("la********");
    expect(maskHandleValue("𝒶𝒷𝒸d")).toBe("𝒶𝒷********");
  });
});

describe("applyReplacements", () => {
  it("thay các đoạn theo thứ tự, giữ phần còn lại / splices spans in order", () => {
    expect(
      applyReplacements("ab 0912 cd x@y.vn", [
        { start: 11, end: 17, text: "[E]" },
        { start: 3, end: 7, text: "[P]" },
      ]),
    ).toBe("ab [P] cd [E]");
  });

  it("bỏ đoạn chồng lên đoạn trước / skips overlapping spans", () => {
    expect(
      applyReplacements("abcdef", [
        { start: 0, end: 3, text: "X" },
        { start: 2, end: 4, text: "Y" },
      ]),
    ).toBe("Xdef");
  });
});
