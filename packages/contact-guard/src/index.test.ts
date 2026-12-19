/**
 * [VI] Test bộ che cơ bản (G2-08, mục 6.1 và cách lách 1, 2 ở mục 6.2). Bộ đầy đủ 22 cách lách thêm ở G3-01..03.
 * [EN] Tests for the basic masker (G2-08, section 6.1 and evasions 1, 2 of section 6.2). The full 22-evasion suite
 *      comes in G3-01..03.
 * @req 6.1
 */
import { describe, expect, it } from "vitest";
import { HIDDEN_LINK, maskContacts, normalizePhone } from "./index";

describe("maskContacts", () => {
  it("che SĐT có dấu phân cách / masks phones with separators", () => {
    for (const raw of [
      "0912345678",
      "0912 345 678",
      "0912.345.678",
      "0912-345-678",
      "(091) 234-5678",
    ]) {
      expect(maskContacts(`Gọi ${raw} nhé`)).toEqual({
        text: "Gọi 091********78 nhé",
        masked: true,
      });
    }
  });

  it("che SĐT dính số khác ở đầu, hai SĐT liền nhau / phones next to other numbers", () => {
    expect(maskContacts("bai-1 0912345678.pdf").text).toBe("bai-1 091********78.pdf");
    expect(maskContacts("Bài 2 0912 345 678, 0987 654 321").text).toBe(
      "Bài 2 091********78, 098********21",
    );
  });

  it("che SĐT có đầu số quốc tế / masks international prefixes", () => {
    for (const raw of ["+84 912 345 678", "84912345678", "0084912345678"]) {
      expect(maskContacts(raw).text).toBe("091********78");
    }
  });

  it("che email, @tên, link liên lạc / masks emails, handles, contact links", () => {
    expect(maskContacts("Gửi ngocanh@gmail.com").text).toBe("Gửi ng********@gmail.com");
    expect(maskContacts("Theo dõi @lanhoa_hsk").text).toBe("Theo dõi @la********");
    expect(maskContacts("Nhóm zalo.me/g/abc123 và https://t.me/abc").text).toBe(
      `Nhóm ${HIDDEN_LINK} và ${HIDDEN_LINK}`,
    );
  });

  it("không che nhầm số tiền, ngày, mã bài / leaves amounts, dates, lesson codes alone", () => {
    for (const text of [
      "Học phí 3.000.000 đ",
      "Ôn tập 19/12/2026",
      "HSK 1 bài 12, trang 45-67",
      "Năm 2026",
      "Bài 1. 我的电话号码是…",
    ]) {
      expect(maskContacts(text)).toEqual({ text, masked: false });
    }
  });
});

describe("normalizePhone", () => {
  it("chỉ nhận số 10-11 chữ số bắt đầu bằng 0 / only 10-11 digits starting with 0", () => {
    expect(normalizePhone("+84 912 345 678")).toBe("0912345678");
    expect(normalizePhone("3.000.000")).toBeNull();
    expect(normalizePhone("0123")).toBeNull();
  });
});
