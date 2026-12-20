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
import type { ScanExtract, ScanPart } from "@ttt/domain/moderation";

/** [VI] Một file cần trích chữ. / [EN] One file to extract text from. */
export interface ScanInput {
  bytes: Uint8Array;
  contentType: string;
  fileName: string | null;
}

/** [VI] Kết quả của một bộ trích. / [EN] One extractor's output. */
export interface ExtractorOutput {
  parts: ScanPart[];
  unreadable?: boolean;
}

/** [VI] Một bộ trích chữ theo loại file. / [EN] One extractor for a file type. */
export type Extractor = (input: ScanInput) => Promise<ExtractorOutput>;

/** [VI] Loại file chưa quét được: ghi FAILED ngay để người duyệt. / [EN] An unscannable type: FAILED at once for review. */
export class UnsupportedFileError extends Error {
  override name = "UnsupportedFileError";
}

/** [VI] Tối đa chừng này ký tự chữ mỗi file (đủ để bắt liên lạc, chặn file "bom chữ"). / [EN] Text cap per file. */
export const MAX_TEXT_CHARS = 2_000_000;

const plainText: Extractor = (input) =>
  Promise.resolve({
    parts: [{ source: "document", text: new TextDecoder("utf-8").decode(input.bytes) }],
  });

/**
 * [VI] Bảng loại file → bộ trích. G5-02 thêm ảnh (OCR + QR), G5-03 thêm PDF/Word/Excel.
 * [EN] File type → extractor table. G5-02 adds images (OCR + QR), G5-03 adds PDF/Word/Excel.
 */
export const EXTRACTORS: Readonly<Record<string, Extractor>> = {
  "text/plain": plainText,
};

/**
 * [VI] Trích chữ của một file: tên file + phần chữ của bộ trích theo loại. Chữ dài quá thì cắt bớt.
 * [EN] Extracts a file's text: the file name plus its type's extractor output. Overlong text is truncated.
 * @req 6.3.6
 */
export async function extractText(
  input: ScanInput,
  extractors: Readonly<Record<string, Extractor>> = EXTRACTORS,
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
