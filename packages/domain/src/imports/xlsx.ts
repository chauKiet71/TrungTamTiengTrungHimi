/**
 * [VI] Đọc và tạo file Excel cho module imports bằng ExcelJS (MIT). Chỉ chạy trên máy chủ. Đọc trang tính đầu tiên,
 *      dòng 1 là tiêu đề (so khớp không dấu với file mẫu), bỏ dòng trống, tối đa 1000 dòng. File mẫu có trang "Dữ liệu"
 *      chỉ có tiêu đề (cột SĐT, ngày để kiểu chữ) và trang "Hướng dẫn" ghi cách điền và ví dụ.
 * [EN] Reads and writes Excel files for the imports module with ExcelJS (MIT). Server only. Reads the first sheet; row 1
 *      holds headers (matched without diacritics against the template); blank rows are skipped; at most 1000 rows. The
 *      template has a "Dữ liệu" sheet with headers only (phone/date columns as text) and a "Hướng dẫn" guide sheet.
 * @req I.2
 */
import ExcelJS from "exceljs";
import {
  IMPORT_LIMITS,
  IMPORT_SPECS,
  cellText,
  matchHeaders,
  restorePhone,
  type ImportKindId,
} from "./rules";

/** [VI] Một dòng dữ liệu đã đọc: số dòng trong Excel và chữ theo khóa cột. / [EN] One read row: Excel row number and text per column key. */
export interface SheetRow {
  rowNo: number;
  cells: Record<string, string>;
}

/** [VI] Kết quả đọc file. / [EN] The result of reading a file. */
export type ReadSheetResult =
  | { ok: true; rows: SheetRow[] }
  | { ok: false; reason: "unreadable" | "empty" | "too_many_rows" }
  | { ok: false; reason: "wrong_template"; missing: string[] };

const PHONE_KEYS = new Set(["phone", "guardianPhone", "teacher", "student"]);

/**
 * [VI] Đọc file xlsx theo mẫu của một loại. File hỏng hay không phải xlsx thì "unreadable".
 * [EN] Reads an xlsx file for one kind. Broken or non-xlsx files are "unreadable".
 * @req I.2
 */
export async function readImportSheet(
  kind: ImportKindId,
  bytes: Uint8Array,
): Promise<ReadSheetResult> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(
      Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as never,
    );
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 1) return { ok: false, reason: "empty" };
  const headerValues = sheet.getRow(1).values;
  const headers = Array.isArray(headerValues) ? headerValues.map((v) => cellText(v)) : [];
  const matched = matchHeaders(kind, headers);
  if (!matched.ok) return { ok: false, reason: "wrong_template", missing: matched.missing };

  const rows: SheetRow[] = [];
  for (let rowNo = 2; rowNo <= sheet.rowCount; rowNo += 1) {
    const values = sheet.getRow(rowNo).values;
    if (!Array.isArray(values)) continue;
    const cells: Record<string, string> = {};
    let filled = false;
    for (const [index, key] of matched.columns) {
      const raw = cellText(values[index]);
      const text = PHONE_KEYS.has(key) && !raw.includes("@") ? restorePhone(raw) : raw;
      cells[key] = text;
      if (text !== "") filled = true;
    }
    if (!filled) continue;
    rows.push({ rowNo, cells });
    if (rows.length > IMPORT_LIMITS.maxRows) return { ok: false, reason: "too_many_rows" };
  }
  if (rows.length === 0) return { ok: false, reason: "empty" };
  return { ok: true, rows };
}

/**
 * [VI] Tạo file mẫu .xlsx cho một loại: trang "Dữ liệu" (tiêu đề in đậm, cột bắt buộc có dấu *, cột chữ giữ số 0 đầu)
 *      và trang "Hướng dẫn" (cột, bắt buộc, cách điền, ví dụ).
 * [EN] Builds the .xlsx template for a kind: a "Dữ liệu" sheet (bold headers, "*" on required columns, text columns
 *      keep leading zeros) and a "Hướng dẫn" sheet (column, required, how to fill, example).
 * @req I.2
 */
export async function importTemplate(
  kind: ImportKindId,
): Promise<{ fileName: string; bytes: Uint8Array }> {
  const spec = IMPORT_SPECS[kind];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Trung tâm tiếng Trung";
  const data = workbook.addWorksheet("Dữ liệu", { views: [{ state: "frozen", ySplit: 1 }] });
  data.columns = spec.columns.map((column) => ({
    header: column.required ? `${column.header} *` : column.header,
    key: column.key,
    width: Math.max(14, column.header.length + 6),
    style: column.text ? { numFmt: "@" } : {},
  }));
  const header = data.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB91C1C" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.height = 30;

  const guide = workbook.addWorksheet("Hướng dẫn");
  guide.columns = [
    { header: "Cột", key: "header", width: 26 },
    { header: "Bắt buộc", key: "required", width: 10 },
    { header: "Cách điền", key: "hint", width: 70 },
    { header: "Ví dụ", key: "example", width: 32 },
  ];
  guide.getRow(1).font = { bold: true };
  for (const column of spec.columns) {
    guide.addRow({
      header: column.header,
      required: column.required ? "Có" : "",
      hint: column.hint,
      example: column.example,
    });
  }
  guide.addRow({});
  guide.addRow({ header: "Lưu ý", hint: spec.description });
  guide.addRow({
    header: "",
    hint: `Điền dữ liệu ở trang "Dữ liệu" từ dòng 2, tối đa ${String(IMPORT_LIMITS.maxRows)} dòng, file dưới 5 MB.`,
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return { fileName: spec.fileName, bytes: new Uint8Array(buffer) };
}
