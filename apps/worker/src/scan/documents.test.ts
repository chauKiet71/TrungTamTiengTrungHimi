/**
 * [VI] Test cách lách 18 (G5-03): SĐT/email/link trong PDF (chữ, link ẩn, ảnh nhúng được OCR), Word (thân bài, đầu
 *      trang, bảng, link chèn, ảnh dán), Excel (chuỗi dùng chung, ô số mất số 0 đầu, chuỗi trong dòng, tên sheet, ghi
 *      chú ô) và trong tên file đều bị bắt; tài liệu bài học sạch thì `clean`; số ở các ô cạnh nhau không bị ghép
 *      thành SĐT; thực thể XML `&#48;` không lách được; PDF không có chữ ghi `unreadable`; zip hỏng, bom zip, PDF hỏng
 *      và file .doc cũ báo `UnsupportedFileError` (chờ người duyệt).
 * [EN] Evasion 18 tests (G5-03): phones/emails/links in a PDF (text, a hidden link, an OCR'd embedded image), Word
 *      (body, header, table, inserted link, pasted image), Excel (shared strings, a number cell missing its leading
 *      zero, inline strings, sheet name, cell note) and in the file name are all caught; a clean lesson document is
 *      `clean`; numbers in neighbouring cells never merge into a phone; `&#48;` XML entities do not evade; a PDF without
 *      text is `unreadable`; a corrupt zip, a zip bomb, a broken PDF and a legacy .doc report `UnsupportedFileError`.
 * @req 6.3.6, 6.4
 */
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { judgeScan } from "@ttt/domain/scans";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { DOCUMENT_TYPES, sheetText, unzipBounded, xmlText } from "./documents";
import { createExtractors, extractText, UnsupportedFileError } from "./engine";
import { buildDocx, buildPdf, buildPptx, buildXlsx } from "./fixtures/documents";
import { createOcrEngine } from "./ocr";

const ocr = createOcrEngine();
const extractors = createExtractors(ocr);
const card = new Uint8Array(readFileSync(new URL("./fixtures/images/card.png", import.meta.url)));

async function judge(bytes: Uint8Array, contentType: string, fileName: string | null = null) {
  return judgeScan(await extractText({ bytes, contentType, fileName }, extractors));
}

afterAll(async () => {
  await ocr.close();
});

describe("PDF", () => {
  it("finds a phone in the text", async () => {
    const pdf = buildPdf({ lines: ["Lien he co Lan", "So: 0912.345.678"] });
    expect(await judge(pdf, DOCUMENT_TYPES.pdf)).toEqual({ verdict: "hit", findings: ["phone"] });
  }, 60_000);

  it("finds a hidden contact link", async () => {
    const pdf = buildPdf({
      lines: ["Bam vao day de lam bai tap"],
      link: "https://zalo.me/0912345678",
    });
    expect((await judge(pdf, DOCUMENT_TYPES.pdf)).findings).toContain("link");
  }, 60_000);

  it("OCRs an image-only (scanned) PDF", async () => {
    const jpeg = await sharp(card)
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 92 })
      .toBuffer();
    const meta = await sharp(jpeg).metadata();
    const pdf = buildPdf({
      jpeg: { bytes: new Uint8Array(jpeg), width: meta.width, height: meta.height },
    });
    const result = await judge(pdf, DOCUMENT_TYPES.pdf);
    expect(result.findings).toEqual(expect.arrayContaining(["phone", "email"]));
  }, 60_000);

  it("marks a PDF with nothing readable", async () => {
    expect(await judge(buildPdf({ lines: [] }), DOCUMENT_TYPES.pdf)).toEqual({
      verdict: "hit",
      findings: ["unreadable"],
    });
  }, 60_000);

  it("passes a clean lesson sheet", async () => {
    const pdf = buildPdf({
      lines: ["Bai 3: Ni hao", "Lop HSK2 - 19:30 ngay 17/12/2026", "Hoc phi 1.500.000d"],
    });
    expect(await judge(pdf, DOCUMENT_TYPES.pdf)).toEqual({ verdict: "clean", findings: [] });
  }, 60_000);

  it("refuses a broken PDF", async () => {
    const broken = new TextEncoder().encode("%PDF-1.4\nrác / garbage");
    await expect(judge(broken, DOCUMENT_TYPES.pdf)).rejects.toBeInstanceOf(UnsupportedFileError);
  }, 60_000);
});

describe("Word", () => {
  it("finds contacts in the body, header, table and links", async () => {
    expect(
      (await judge(buildDocx({ body: ["Gọi cô: 0987 654 321"] }), DOCUMENT_TYPES.docx)).findings,
    ).toEqual(["phone"]);
    expect(
      (await judge(buildDocx({ header: "lan.hsk@gmail.com" }), DOCUMENT_TYPES.docx)).findings,
    ).toEqual(["email"]);
    expect(
      (await judge(buildDocx({ tableRow: ["Zalo", "0912 345 678"] }), DOCUMENT_TYPES.docx))
        .findings,
    ).toEqual(["phone"]);
    expect(
      (
        await judge(
          buildDocx({ body: ["Nhóm lớp"], link: "https://t.me/lophsk" }),
          DOCUMENT_TYPES.docx,
        )
      ).findings,
    ).toEqual(["link"]);
  }, 60_000);

  it("OCRs a pasted image", async () => {
    const result = await judge(
      buildDocx({ body: ["Thông tin GV"], image: card }),
      DOCUMENT_TYPES.docx,
    );
    expect(result.findings).toEqual(expect.arrayContaining(["phone", "email"]));
  }, 60_000);

  it("is not fooled by digits written as XML entities", async () => {
    const docx = buildDocx({ body: ["&#48;912 345 678"] });
    expect((await judge(docx, DOCUMENT_TYPES.docx)).findings).toEqual(["phone"]);
  }, 60_000);

  it("passes a clean lesson document", async () => {
    const docx = buildDocx({
      body: ["Bài 5: 你好吗？", "Bài tập trang 12, câu 3", "Nộp trước 19:30 ngày 20/12/2026"],
    });
    expect(await judge(docx, DOCUMENT_TYPES.docx)).toEqual({ verdict: "clean", findings: [] });
  }, 60_000);
});

describe("Excel", () => {
  it("finds phones in shared strings, number cells, inline strings, sheet names and notes", async () => {
    const shared = buildXlsx({
      shared: ["Họ tên", "SĐT 0912-345-678"],
      rows: [[{ s: 0 }, { s: 1 }]],
    });
    expect((await judge(shared, DOCUMENT_TYPES.xlsx)).findings).toEqual(["phone"]);
    const number = buildXlsx({ rows: [[912345678]] });
    expect((await judge(number, DOCUMENT_TYPES.xlsx)).findings).toEqual(["phone"]);
    const inline = buildXlsx({ rows: [[{ inline: "mail: an.nguyen@yahoo.com" }]] });
    expect((await judge(inline, DOCUMENT_TYPES.xlsx)).findings).toEqual(["email"]);
    const sheet = buildXlsx({ sheetName: "0909 111 222", rows: [[1]] });
    expect((await judge(sheet, DOCUMENT_TYPES.xlsx)).findings).toEqual(["phone"]);
    const note = buildXlsx({ rows: [[1]], comment: "gọi 0933 444 555" });
    expect((await judge(note, DOCUMENT_TYPES.xlsx)).findings).toEqual(["phone"]);
  }, 60_000);

  it("keeps a score sheet clean but catches a phone split one digit per cell", async () => {
    const scores = buildXlsx({
      rows: [
        [{ inline: "Họ tên" }, { inline: "Nghe" }, { inline: "Đọc" }, { inline: "Tổng" }],
        [{ inline: "Lan" }, 8, 9, 7.5, 24.5],
        [1500000, 210, 300, { inline: "17/12/2026" }],
      ],
    });
    expect(await judge(scores, DOCUMENT_TYPES.xlsx)).toEqual({ verdict: "clean", findings: [] });
    // [VI] Mỗi ô một chữ số là cách lách (ca 18): vẫn bị bắt. / [EN] One digit per cell is a dodge (case 18): caught.
    const split = buildXlsx({ rows: [[0, 9, 1, 2, 3, 4, 5, 6, 7, 8]] });
    expect((await judge(split, DOCUMENT_TYPES.xlsx)).findings).toContain("phone");
  }, 60_000);
});

describe("PowerPoint and audio (G5-04 chat files)", () => {
  it("reads slide text and speaker notes", async () => {
    expect(await judge(buildPptx({ slides: ["Bài 3: 你好"] }), DOCUMENT_TYPES.pptx)).toEqual({
      verdict: "clean",
      findings: [],
    });
    const notes = buildPptx({ slides: ["Bài 3"], notes: "Liên hệ cô Lan 0912 345 678" });
    expect((await judge(notes, DOCUMENT_TYPES.pptx)).findings).toContain("phone");
  }, 60_000);

  it("checks only the name of an audio file", async () => {
    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);
    expect(await judge(mp3, "audio/mpeg", "bai-nghe-3.mp3")).toEqual({
      verdict: "clean",
      findings: [],
    });
    expect((await judge(mp3, "audio/mpeg", "goi-0912345678.mp3")).findings).toEqual([
      "phone",
      "file_name",
    ]);
  }, 60_000);
});

describe("file name and unsupported files", () => {
  it("flags a contact in the file name", async () => {
    const result = await judge(
      buildDocx({ body: ["Bài 1"] }),
      DOCUMENT_TYPES.docx,
      "bai-1-zalo-0912345678.docx",
    );
    expect(result.findings).toEqual(["phone", "file_name"]);
  }, 60_000);

  it("refuses legacy Office files, corrupt zips and zip bombs", async () => {
    await expect(
      judge(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), "application/msword"),
    ).rejects.toBeInstanceOf(UnsupportedFileError);
    await expect(judge(new Uint8Array([1, 2, 3]), DOCUMENT_TYPES.docx)).rejects.toBeInstanceOf(
      UnsupportedFileError,
    );
    const bomb = zipSync({ "word/document.xml": strToU8("a".repeat(2_000_000)) });
    expect(() =>
      unzipBounded(bomb, () => true, { entries: 10, entryBytes: 1_000_000, totalBytes: 1_000_000 }),
    ).toThrow(UnsupportedFileError);
  }, 60_000);
});

describe("XML helpers", () => {
  it("keeps paragraphs and cells apart", () => {
    expect(xmlText("<w:p><w:t>a</w:t></w:p><w:tc><w:p><w:t>b</w:t></w:p></w:tc>")).toBe(
      "a\nb\n | ",
    );
    expect(
      sheetText('<row r="1"><c r="A1"><v>1</v></c><c r="B1" t="s"><v>7</v></c><c r="C1"/></row>'),
    ).toBe("1");
  });
});
