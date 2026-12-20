/**
 * [VI] Test API công khai: `maskContacts` (giữ hành vi G2-08) và `guardText` với bảng cách lách mục 6.2 (ca 1–15,
 *      19–22): văn bản che đúng dạng mục 6.1 và cờ đúng.
 * [EN] Public API tests: `maskContacts` (keeps the G2-08 behaviour) and `guardText` against the section 6.2 evasion
 *      table (cases 1–15, 19–22): text masked in the section 6.1 form and the right flags.
 * @req 6, 6.1
 * @see requirements 6.2
 */
import { describe, expect, it } from "vitest";
import { HIDDEN_LINK, guardText, maskContacts, maskProfileText, normalizePhone } from "./index";

const PHONE = "091********78";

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
        text: `Gọi ${PHONE} nhé`,
        masked: true,
      });
    }
  });

  it("che SĐT dính số khác ở đầu, hai SĐT liền nhau / phones next to other numbers", () => {
    expect(maskContacts("bai-1 0912345678.pdf").text).toBe(`bai-1 ${PHONE}.pdf`);
    expect(maskContacts("Bài 2 0912 345 678, 0987 654 321").text).toBe(
      `Bài 2 ${PHONE}, 098********21`,
    );
  });

  it("che SĐT có đầu số quốc tế / masks international prefixes", () => {
    for (const raw of ["+84 912 345 678", "84912345678", "0084912345678"]) {
      expect(maskContacts(raw).text).toBe(PHONE);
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

// [VI] Bảng ca lách: [số ca, văn bản vào, văn bản ra mong đợi]. / [EN] Evasion table: [case, input, expected output].
const EVASIONS: ReadonlyArray<readonly [number, string, string]> = [
  [1, "SĐT em 0912 345 678 nhé", `SĐT em ${PHONE} nhé`],
  [1, "0912.345.678", PHONE],
  [1, "(091) 234-5678", PHONE],
  [2, "+84 912 345 678", PHONE],
  [2, "gọi 84912345678 nha", `gọi ${PHONE} nha`],
  [2, "0084912345678", PHONE],
  [3, "số em là không chín một hai ba bốn năm sáu bảy tám", `số em là ${PHONE}`],
  [3, "khong chin mot hai ba bon nam sau bay tam", PHONE],
  [3, "ko chín mốt hai ba tư lăm sáu bẩy tám", PHONE],
  [3, "linh chín một hai ba bốn năm sáu bảy tám", PHONE],
  [3, "lẻ chín một hai ba bốn năm sáu bảy tám", PHONE],
  [4, "零九一二三四五六七八", PHONE],
  [4, "〇九幺二三四五六七八", PHONE],
  [4, "零玖壹贰叁肆伍陆柒捌", PHONE],
  [4, "零九一两三四五六七八", PHONE],
  [5, "ling jiu yao er san si wu liu qi ba", "091********73"],
  [5, "líng jiǔ yāo èr sān sì wǔ liù qī bā", PHONE],
  [6, "zero nine one two three four five six seven eight", PHONE],
  [6, "oh nine one two three four five six seven eight", PHONE],
  [7, "09 một hai 3 四 5 six 78", PHONE],
  [8, "０９１２３４５６７８", PHONE],
  [8, "𝟎𝟗𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖", PHONE],
  [8, "⓪⑨①②③④⑤⑥⑦⑧", PHONE],
  [8, "⁰⁹¹²³⁴⁵⁶⁷⁸", PHONE],
  [8, "0️⃣9️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣", PHONE],
  [8, "٠٩١٢٣٤٥٦٧٨", PHONE],
  [8, "๐๙๑๒๓๔๕๖๗๘", PHONE],
  [9, "O9l2345678", PHONE],
  [9, "o9I2345678", PHONE],
  [9, "O9l2S4S678", "091********78"],
  [9, "0912345B7B", "091********78"],
  [9, "Ogl2345678", PHONE],
  [10, "0\u200B9\u200C1\u200D2\u00AD3\u20604\uFEFF5678", PHONE],
  [10, "0\u03019\u03021\u03032\u0304345678", PHONE],
  [11, "0a9b1c2d3e4f5g6h7i8", PHONE],
  [11, "0*9*1*2*3*4*5*6*7*8", PHONE],
  [11, "0 🙂 9 🙂 1 🙂 2 🙂 3 🙂 4 🙂 5 🙂 6 🙂 7 🙂 8", PHONE],
  [12, "0\n9\n1\n2\n3\n4\n5\n6\n7\n8", PHONE],
  [14, "876543 2190 (đọc ngược nhé)", `${PHONE} (đọc ngược nhé)`],
  [14, "số ngược: 8765432190", `số ngược: ${PHONE}`],
  [15, "0912345677 + 1", "091********77 + 1"],
  [19, "vào zalo.me/0912345678 nhé", `vào ${HIDDEN_LINK} nhé`],
  [19, "bấm tel:0912345678", `bấm ${HIDDEN_LINK}`],
  [19, "wa.me/84912345678", HIDDEN_LINK],
  [19, "t.me/lanhoa", HIDDEN_LINK],
  [19, "https://m.me/lan.hoa.92", HIDDEN_LINK],
  [19, "https://www.facebook.com/profile.php?id=100012345678901", HIDDEN_LINK],
  [20, "MDkxMjM0NTY3OA==", PHONE],
  [20, "mã: 30393132333435363738", `mã: ${PHONE}`],
  [20, "bGFuaG9hQGdtYWlsLmNvbQ==", "la********@gmail.com"],
  [21, "Lan 0912345678", `Lan ${PHONE}`],
  [22, "lan (a còng) gmail chấm com", "la********@gmail.com"],
  [22, "mail: lan at gmail dot com", "mail: la********@gmail.com"],
  [22, "lan[at]gmail", "la********@gmail"],
  [22, "zalo: lan123", "zalo: la********"],
  [22, "微信号 lan_hsk", "微信号 la********"],
  [22, "fb mình là lan.nguyen.92", "fb mình là la********"],
  [22, "phây lanhoa99 nha", "phây la******** nha"],
  [22, "phở bò: hoalan2k", "phở bò: ho********"],
  [22, "vx: hsk_lan", "vx: hs********"],
  [22, "QQ 123456789", "QQ 12********"],
  [22, "ig @lan.hoa", "ig @la********"],
];

describe("guardText: bảng cách lách / evasion table", () => {
  it.each(EVASIONS)("ca %i: %s", (_case, input, expected) => {
    const result = guardText(input);
    expect(result.text).toBe(expected);
    expect(result.masked).toBe(true);
  });

  it("cờ PHONE_MASKED cho SĐT, CONTACT_MASKED cho email/ID/link / flags per kind", () => {
    expect(guardText("0912345678").flags).toEqual(["PHONE_MASKED"]);
    expect(guardText("lan@gmail.com").flags).toEqual(["CONTACT_MASKED"]);
    expect(guardText("zalo: lan123 hoặc 0912345678").flags).toEqual([
      "PHONE_MASKED",
      "CONTACT_MASKED",
    ]);
    expect(guardText("Chào cả lớp").flags).toEqual([]);
  });

  it("ca 15: phần đố mẹo không tính được thì không che / riddles are not solved", () => {
    const result = guardText("phần sau là năm cái 3");
    expect(result.masked).toBe(false);
  });

  it("SUSPICIOUS không che / SUSPICIOUS does not mask", () => {
    const digits = guardText("số của mình: 091 234 56");
    expect(digits.masked).toBe(false);
    expect(digits.flags).toEqual(["SUSPICIOUS"]);
    const name = guardText("face mình là Nguyễn Thị Lan nhé");
    expect(name.masked).toBe(false);
    expect(name.flags).toEqual(["SUSPICIOUS"]);
    expect(guardText("Số trang 45, học phí 1.500.000đ").flags).toEqual([]);
  });
});

describe("maskProfileText: ca lách 21 / evasion 21", () => {
  it("che SĐT, email, link trong tên hiển thị, bio, tên nhóm, tên file / masks profile fields", () => {
    expect(maskProfileText("Lan 0912345678")).toBe("Lan 091********78");
    expect(maskProfileText("Lan không chín một hai ba bốn năm sáu bảy tám")).not.toMatch(/tám$/);
    expect(maskProfileText("Bio: liên hệ lan.nguyen@gmail.com nhé")).toContain(
      "la********@gmail.com",
    );
    expect(maskProfileText("Nhóm học thêm zalo.me/0912345678")).toContain(HIDDEN_LINK);
    expect(maskProfileText("bai-tap-0912.345.678.pdf")).not.toContain("345");
  });

  it("không che tên bình thường / leaves ordinary names alone", () => {
    for (const name of [
      "Nguyễn Thị Lan",
      "Lớp HSK3 tối 2-4-6",
      "Bài 12 - 你好",
      "Giáo trình HSK 1 (2024).pdf",
    ]) {
      expect(maskProfileText(name)).toBe(name);
    }
  });
});
