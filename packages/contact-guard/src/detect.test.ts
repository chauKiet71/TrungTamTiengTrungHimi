/**
 * [VI] Test bước nhận diện (G3-02, mục 6.3.3–7): vị trí đoạn che, chuỗi đảo ngược, chuỗi 10–15 số, dãy đếm, email viết
 *      bằng chữ, ID sau từ khóa, link và scheme, Base64/hex, cờ SUSPICIOUS, SĐT tách qua nhiều tin (`detectAcross`).
 * [EN] Detection step tests (G3-02, section 6.3.3–7): mask spans, reversed runs, 10–15 digit runs, counting
 *      sequences, spelled emails, IDs after keywords, links and schemes, Base64/hex, the SUSPICIOUS flag, phones split
 *      across messages (`detectAcross`).
 * @req 6, 6.1
 * @see requirements 6.2, 6.3
 */
import { describe, expect, it } from "vitest";
import { analyzeText, decodeBase64, decodeHex, detectAcross } from "./detect";
import { HIDDEN_LINK, MASK_STARS } from "./mask";

const kinds = (input: string): string[] => analyzeText(input).detections.map((d) => d.kind);
const masks = (input: string): string[] => analyzeText(input).detections.map((d) => d.text);

describe("analyzeText: SĐT / phones", () => {
  it("trả vị trí gốc của cả đoạn viết lách / returns the original span of the whole evasive run", () => {
    const input = "Gọi không chín 1 2 3 4 5 6 7 8 nhé";
    const [hit] = analyzeText(input).detections;
    expect(hit).toMatchObject({ kind: "phone", text: "091********78", flag: "PHONE_MASKED" });
    expect(input.slice(hit?.start, hit?.end)).toBe("không chín 1 2 3 4 5 6 7 8");
  });

  it("lấy cả dấu + hoặc ( đứng sát / takes an adjacent + or (", () => {
    const input = "số +84 912 345 678";
    const [hit] = analyzeText(input).detections;
    expect(input.slice(hit?.start, hit?.end)).toBe("+84 912 345 678");
  });

  it("ca 14: chuỗi đảo ngược / reversed runs", () => {
    expect(masks("876543 2190")).toEqual(["091********78"]);
    expect(masks("654321 83820 nhé")).toEqual(["028********56"]);
  });

  it("chuỗi 10–15 số khác cũng bị che / other 10–15 digit runs are masked", () => {
    expect(masks("+86 138 0013 8765")).toEqual(["861********65"]);
    expect(masks("số 12345678901234567")).toEqual([]);
  });

  it("dãy đếm, danh sách, năm, số tròn nghìn không bị che / counting, lists, years, round thousands", () => {
    expect(kinds("0123456789")).toEqual([]);
    expect(kinds("9876543210")).toEqual([]);
    expect(kinds("1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11")).toEqual([]);
    expect(kinds("2, 4, 6, 8, 10, 12, 14")).toEqual([]);
    expect(kinds("năm 2024 2025 2026")).toEqual([]);
    expect(kinds("15000000000")).toEqual([]);
  });

  it("số mẫu đầu 01 trong bài học không bị che / sample numbers starting 01 stay", () => {
    expect(kinds("我的电话号码是零一二三四五六七八")).toEqual([]);
  });
});

describe("analyzeText: email, @tên, ID / emails, handles, IDs", () => {
  it("ca 22: email viết bằng chữ / spelled emails", () => {
    expect(masks("lan (a còng) gmail chấm com")).toEqual(["la********@gmail.com"]);
    expect(masks("lan a còng gmail chấm com")).toEqual(["la********@gmail.com"]);
    expect(masks("lan at gmail dot com")).toEqual(["la********@gmail.com"]);
    expect(masks("lan[at]gmail")).toEqual(["la********@gmail"]);
    expect(masks("lan(at)yahoo(dot)com(dot)vn")).toEqual(["la********@yahoo.com.vn"]);
    expect(masks("mail lan@gmail.com. Hẹn gặp")).toEqual(["la********@gmail.com"]);
  });

  it("không nhận nhầm chữ 'at' thường / ordinary 'at' is not an email", () => {
    expect(kinds("I am at home")).toEqual([]);
    expect(kinds("see you at school dot")).toEqual([]);
  });

  it("ca 22: ID sau từ khóa, bỏ qua chữ thường / IDs after keywords skip plain words", () => {
    expect(masks("zalo của cô Lan là lanhoa99")).toEqual(["la********"]);
    expect(masks("wechat id: lanhsk2020")).toEqual(["la********"]);
    expect(masks("微信 lan_hsk")).toEqual(["la********"]);
    expect(masks("tele @lanhoa")).toEqual(["@la********"]);
    expect(kinds("zalo trung tam tieng trung nhe")).toEqual([]);
    expect(kinds("vào zalo nhóm lớp nhé")).toEqual([]);
  });

  it("ID phải nằm trong 30 ký tự sau từ khóa / IDs must sit within 30 characters", () => {
    expect(kinds("zalo thì lớp mình không dùng đâu các em ơi, lanhoa99")).toEqual([]);
  });
});

describe("analyzeText: link, mã hóa / links, encodings", () => {
  it("ca 19: domain liên lạc và scheme / contact domains and schemes", () => {
    expect(masks("https://zalo.me/g/abc123, fb.com/lan.hoa")).toEqual([HIDDEN_LINK, HIDDEN_LINK]);
    expect(analyzeText("tel: +84 912 345 678").detections).toMatchObject([
      { kind: "link", text: HIDDEN_LINK, flag: "PHONE_MASKED" },
    ]);
    expect(kinds("xem https://hsk.cn/bai-12 nhé")).toEqual([]);
  });

  it("ca 20: Base64 và hex giải mã ra thông tin liên lạc / Base64 and hex decoding", () => {
    expect(masks("MDkxMjM0NTY3OA==")).toEqual(["091********78"]);
    expect(masks("MDkxMjM0NTY3OA")).toEqual(["091********78"]);
    expect(masks("0x30393132333435363738")).toEqual(["091********78"]);
    expect(masks("aHR0cHM6Ly96YWxvLm1lL2xhbmhvYQ==")).toEqual([HIDDEN_LINK]);
    expect(kinds("Internationalization")).toEqual([]);
  });

  it("giải mã Base64/hex / decodes Base64/hex", () => {
    expect(new TextDecoder().decode(decodeBase64("aGk=") ?? new Uint8Array())).toBe("hi");
    expect(decodeBase64("abcde")).toBeNull();
    expect(decodeHex("6869")).toEqual(Uint8Array.from([0x68, 0x69]));
    expect(decodeHex("686")).toBeNull();
  });
});

describe("analyzeText: SUSPICIOUS", () => {
  it("6 chữ số gần từ khóa thì nghi ngờ / 6 digits near a keyword", () => {
    expect(analyzeText("gọi mình 0912 3").suspicious).toBe(false);
    expect(analyzeText("gọi mình 0912 3456").suspicious).toBe(true);
    expect(analyzeText("电话 13800138").suspicious).toBe(true);
    expect(analyzeText("0912 3456 hôm qua em đi học về muộn lắm cô ạ").suspicious).toBe(false);
  });

  it("cụm tên riêng sau face/fb/phây / a proper-name phrase after face/fb/phây", () => {
    expect(analyzeText("phây Trần Thu Hà").suspicious).toBe(true);
    expect(analyzeText("fb mình ít dùng").suspicious).toBe(false);
  });

  it("số đã che không tính lại / masked digits do not count again", () => {
    expect(analyzeText("số 0912345678").suspicious).toBe(false);
  });
});

describe("detectAcross (ca 13 / case 13)", () => {
  it("SĐT tách qua 3 tin / a phone split over 3 messages", () => {
    expect(detectAcross(["0912", "345", "678"])).toEqual({
      matched: true,
      messages: [0, 1, 2],
      phones: ["091********78"],
      texts: [MASK_STARS, MASK_STARS, MASK_STARS],
    });
  });

  it("chỉ che phần chứa số trong từng tin / masks only the digit part of each message", () => {
    const result = detectAcross(["chào cô", "Số mình là 0912", "345 678 nha"]);
    expect(result.messages).toEqual([1, 2]);
    expect(result.texts).toEqual(["chào cô", `Số mình là ${MASK_STARS}`, `${MASK_STARS} nha`]);
  });

  it("bằng chữ qua nhiều tin / spelled out across messages", () => {
    expect(detectAcross(["không chín một hai", "ba bốn năm", "sáu bảy tám"]).matched).toBe(true);
  });

  it("không báo SĐT gọn trong một tin hay số thường / ignores single-message phones and plain numbers", () => {
    expect(detectAcross(["0912345678", "ok"]).matched).toBe(false);
    expect(detectAcross(["bài 12", "trang 45", "17/12/2026 19:30"]).matched).toBe(false);
  });
});
