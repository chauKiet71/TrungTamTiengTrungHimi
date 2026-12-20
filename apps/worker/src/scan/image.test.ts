/**
 * [VI] Test cách lách 16 (G5-02) với OCR Tesseract và jsQR thật: danh thiếp, ảnh chụp màn hình chế độ tối, chữ Hán kèm
 *      số, phông kiểu viết tay, ảnh chụp xoay theo EXIF đều ra `hit` loại `phone`; mã QR Zalo/WeChat (kể cả mã nhỏ trong
 *      ảnh to) ra `qr` + `link`; ảnh bài học có ngày, giờ, học phí thì `clean`; ảnh "bom giải nén" bị từ chối.
 * [EN] Evasion 16 tests (G5-02) with real Tesseract OCR and jsQR: a business card, a dark-mode screenshot, Chinese text
 *      with a number, a handwriting-style font and an EXIF-rotated photo all give a `phone` hit; Zalo/WeChat QR codes
 *      (even a small one in a big photo) give `qr` + `link`; a lesson picture with a date, time and fee is `clean`; a
 *      decompression bomb is refused.
 * @req 6.3.6, 6.4
 */
import { readFileSync } from "node:fs";
import { judgeScan } from "@ttt/domain/moderation";
import QRCode from "qrcode";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { createExtractors, extractText } from "./engine";
import { MAX_INPUT_PIXELS } from "./image";
import { createOcrEngine } from "./ocr";

const ocr = createOcrEngine();
const extractors = createExtractors(ocr);
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/images/${name}`, import.meta.url)));

async function judge(bytes: Uint8Array, contentType = "image/png") {
  const extract = await extractText({ bytes, contentType, fileName: null }, extractors);
  return judgeScan(extract);
}

afterAll(async () => {
  await ocr.close();
});

describe("image scanning (evasion 16)", () => {
  it.each(["card.png", "chat-dark.png", "chinese.png", "script.png"])(
    "finds the phone in %s",
    async (name) => {
      const result = await judge(fixture(name));
      expect(result.verdict).toBe("hit");
      expect(result.findings).toContain("phone");
    },
    60_000,
  );

  it("also finds the email on the business card", async () => {
    expect((await judge(fixture("card.png"))).findings).toEqual(["phone", "email"]);
  }, 60_000);

  it("reads a photo stored sideways with an EXIF orientation", async () => {
    const sideways = await sharp(fixture("card.png"))
      .rotate(-90)
      .jpeg({ quality: 90 })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const result = await judge(new Uint8Array(sideways), "image/jpeg");
    expect(result.findings).toContain("phone");
  }, 60_000);

  it("flags Zalo and WeChat QR codes", async () => {
    for (const link of ["https://zalo.me/0912345678", "https://u.wechat.com/kAbCdEf12345"]) {
      const png = await QRCode.toBuffer(link, { width: 400, margin: 2 });
      const result = await judge(new Uint8Array(png));
      expect(result.verdict).toBe("hit");
      expect(result.findings).toEqual(expect.arrayContaining(["qr", "link"]));
    }
  }, 60_000);

  it("finds a small QR code inside a big photo", async () => {
    const qr = await QRCode.toBuffer("https://zalo.me/g/lophsk", { width: 300, margin: 2 });
    const photo = await sharp({
      create: { width: 3000, height: 2200, channels: 3, background: "#7a8c6e" },
    })
      .composite([{ input: qr, left: 2400, top: 1700 }])
      .jpeg()
      .toBuffer();
    const result = await judge(new Uint8Array(photo), "image/jpeg");
    expect(result.findings).toContain("qr");
  }, 60_000);

  it("passes a lesson picture with a date, time and fee", async () => {
    expect(await judge(fixture("lesson.png"))).toEqual({ verdict: "clean", findings: [] });
  }, 60_000);

  it("refuses a decompression bomb", async () => {
    const side = Math.ceil(Math.sqrt(MAX_INPUT_PIXELS)) + 100;
    const bomb = await sharp({
      create: { width: side, height: side, channels: 3, background: "#000000" },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await expect(judge(new Uint8Array(bomb))).rejects.toThrow();
  }, 60_000);
});
