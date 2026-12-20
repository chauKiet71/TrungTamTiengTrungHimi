/**
 * [VI] Kiểu dùng chung của bộ máy quét (G5-01): một file cần trích chữ, bộ trích theo loại file, lỗi loại file chưa hỗ
 *      trợ. Tách riêng để `engine.ts` và các bộ trích (ảnh, tài liệu) không import vòng lẫn nhau.
 * [EN] Shared scan engine types (G5-01): a file to extract, a per-type extractor, the unsupported-type error. Kept apart
 *      so `engine.ts` and the extractors (images, documents) never import each other in a cycle.
 * @req 6.3.6
 */
import type { ScanPart } from "@ttt/domain/moderation";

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
