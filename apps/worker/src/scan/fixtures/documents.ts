/**
 * [VI] Dựng tài liệu mẫu cho test bộ quét file (G5-03): PDF tối giản (chữ, link ẩn, ảnh JPEG nhúng), Word và Excel
 *      dạng zip OOXML chỉ gồm các phần XML cần. Dựng lúc chạy test để không phải commit file nhị phân. Mọi SĐT, email
 *      là số giả.
 * [EN] Builds sample documents for the file scanner tests (G5-03): a minimal PDF (text, a hidden link, an embedded
 *      JPEG), and Word and Excel as OOXML zips holding only the needed XML parts. Built at test time so no binaries
 *      are committed. Every phone and email is fake.
 * @req 6.3.6
 */
import { strToU8, zipSync } from "fflate";

const latin1 = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);

/** [VI] Tùy chọn PDF mẫu. / [EN] Sample PDF options. */
export interface PdfOptions {
  /** [VI] Các dòng chữ (chỉ ASCII, phông Helvetica có sẵn). / [EN] Text lines (ASCII only, built-in Helvetica). */
  lines?: string[];
  /** [VI] Link ẩn phủ lên trang. / [EN] A hidden link over the page. */
  link?: string;
  /** [VI] Ảnh JPEG nhúng. / [EN] An embedded JPEG. */
  jpeg?: { bytes: Uint8Array; width: number; height: number };
}

/**
 * [VI] Dựng một PDF một trang hợp lệ (có bảng xref đúng). / [EN] Builds a valid one-page PDF (with a correct xref).
 * @req 6.3.6
 */
export function buildPdf(options: PdfOptions): Uint8Array {
  const lines = options.lines ?? [];
  const escape = (text: string) => text.replace(/[\\()]/gu, (char) => `\\${char}`);
  let content = lines
    .map((line, index) => `BT /F1 20 Tf 50 ${String(740 - index * 34)} Td (${escape(line)}) Tj ET`)
    .join("\n");
  if (options.jpeg) content += "\nq 480 0 0 240 50 300 cm /Im1 Do Q";
  const objects: (string | Uint8Array[])[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  const annots = options.link ? " /Annots [6 0 R]" : "";
  const xobject = options.jpeg ? " /XObject << /Im1 7 0 R >>" : "";
  objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >>${xobject} >>${annots} >>`,
  );
  objects.push(`<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push(
    options.link
      ? `<< /Type /Annot /Subtype /Link /Rect [0 0 612 792] /Border [0 0 0] /A << /S /URI /URI (${escape(options.link)}) >> >>`
      : "<< >>",
  );
  if (options.jpeg) {
    const { bytes, width, height } = options.jpeg;
    objects.push([
      latin1(
        `<< /Type /XObject /Subtype /Image /Width ${String(width)} /Height ${String(height)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${String(bytes.byteLength)} >>\nstream\n`,
      ),
      bytes,
      latin1("\nendstream"),
    ]);
  }
  const chunks: Uint8Array[] = [latin1("%PDF-1.4\n")];
  let offset = chunks[0]?.byteLength ?? 0;
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(offset);
    const pieces = [
      latin1(`${String(index + 1)} 0 obj\n`),
      ...(typeof body === "string" ? [latin1(body)] : body),
      latin1("\nendobj\n"),
    ];
    for (const piece of pieces) {
      chunks.push(piece);
      offset += piece.byteLength;
    }
  });
  const xref =
    `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n` +
    offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(offset)}\n%%EOF\n`;
  chunks.push(latin1(xref));
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const para = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

/** [VI] Nội dung Word mẫu. / [EN] Sample Word content. */
export interface DocxOptions {
  body?: string[];
  header?: string;
  /** [VI] Bảng một hàng (mỗi phần tử một ô). / [EN] A one-row table (one cell per item). */
  tableRow?: string[];
  link?: string;
  image?: Uint8Array;
}

/**
 * [VI] Dựng file .docx tối giản. / [EN] Builds a minimal .docx.
 * @req 6.3.6
 */
export function buildDocx(options: DocxOptions): Uint8Array {
  const table = options.tableRow
    ? `<w:tbl><w:tr>${options.tableRow.map((cell) => `<w:tc>${para(cell)}</w:tc>`).join("")}</w:tr></w:tbl>`
    : "";
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types/>'),
    "word/document.xml": strToU8(
      `<?xml version="1.0"?><w:document ${W}><w:body>${(options.body ?? []).map(para).join("")}${table}</w:body></w:document>`,
    ),
  };
  if (options.header) {
    files["word/header1.xml"] = strToU8(
      `<?xml version="1.0"?><w:hdr ${W}>${para(options.header)}</w:hdr>`,
    );
  }
  if (options.link) {
    files["word/_rels/document.xml.rels"] = strToU8(
      `<?xml version="1.0"?><Relationships><Relationship Id="rId9" Type="hyperlink" Target="${options.link}" TargetMode="External"/></Relationships>`,
    );
  }
  if (options.image) files["word/media/image1.png"] = options.image;
  return zipSync(files);
}

/** [VI] Nội dung PowerPoint mẫu. / [EN] Sample PowerPoint content. */
export interface PptxOptions {
  slides?: string[];
  notes?: string;
  image?: Uint8Array;
}

/**
 * [VI] Dựng file .pptx tối giản. / [EN] Builds a minimal .pptx.
 * @req 6.3.6
 */
export function buildPptx(options: PptxOptions): Uint8Array {
  const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  const shape = (text: string) =>
    `<p:sp><p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types/>'),
  };
  (options.slides ?? []).forEach((text, index) => {
    files[`ppt/slides/slide${String(index + 1)}.xml`] = strToU8(
      `<?xml version="1.0"?><p:sld ${A}><p:cSld><p:spTree>${shape(text)}</p:spTree></p:cSld></p:sld>`,
    );
  });
  if (options.notes) {
    files["ppt/notesSlides/notesSlide1.xml"] = strToU8(
      `<?xml version="1.0"?><p:notes ${A}>${shape(options.notes)}</p:notes>`,
    );
  }
  if (options.image) files["ppt/media/image1.png"] = options.image;
  return zipSync(files);
}

/** [VI] Nội dung Excel mẫu. / [EN] Sample Excel content. */
export interface XlsxOptions {
  /** [VI] Chuỗi dùng chung. / [EN] Shared strings. */
  shared?: string[];
  /** [VI] Hàng: mỗi ô là số, chỉ số chuỗi dùng chung `{ s }`, hoặc chuỗi trong dòng `{ inline }`. */
  rows?: (number | { s: number } | { inline: string })[][];
  sheetName?: string;
  comment?: string;
}

/**
 * [VI] Dựng file .xlsx tối giản. / [EN] Builds a minimal .xlsx.
 * @req 6.3.6
 */
export function buildXlsx(options: XlsxOptions): Uint8Array {
  const rows = (options.rows ?? [])
    .map((cells, r) => {
      const xml = cells
        .map((cell, c) => {
          const ref = `${String.fromCharCode(65 + c)}${String(r + 1)}`;
          if (typeof cell === "number") return `<c r="${ref}"><v>${String(cell)}</v></c>`;
          if ("s" in cell) return `<c r="${ref}" t="s"><v>${String(cell.s)}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t>${cell.inline}</t></is></c>`;
        })
        .join("");
      return `<row r="${String(r + 1)}">${xml}</row>`;
    })
    .join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types/>'),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0"?><workbook><sheets><sheet name="${options.sheetName ?? "Sheet1"}" sheetId="1"/></sheets></workbook>`,
    ),
    "xl/sharedStrings.xml": strToU8(
      `<?xml version="1.0"?><sst>${(options.shared ?? []).map((text) => `<si><t>${text}</t></si>`).join("")}</sst>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0"?><worksheet><sheetData>${rows}</sheetData></worksheet>`,
    ),
  };
  if (options.comment) {
    files["xl/comments1.xml"] = strToU8(
      `<?xml version="1.0"?><comments><commentList><comment ref="A1"><text><r><t>${options.comment}</t></r></text></comment></commentList></comments>`,
    );
  }
  return zipSync(files);
}
