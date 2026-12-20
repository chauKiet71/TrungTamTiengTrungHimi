/**
 * [VI] Test bước chuẩn hóa (G3-01, mục 6.3.1) theo các cách lách 1–12: NFKC, ký tự vô hình, chữ số Unicode, chữ Hán,
 *      từ chỉ số tiếng Việt/Anh/pinyin, từ chỉ hàng, vị trí gốc.
 * [EN] Normalisation step tests (G3-01, section 6.3.1) for evasions 1–12: NFKC, invisible characters, Unicode digits,
 *      Chinese numerals, Vietnamese/English/pinyin number words, magnitude words, original offsets.
 * @req 6, 6.1
 * @see requirements 6.2 (evasions 1-12), 6.3 step 1
 */
import { describe, expect, it } from "vitest";
import { normalizeText, splitNumberWords, toDigitText, unicodeDigit } from "./normalize";

const digitsOf = (input: string): string =>
  toDigitText(normalizeText(input)).text.replace(/\D/gu, "");

describe("normalizeText", () => {
  it("ca 1, 2: giữ nguyên dấu phân cách và dấu + / keeps separators and +", () => {
    expect(normalizeText("(091) 234-5678").text).toBe("(091) 234-5678");
    expect(normalizeText("+84 912.345.678").text).toBe("+84 912.345.678");
  });

  it("ca 8: chữ số Unicode về 0–9 / maps Unicode digits to 0–9", () => {
    for (const raw of [
      "０９１２",
      "𝟎𝟗𝟏𝟐",
      "⓪⑨①②",
      "⁰⁹¹²",
      "0️⃣9️⃣1️⃣2️⃣",
      "٠٩١٢",
      "۰۹۱۲",
      "๐๙๑๒",
      "⓿❾➀➋",
      "₀₉₁₂",
    ]) {
      expect(normalizeText(raw).text).toBe("0912");
    }
  });

  it("ca 10: xóa ký tự vô hình và dấu kết hợp thừa / drops invisible chars and stray marks", () => {
    expect(normalizeText("0\u200B9\u200C1\u200D2\u00AD3\u2060\uFEFF4").text).toBe("091234");
    expect(normalizeText("0\u03019\u03021\u0303\u03042").text).toBe("0912");
    expect(normalizeText("\u0301\u200B").text).toBe("");
  });

  it("ghép dấu tiếng Việt viết tách / composes decomposed Vietnamese", () => {
    expect(normalizeText("mo\u0323\u0302t").text).toBe("một");
  });

  it("giữ vị trí gốc của từng đơn vị / keeps original offsets per unit", () => {
    const result = normalizeText("a\u200Bb０");
    expect(result.text).toBe("ab0");
    expect(result.starts).toEqual([0, 2, 3]);
    expect(result.ends).toEqual([2, 3, 4]);
  });
});

describe("unicodeDigit", () => {
  it("nhận chữ số Ả Rập, Thái, khoanh tròn đen; bỏ qua chữ thường / known digit sets only", () => {
    expect(unicodeDigit(0x0663)).toBe("3");
    expect(unicodeDigit(0x0e59)).toBe("9");
    expect(unicodeDigit(0x2776)).toBe("1");
    expect(unicodeDigit(0x0061)).toBeNull();
  });
});

describe("toDigitText", () => {
  it("ca 3: từ chỉ số tiếng Việt có và không dấu / Vietnamese number words", () => {
    expect(digitsOf("không chín một hai ba bốn năm sáu bảy tám")).toBe("0912345678");
    expect(digitsOf("khong chin mot hai ba bon nam sau bay tam")).toBe("0912345678");
    expect(digitsOf("ko linh lẻ mốt tư lăm bẩy")).toBe("0001457");
    expect(digitsOf("KHÔNG Chín")).toBe("09");
  });

  it("ca 4: chữ Hán chỉ số, 幺 = 1, 两 = 2 / Chinese numerals", () => {
    expect(digitsOf("零九一二三四五六七八")).toBe("0912345678");
    expect(digitsOf("〇九幺两")).toBe("0912");
    expect(digitsOf("壹贰叁肆伍陆柒捌玖")).toBe("123456789");
  });

  it("ca 5: pinyin có và không thanh điệu / pinyin with and without tones", () => {
    expect(digitsOf("ling jiu yao er")).toBe("0912");
    expect(digitsOf("líng jiǔ yāo èr sān sì wǔ liù qī bā")).toBe("0912345678");
  });

  it("ca 6: tiếng Anh / English", () => {
    expect(digitsOf("zero nine one two")).toBe("0912");
    expect(digitsOf("oh nine")).toBe("09");
  });

  it("ca 7: trộn nhiều kiểu / mixed styles", () => {
    expect(digitsOf("09 một hai 3 四 5 six 78")).toBe("0912345678");
  });

  it("từ viết liền tách được khi có từ 3 mảnh / glued words split with 3+ pieces", () => {
    expect(digitsOf("khongchinmothai")).toBe("0912");
    expect(splitNumberWords("tuba")).toBeNull();
    expect(splitNumberWords("samba")).toBeNull();
  });

  it("từ chỉ hàng là chặn, chữ thường giữ nguyên / magnitude words are barriers", () => {
    const result = toDigitText(normalizeText("二十 mười"));
    expect(result.text).toBe("2十 mười");
    expect(result.barrier).toEqual([false, true, false, true, true, true, true]);
    expect(toDigitText(normalizeText("Chào cả lớp")).text).toBe("Chào cả lớp");
  });

  it("chữ số từ một từ giữ vị trí của cả từ / a word digit spans the whole word", () => {
    const result = toDigitText(normalizeText("gọi không chín"));
    expect(result.text).toBe("gọi 0 9");
    expect(result.starts[4]).toBe(4);
    expect(result.ends[4]).toBe(9);
    expect(result.starts[6]).toBe(10);
    expect(result.ends[6]).toBe(14);
  });
});
