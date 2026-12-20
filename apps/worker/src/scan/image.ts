/**
 * [VI] Bộ trích chữ của ảnh (G5-02, cách lách 16): ảnh chụp màn hình, danh thiếp, chữ viết, mã QR Zalo/WeChat.
 *      - sharp xoay ảnh theo EXIF, chặn ảnh "bom giải nén" (quá 40 triệu điểm ảnh), thu ảnh to về cạnh dài 2400 điểm
 *        và phóng ảnh nhỏ lên 1200 điểm cho OCR, đổi sang xám; ảnh nền tối (chế độ tối) thì đảo màu; OCR hai lượt: ảnh xám và ảnh đen trắng.
 *      - Tesseract đọc chữ (`vie`, `chi_sim`, `eng`); jsQR đọc mã QR ở hai cỡ ảnh (mã nhỏ trong ảnh to vẫn bắt được).
 *      Chữ đọc được và nội dung QR trả về cho `judgeScan` chấm. Giới hạn đã biết: chữ viết tay khó đọc hơn chữ in, nên
 *      ảnh viết tay có thể lọt; ảnh chụp chéo góc mạnh có thể không đọc được.
 * [EN] The image text extractor (G5-02, evasion 16): screenshots, business cards, writing, Zalo/WeChat QR codes.
 *      - sharp applies EXIF rotation, refuses decompression bombs (over 40 megapixels), shrinks big images to a 2400
 *        pixel long side and enlarges small ones to 1200 for OCR, converts to grey; dark (dark-mode) images are inverted;
 *        OCR runs twice: on the grey and on a black-and-white image.
 *      - Tesseract reads the text (`vie`, `chi_sim`, `eng`); jsQR reads QR codes at two sizes (small codes inside big
 *        photos still decode).
 *      The text and QR payloads go to `judgeScan`. Known limits: handwriting reads worse than print, so handwritten
 *      images may slip through; strongly skewed photos may not read.
 * @req 6.3.6
 */
import jsQR from "jsqr";
import sharp from "sharp";
import type { ScanPart } from "@ttt/domain/moderation";
import type { Extractor } from "./types";
import type { OcrEngine } from "./ocr";

/** [VI] Loại ảnh quét được. / [EN] Scannable image types. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

/** [VI] Số điểm ảnh tối đa (chặn ảnh bom giải nén). / [EN] Pixel cap (decompression bomb guard). */
export const MAX_INPUT_PIXELS = 40_000_000;

const OCR_MAX_SIDE = 2400;
const OCR_MIN_SIDE = 1200;
const QR_SIDES = [1600, 800] as const;
/** [VI] Độ sáng trung bình dưới mức này là ảnh nền tối. / [EN] Mean brightness below this means a dark image. */
const DARK_MEAN = 110;
/** [VI] Ngưỡng đen/trắng sau khi giãn độ tương phản. / [EN] Black/white cut after contrast stretching. */
const BINARY_THRESHOLD = 150;

const open = (bytes: Uint8Array) =>
  sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, animated: false }).rotate();

/**
 * [VI] Hai bản ảnh cho OCR, đều đúng chiều, cỡ vừa, nền sáng chữ tối: bản xám (ảnh chụp sáng không đều) và bản đen
 *      trắng (ảnh chụp màn hình có khung màu, Tesseract hay coi khung là hình và bỏ qua chữ bên trong).
 * [EN] Two OCR images, both upright, sized, dark on light: a grey one (unevenly lit photos) and a black-and-white one
 *      (screenshots with coloured bubbles, which Tesseract tends to treat as pictures and skip).
 * @req 6.3.6
 */
export async function prepareForOcr(bytes: Uint8Array): Promise<{ grey: Buffer; binary: Buffer }> {
  const meta = await open(bytes).metadata();
  const longSide = Math.max(meta.autoOrient.width, meta.autoOrient.height);
  const target =
    longSide > OCR_MAX_SIDE ? OCR_MAX_SIDE : longSide < OCR_MIN_SIDE ? OCR_MIN_SIDE : longSide;
  const grey = open(bytes)
    .flatten({ background: "#ffffff" })
    .resize({ width: target, height: target, fit: "inside", kernel: "lanczos3" })
    .greyscale();
  const stats = await grey.clone().stats();
  const mean = stats.channels[0]?.mean ?? 255;
  const upright = (mean < DARK_MEAN ? grey.negate({ alpha: false }) : grey).normalise();
  const [greyPng, binaryPng] = await Promise.all([
    upright.clone().png().toBuffer(),
    upright.clone().threshold(BINARY_THRESHOLD).png().toBuffer(),
  ]);
  return { grey: greyPng, binary: binaryPng };
}

/**
 * [VI] Nội dung các mã QR đọc được (thử hai cỡ ảnh, bỏ trùng). / [EN] Decoded QR payloads (two sizes, de-duplicated).
 * @req 6.3.6
 */
export async function readQrCodes(bytes: Uint8Array): Promise<string[]> {
  const found = new Set<string>();
  for (const side of QR_SIDES) {
    const { data, info } = await open(bytes)
      .flatten({ background: "#ffffff" })
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const code = jsQR(
      new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
      info.width,
      info.height,
      {
        inversionAttempts: "attemptBoth",
      },
    );
    if (code) found.add(code.data);
  }
  return [...found];
}

/**
 * [VI] Tạo bộ trích chữ cho ảnh: OCR + QR. / [EN] Builds the image extractor: OCR + QR.
 * @req 6.3.6
 */
export function createImageExtractor(ocr: OcrEngine): Extractor {
  return async (input) => {
    const [qr, prepared] = await Promise.all([
      readQrCodes(input.bytes),
      prepareForOcr(input.bytes),
    ]);
    const parts: ScanPart[] = qr.map((text) => ({ source: "qr", text }));
    // [VI] Lần lượt (một luồng OCR), không song song. / [EN] One after another (one OCR thread), never in parallel.
    parts.push({ source: "ocr", text: await ocr.recognize(prepared.grey) });
    parts.push({ source: "ocr", text: await ocr.recognize(prepared.binary) });
    return { parts };
  };
}
