/**
 * [VI] Bộ trích chữ của tài liệu (G5-03, cách lách 18): PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx, G5-04
 *      cho tệp chat). Chữ trích ra được chấm bằng
 *      cùng bộ lọc `contact-guard` với tin nhắn; tên file được quét ở `engine.ts`.
 *      - PDF (unpdf, bản pdfjs không cần canvas): chữ từng trang, link ẩn dưới chữ (chú thích liên kết), và ảnh nhúng
 *        ở 10 trang đầu được OCR như ảnh thường (PDF scan, ảnh chụp danh thiếp dán vào PDF). PDF có trang mà không đọc
 *        được chữ nào (cả OCR) thì ghi `unreadable` để người duyệt. PDF có mật khẩu: chưa quét được, chờ người duyệt.
 *      - Word/Excel: giải nén bằng fflate (giới hạn số mục và dung lượng để chặn "bom zip") rồi đọc thẳng XML, nên bắt
 *        được cả đầu/chân trang, chú thích, hộp chữ, ghi chú ô, tên sheet, thuộc tính tài liệu, link, và ảnh dán trong
 *        file (OCR). Ô số 9 chữ số bắt đầu bằng 3/5/7/8/9 (Excel bỏ mất số 0 đầu của SĐT) được đọc thêm dạng có số 0.
 *        Các ô cách nhau bằng " | "; bộ phát hiện của contact-guard vẫn ghép SĐT bị tách mỗi ô một chữ số (cách lách).
 *      - PowerPoint: chữ trang chiếu, ghi chú, bình luận, link và ảnh dán (OCR), cùng cách đọc XML.
 *      File .doc/.xls đời cũ không hỗ trợ: ghi FAILED để người duyệt.
 * [EN] The document text extractor (G5-03, evasion 18): PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx, G5-04 for
 *      chat files). The text is judged by the
 *      same `contact-guard` filter as chat; the file name is scanned in `engine.ts`.
 *      - PDF (unpdf, the canvas-free pdfjs build): each page's text, links hidden under text (link annotations), and
 *        images embedded in the first 10 pages, OCR'd like any image (scanned PDFs, a business-card photo pasted into a
 *        PDF). A PDF with pages but no readable text at all (OCR included) is marked `unreadable` for review. A
 *        password-protected PDF cannot be scanned yet and waits for review.
 *      - Word/Excel: unzipped with fflate (entry count and size caps against zip bombs), then the XML is read directly,
 *        catching headers/footers, comments, text boxes, cell notes, sheet names, document properties, links, and
 *        pasted images (OCR). A 9-digit number cell starting with 3/5/7/8/9 (Excel drops a phone's leading zero) is
 *        also read with the zero. Cells are joined with " | "; contact-guard still rejoins a phone split one digit per
 *        cell (a dodge).
 *      - PowerPoint: slide text, notes, comments, links and pasted images (OCR), read the same way.
 *      Legacy .doc/.xls files are unsupported: FAILED for review.
 * @req 6.3.6
 */
import { unzipSync, type UnzipFileInfo } from "fflate";
import { extractImages, extractLinks, extractText, getDocumentProxy } from "unpdf";
import type { ScanPart } from "@ttt/domain/scans";
import { UnsupportedFileError, type Extractor, type ExtractorOutput } from "./types";

/** [VI] Loại tài liệu quét được. / [EN] Scannable document types. */
export const DOCUMENT_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;

/** [VI] Số trang PDF có ảnh được OCR. / [EN] PDF pages whose images are OCR'd. */
export const PDF_IMAGE_PAGES = 10;
/** [VI] Số ảnh nhúng tối đa được OCR mỗi file. / [EN] Embedded images OCR'd per file at most. */
export const MAX_EMBEDDED_IMAGES = 8;
/** [VI] Ảnh nhỏ hơn cạnh này là biểu tượng, bỏ qua. / [EN] Images below this side are icons, skipped. */
const MIN_IMAGE_SIDE = 64;
/** [VI] Giới hạn giải nén Word/Excel. / [EN] Word/Excel unzip caps. */
export const ZIP_LIMITS = {
  entries: 2000,
  entryBytes: 50 * 1024 * 1024,
  totalBytes: 150 * 1024 * 1024,
};
/** [VI] Ít hơn chừng này ký tự thì coi như không đọc được chữ. / [EN] Fewer characters means no readable text. */
const READABLE_CHARS = 20;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/iu;
const IMAGE_TYPE: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const visibleChars = (parts: readonly ScanPart[]) =>
  parts.reduce((sum, part) => sum + part.text.replace(/\s/gu, "").length, 0);

function safeChar(code: number, fallback: string): string {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : fallback;
}

/**
 * [VI] Giải mã thực thể XML (`&amp;`, `&#48;`, `&#x30;`...). Số viết bằng thực thể vẫn ra số (không lách được bằng
 *      `&#48;9...`).
 * [EN] Decodes XML entities (`&amp;`, `&#48;`, `&#x30;`...). Digits written as entities still come out as digits (no
 *      evasion through `&#48;9...`).
 * @req 6.3.6
 */
export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/giu, (whole, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith("#x")) return safeChar(Number.parseInt(lower.slice(2), 16), whole);
    if (lower.startsWith("#")) return safeChar(Number.parseInt(lower.slice(1), 10), whole);
    return ENTITIES[lower] ?? whole;
  });
}

/**
 * [VI] Chữ của một phần XML văn bản (Word, hộp chữ, ghi chú): hết đoạn thành xuống dòng, hết ô bảng thành " | ", tab
 *      và ngắt dòng thành dấu cách, bỏ thẻ, giải mã thực thể.
 * [EN] The text of a prose XML part (Word, text boxes, notes): paragraph ends become newlines, table cell ends " | ",
 *      tabs and line breaks spaces; tags are dropped and entities decoded.
 * @req 6.3.6
 */
export function xmlText(xml: string): string {
  const marked = xml
    .replace(/<\/(?:w:p|a:p|p)>/gu, "\n")
    .replace(/<\/(?:w:tc|si)>/gu, " | ")
    .replace(/<(?:w:tab|w:br|w:cr|a:br)\b[^>]*\/>/gu, " ")
    .replace(/<[^>]*>/gu, "");
  return decodeXmlEntities(marked);
}

/**
 * [VI] Chữ của một sheet Excel: ô chuỗi trong dòng (`inlineStr`), ô công thức trả chuỗi và ô số; ô chuỗi dùng chung
 *      (`t="s"`) đã được đọc từ sharedStrings nên bỏ qua chỉ số. Ô cách nhau " | ", hàng cách nhau bằng xuống dòng.
 * [EN] The text of an Excel sheet: inline string cells, formula string results and number cells; shared string cells
 *      (`t="s"`) are read from sharedStrings, so their index is skipped. Cells are joined with " | ", rows with newlines.
 * @req 6.3.6
 */
export function sheetText(xml: string): string {
  const rows: string[] = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu)) {
    const cells: string[] = [];
    for (const cell of (row[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu)) {
      const attrs = cell[1] ?? "";
      const body = cell[2] ?? "";
      const type = /\bt="([^"]*)"/u.exec(attrs)?.[1] ?? "n";
      if (type === "s") continue;
      if (type === "inlineStr") {
        cells.push(xmlText(/<is>([\s\S]*?)<\/is>/u.exec(body)?.[1] ?? ""));
        continue;
      }
      const value = decodeXmlEntities(/<v>([\s\S]*?)<\/v>/u.exec(body)?.[1] ?? "").trim();
      if (!value) continue;
      cells.push(value);
      // [VI] Excel lưu SĐT dạng số thì mất số 0 đầu. / [EN] Excel drops a phone's leading zero when stored as a number.
      if (type === "n" && /^[35789]\d{8}$/u.test(value)) cells.push(`0${value}`);
    }
    if (cells.length > 0) rows.push(cells.join(" | "));
  }
  return rows.join("\n");
}

/**
 * [VI] Giải nén có giới hạn: chỉ lấy mục cần, chặn số mục và dung lượng (bom zip). Zip hỏng hoặc quá lớn là
 *      `UnsupportedFileError` (không thử lại, chờ người duyệt).
 * [EN] Bounded unzip: only the wanted entries, with entry count and size caps (zip bombs). A corrupt or oversized zip
 *      is an `UnsupportedFileError` (no retries, waits for review).
 * @req 6.3.6
 */
export function unzipBounded(
  bytes: Uint8Array,
  wanted: (name: string) => boolean,
  limits = ZIP_LIMITS,
): Record<string, Uint8Array> {
  let entries = 0;
  let total = 0;
  const filter = (file: UnzipFileInfo) => {
    entries += 1;
    if (entries > limits.entries) {
      throw new UnsupportedFileError("[scan] zip quá nhiều mục / too many entries");
    }
    if (!wanted(file.name)) return false;
    if (file.originalSize > limits.entryBytes) {
      throw new UnsupportedFileError("[scan] mục zip quá lớn / entry too big");
    }
    total += file.originalSize;
    if (total > limits.totalBytes)
      throw new UnsupportedFileError("[scan] zip quá lớn / zip too big");
    return true;
  };
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter });
  } catch (error) {
    if (error instanceof UnsupportedFileError) throw error;
    throw new UnsupportedFileError("[scan] file zip hỏng / corrupt zip");
  }
  // [VI] Kích thước khai trong zip có thể sai: kiểm lại sau khi giải nén. / [EN] Declared sizes may lie: re-check.
  const real = Object.values(files).reduce((sum, file) => sum + file.byteLength, 0);
  if (real > limits.totalBytes) throw new UnsupportedFileError("[scan] zip quá lớn / zip too big");
  return files;
}

const WORD_PART =
  /^(?:word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml|docProps\/(?:core|app)\.xml)$/u;
const EXCEL_PART =
  /^(?:xl\/(?:sharedStrings|workbook)\.xml|xl\/worksheets\/sheet\d+\.xml|xl\/comments\d*\.xml|xl\/drawings\/drawing\d+\.xml|docProps\/(?:core|app)\.xml)$/u;
const POWERPOINT_PART =
  /^(?:ppt\/(?:slides\/slide\d+|notesSlides\/notesSlide\d+|comments\/[^/]+|slideMasters\/slideMaster\d+)\.xml|docProps\/(?:core|app)\.xml)$/u;
const RELS =
  /^(?:word|xl|ppt)\/(?:worksheets\/|drawings\/|slides\/|notesSlides\/)?_rels\/[^/]+\.rels$/u;
const MEDIA = /^(?:word|xl|ppt)\/media\/[^/]+$/u;
const OFFICE_PART = { docx: WORD_PART, xlsx: EXCEL_PART, pptx: POWERPOINT_PART } as const;

/** [VI] Link ngoài trong file .rels (link chèn trong Word/Excel). / [EN] External links in a .rels file. */
function relsLinks(xml: string): string[] {
  return [...xml.matchAll(/<Relationship\b[^>]*\bTargetMode="External"[^>]*>/gu)].flatMap(
    (match) => {
      const target = /\bTarget="([^"]*)"/u.exec(match[0])?.[1];
      return target ? [decodeXmlEntities(target)] : [];
    },
  );
}

/** [VI] OCR các ảnh nhúng (tối đa `MAX_EMBEDDED_IMAGES`). / [EN] OCRs embedded images (at most `MAX_EMBEDDED_IMAGES`). */
async function scanImages(
  images: readonly { bytes: Uint8Array; contentType: string }[],
  image: Extractor,
): Promise<ScanPart[]> {
  const parts: ScanPart[] = [];
  for (const item of images.slice(0, MAX_EMBEDDED_IMAGES)) {
    try {
      const out = await image({ bytes: item.bytes, contentType: item.contentType, fileName: null });
      parts.push(...out.parts);
    } catch {
      // [VI] Ảnh nhúng hỏng: bỏ qua ảnh đó, phần chữ vẫn được quét. / [EN] A broken embedded image: skip it only.
    }
  }
  return parts;
}

/**
 * [VI] Tạo bộ trích chữ cho Word/Excel/PowerPoint. / [EN] Builds the Word/Excel/PowerPoint extractor.
 * @req 6.3.6
 */
export function createOfficeExtractor(kind: "docx" | "xlsx" | "pptx", image: Extractor): Extractor {
  const part = OFFICE_PART[kind];
  return async (input) => {
    const files = unzipBounded(
      input.bytes,
      (name) => part.test(name) || RELS.test(name) || MEDIA.test(name),
    );
    const decoder = new TextDecoder("utf-8");
    const parts: ScanPart[] = [];
    const media: { bytes: Uint8Array; contentType: string }[] = [];
    for (const [name, data] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
      if (MEDIA.test(name)) {
        const ext = IMAGE_EXT.exec(name)?.[1]?.toLowerCase();
        const type = ext ? IMAGE_TYPE[ext] : undefined;
        if (type) media.push({ bytes: data, contentType: type });
        continue;
      }
      const xml = decoder.decode(data);
      if (RELS.test(name)) {
        for (const link of relsLinks(xml)) parts.push({ source: "document", text: link });
      } else if (name.startsWith("xl/worksheets/")) {
        parts.push({ source: "document", text: sheetText(xml) });
      } else if (name === "xl/workbook.xml") {
        const sheets = [...xml.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/gu)].map((m) => m[1] ?? "");
        parts.push({ source: "document", text: decodeXmlEntities(sheets.join(" | ")) });
      } else {
        parts.push({ source: "document", text: xmlText(xml) });
      }
    }
    parts.push(...(await scanImages(media, image)));
    return { parts };
  };
}

/**
 * [VI] Tạo bộ trích chữ cho PDF: chữ, link, ảnh nhúng (OCR). / [EN] Builds the PDF extractor: text, links, images (OCR).
 * @req 6.3.6
 */
export function createPdfExtractor(image: Extractor): Extractor {
  return async (input): Promise<ExtractorOutput> => {
    let pdf;
    try {
      // [VI] pdfjs có thể chiếm bộ đệm, nên đưa bản sao. / [EN] pdfjs may take over the buffer, so pass a copy.
      pdf = await getDocumentProxy(new Uint8Array(input.bytes));
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "PasswordException" || name === "InvalidPDFException") {
        throw new UnsupportedFileError(`[scan] PDF không mở được / unreadable PDF: ${name}`);
      }
      throw error;
    }
    try {
      const { text, totalPages } = await extractText(pdf, { mergePages: false });
      const parts: ScanPart[] = text.map((page) => ({ source: "document" as const, text: page }));
      const { links } = await extractLinks(pdf);
      for (const url of links.flat()) parts.push({ source: "document", text: url });
      const images: { bytes: Uint8Array; contentType: string }[] = [];
      for (let page = 1; page <= Math.min(totalPages, PDF_IMAGE_PAGES); page += 1) {
        if (images.length >= MAX_EMBEDDED_IMAGES) break;
        const found = await extractImages(pdf, page, { format: "png" });
        for (const item of found) {
          if (item.width >= MIN_IMAGE_SIDE && item.height >= MIN_IMAGE_SIDE) {
            images.push({ bytes: item.data, contentType: "image/png" });
          }
        }
      }
      parts.push(...(await scanImages(images, image)));
      const unreadable = totalPages > 0 && visibleChars(parts) < READABLE_CHARS;
      return { parts, ...(unreadable ? { unreadable: true } : {}) };
    } finally {
      // [VI] Giải phóng bộ nhớ của tài liệu (tiến trình con dùng lại). / [EN] Free the document (the child is reused).
      await pdf.loadingTask.destroy();
    }
  };
}
