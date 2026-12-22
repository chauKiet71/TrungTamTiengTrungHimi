/**
 * [VI] Bộ máy trích chữ của bộ quét (6.3.6), chạy trong tiến trình con (`scan-child.ts`), không bao giờ trong tiến
 *      trình worker chính. Nhận byte của file + loại file + tên file, trả các đoạn chữ để `judgeScan` chấm. Mỗi loại
 *      file có một bộ trích riêng; loại không hỗ trợ thì ném `UnsupportedFileError` (không thử lại). Tên file luôn được
 *      đưa vào để quét (cách lách 18).
 * [EN] The scanner's text extraction engine (6.3.6). Runs in the child process (`scan-child.ts`), never in the main
 *      worker process. Takes the file bytes, type and name, and returns the text pieces for `judgeScan`. Each file type
 *      has its own extractor; an unsupported type throws `UnsupportedFileError` (never retried). The file name is
 *      always scanned too (evasion 18).
 * @req 6.3.6
 */
import type { ScanExtract, ScanPart } from "@ttt/domain/scans";
import { createOfficeExtractor, createPdfExtractor, DOCUMENT_TYPES } from "./documents";
import { createImageExtractor, IMAGE_TYPES } from "./image";
import type { OcrEngine } from "./ocr";
import { UnsupportedFileError, type Extractor, type ScanInput } from "./types";

export {
  UnsupportedFileError,
  type Extractor,
  type ExtractorOutput,
  type ScanInput,
} from "./types";

/** [VI] Tối đa chừng này ký tự chữ mỗi file (đủ để bắt liên lạc, chặn file "bom chữ"). / [EN] Text cap per file. */
export const MAX_TEXT_CHARS = 2_000_000;

/**
 * [VI] Âm thanh (mp3/m4a): không có chữ để đọc, chỉ quét tên file (không chuyển giọng nói thành chữ, mục 6.3.6).
 * [EN] Audio (mp3/m4a): no text to read, only the file name is scanned (no speech-to-text, section 6.3.6).
 */
const AUDIO_TYPES = ["audio/mpeg", "audio/mp4"] as const;
const nameOnly: Extractor = () => Promise.resolve({ parts: [] });

const plainText: Extractor = (input) =>
  Promise.resolve({
    parts: [{ source: "document", text: new TextDecoder("utf-8").decode(input.bytes) }],
  });

/**
 * [VI] Bảng loại file → bộ trích: chữ thường, ảnh (OCR + QR, G5-02), PDF/Word/Excel (G5-03, ảnh nhúng cũng được OCR),
 *      PowerPoint và âm thanh (G5-04, để quét mọi loại tệp chat gửi được).
 * [EN] File type → extractor table: plain text, images (OCR + QR, G5-02), PDF/Word/Excel (G5-03, embedded images are
 *      OCR'd too), PowerPoint and audio (G5-04, so every file type chat accepts can be scanned).
 * @req 6.3.6
 */
export function createExtractors(ocr: OcrEngine): Readonly<Record<string, Extractor>> {
  const image = createImageExtractor(ocr);
  return {
    "text/plain": plainText,
    ...Object.fromEntries(IMAGE_TYPES.map((type) => [type, image])),
    [DOCUMENT_TYPES.pdf]: createPdfExtractor(image),
    [DOCUMENT_TYPES.docx]: createOfficeExtractor("docx", image),
    [DOCUMENT_TYPES.xlsx]: createOfficeExtractor("xlsx", image),
    [DOCUMENT_TYPES.pptx]: createOfficeExtractor("pptx", image),
    ...Object.fromEntries(AUDIO_TYPES.map((type) => [type, nameOnly])),
  };
}

/**
 * [VI] Trích chữ của một file: tên file + phần chữ của bộ trích theo loại. Chữ dài quá thì cắt bớt.
 * [EN] Extracts a file's text: the file name plus its type's extractor output. Overlong text is truncated.
 * @req 6.3.6
 */
export async function extractText(
  input: ScanInput,
  extractors: Readonly<Record<string, Extractor>>,
): Promise<ScanExtract> {
  const extractor = extractors[input.contentType];
  if (!extractor) {
    throw new UnsupportedFileError(
      `[scan] loại file chưa hỗ trợ / unsupported type: ${input.contentType}`,
    );
  }
  const out = await extractor(input);
  let budget = MAX_TEXT_CHARS;
  const parts: ScanPart[] = [];
  if (input.fileName) parts.push({ source: "file_name", text: input.fileName });
  for (const part of out.parts) {
    if (budget <= 0) break;
    const text = part.text.slice(0, budget);
    budget -= text.length;
    if (text.trim()) parts.push({ source: part.source, text });
  }
  return { parts, ...(out.unreadable === true ? { unreadable: true } : {}) };
}
