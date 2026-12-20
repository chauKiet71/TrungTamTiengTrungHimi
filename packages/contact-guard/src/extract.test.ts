/**
 * [VI] Test bước trích chuỗi số (G3-02, mục 6.3.2): khoảng xen tối đa 3 ký tự, mỗi số một dòng, từ chỉ hàng và đoạn
 *      được bảo vệ cắt chuỗi, chữ cái giống số chỉ trong chuỗi ≥ 6 chữ số, nhận diện SĐT Việt Nam.
 * [EN] Run extraction tests (G3-02, section 6.3.2): at most 3 characters between digits, one digit per line,
 *      magnitude words and protected spans break runs, look-alikes only in runs of 6+ digits, Vietnamese phone check.
 * @req 6, 6.1
 * @see requirements 6.3 step 2, 6.4
 */
import { describe, expect, it } from "vitest";
import { extractRuns, protectedUnits, strictPhone } from "./extract";
import { normalizeText, toDigitText } from "./normalize";

const layer = (input: string) => toDigitText(normalizeText(input));
const runsOf = (input: string, lookalikes = false): string[] => {
  const source = layer(input);
  return extractRuns(source, { protect: protectedUnits(source), lookalikes }).map((r) => r.digits);
};
const protectedText = (input: string): string => {
  const source = layer(input);
  const marks = protectedUnits(source);
  return marks.map((mark, index) => (mark ? source.text.charAt(index) : "_")).join("");
};

describe("strictPhone", () => {
  it("nhận di động và cố định Việt Nam / accepts Vietnamese mobiles and landlines", () => {
    expect(strictPhone("0912345678")).toBe("0912345678");
    expect(strictPhone("84387654321")).toBe("0387654321");
    expect(strictPhone("0084567890123")).toBe("0567890123");
    expect(strictPhone("02838123456")).toBe("02838123456");
    expect(strictPhone("842438123456")).toBe("02438123456");
  });

  it("từ chối đầu 01, thiếu/thừa số / rejects 01 prefixes and wrong lengths", () => {
    expect(strictPhone("0123456789")).toBeNull();
    expect(strictPhone("091234567")).toBeNull();
    expect(strictPhone("09123456789")).toBeNull();
    expect(strictPhone("0612345678")).toBeNull();
  });
});

describe("extractRuns", () => {
  it("ca 1, 11: tối đa 3 ký tự xen giữa hai chữ số / at most 3 characters between digits", () => {
    expect(runsOf("0912 345 678")).toEqual(["0912345678"]);
    expect(runsOf("0a9b1c2")).toEqual(["0912"]);
    expect(runsOf("0*9*1*2")).toEqual(["0912"]);
    expect(runsOf("0 🙂 9 🙂 1")).toEqual(["091"]);
    expect(runsOf("09 vào lúc 12")).toEqual(["09", "12"]);
  });

  it("ca 12: mỗi số một dòng / one digit per line", () => {
    expect(runsOf("0\n9\n1\n2\r\n3")).toEqual(["09123"]);
  });

  it("ghi nhóm và chữ xen giữa nhóm / records groups and separators", () => {
    const source = layer("(091) 234-5678");
    const [run] = extractRuns(source);
    expect(run?.groups).toEqual([
      { from: 0, to: 3 },
      { from: 3, to: 6 },
      { from: 6, to: 10 },
    ]);
    expect(run?.seps).toEqual([") ", "-"]);
  });

  it("từ chỉ hàng cắt chuỗi / magnitude words break runs", () => {
    expect(runsOf("十一 十二 十三")).toEqual(["1", "2", "3"]);
    expect(runsOf("hai mươi ba")).toEqual(["2", "3"]);
  });

  it("đoạn được bảo vệ cắt chuỗi / protected spans break runs", () => {
    expect(runsOf("17/12/2026 19:30")).toEqual([]);
    expect(runsOf("1.500.000đ 2.000.000đ")).toEqual([]);
  });

  it("ca 9: chữ cái giống số chỉ khi chuỗi ≥ 6 chữ số / look-alikes only in 6+ digit runs", () => {
    expect(runsOf("O9l2345678", true)).toEqual(["0912345678"]);
    expect(runsOf("O9l2", true)).toEqual([]);
    expect(runsOf("SOS Bo 123456", true)).toEqual(["123456"]);
    expect(runsOf("O9l2345678")).toEqual(["92345678"]);
  });
});

describe("protectedUnits", () => {
  it("bảo vệ ngày, giờ, tiền, điểm, ISBN, mã HV / protects dates, times, money, scores, ISBN, codes", () => {
    expect(protectedText("17/12/2026")).toBe("17/12/2026");
    expect(protectedText("19:30")).toBe("19:30");
    expect(protectedText("9h30")).toBe("9h30");
    expect(protectedText("1.500.000đ")).toBe("1.500.000_");
    expect(protectedText("1,5tr")).toBe("1,5tr");
    expect(protectedText("1500000")).toBe("1500000");
    expect(protectedText("210/300")).toBe("210/300");
    expect(protectedText("HV000123")).toBe("HV000123");
    expect(protectedText("ISBN 978-7-5619-5321-8")).toBe("ISBN 978-7-5619-5321-8");
    expect(protectedText("trang 45")).toBe("trang 45");
  });

  it("không bảo vệ đoạn mà chữ số là SĐT / never protects a span that is a phone", () => {
    expect(protectedText("84.912.345.678")).toBe("______________");
    expect(protectedText("09/12/34/56/78")).toBe("______________");
    expect(protectedText("trang 0912345678")).toBe("________________");
    expect(protectedText("SDT0912345678")).toBe("_____________");
  });
});
