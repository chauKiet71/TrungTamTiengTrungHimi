/**
 * [VI] Test đọc/ghi file Excel thật (G2-22): file mẫu có trang "Dữ liệu" đúng tiêu đề và trang "Hướng dẫn"; điền dòng vào
 *      file mẫu rồi đọc lại ra đúng chữ (SĐT mất số 0 được thêm lại, ô ngày đọc được, dòng trống bị bỏ); file
 *      hỏng, file thiếu cột, file trống bị từ chối.
 * [EN] Real Excel round-trip tests (G2-22): the template has a "Dữ liệu" sheet with the right headers and a guide sheet;
 *      rows written into the template read back as text (phone zeros restored, date cells parse, blank rows
 *      skipped); broken files, missing columns and empty files are rejected.
 * @req I.2
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { IMPORT_KINDS, IMPORT_SPECS, parseCellDate } from "./rules";
import { importTemplate, readImportSheet } from "./xlsx";

async function workbookOf(bytes: Uint8Array) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as never);
  return workbook;
}

async function bytesOf(workbook: ExcelJS.Workbook) {
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

describe("importTemplate", () => {
  it("builds a template with headers and a guide for every kind", async () => {
    for (const kind of IMPORT_KINDS) {
      const { fileName, bytes } = await importTemplate(kind);
      expect(fileName).toBe(IMPORT_SPECS[kind].fileName);
      const workbook = await workbookOf(bytes);
      expect(workbook.worksheets.map((s) => s.name)).toEqual(["Dữ liệu", "Hướng dẫn"]);
      const headers = (workbook.worksheets[0]?.getRow(1).values as unknown[]).slice(1);
      expect(headers).toHaveLength(IMPORT_SPECS[kind].columns.length);
      expect(String(headers[0])).toContain(IMPORT_SPECS[kind].columns[0]?.header ?? "?");
      // [VI] Mẫu trống thì đọc ra "trống". / [EN] An untouched template reads as empty.
      expect(await readImportSheet(kind, bytes)).toEqual({ ok: false, reason: "empty" });
    }
  });
});

describe("readImportSheet", () => {
  it("reads filled rows back as text", async () => {
    const workbook = await workbookOf((await importTemplate("STUDENTS")).bytes);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("no sheet");
    sheet.addRow(["Nguyễn Văn An", "15/08/2008", 912345678, "an@example.com"]);
    sheet.addRow([]);
    sheet.addRow(["Trần Thị Bình", new Date(Date.UTC(1999, 0, 2)), "0987654321"]);
    const read = await readImportSheet("STUDENTS", await bytesOf(workbook));
    if (!read.ok) throw new Error(read.reason);
    expect(read.rows).toHaveLength(2);
    expect(read.rows[0]).toMatchObject({
      rowNo: 2,
      cells: {
        fullName: "Nguyễn Văn An",
        dateOfBirth: "15/08/2008",
        phone: "0912345678",
        email: "an@example.com",
      },
    });
    expect(read.rows[1]).toMatchObject({
      rowNo: 4,
      cells: { fullName: "Trần Thị Bình", phone: "0987654321", email: "" },
    });
    // [VI] Ô ngày trong cột kiểu chữ ra số ngày Excel hoặc dd/mm/yyyy; cả hai đều đọc được.
    // [EN] A date in a text column comes back as an Excel serial or dd/mm/yyyy; both parse.
    expect(parseCellDate(read.rows[1]?.cells.dateOfBirth ?? "")).toBe("1999-01-02");
  });

  it("rejects broken files, missing columns and oversize sheets", async () => {
    expect(await readImportSheet("STUDENTS", new TextEncoder().encode("không phải excel"))).toEqual(
      {
        ok: false,
        reason: "unreadable",
      },
    );
    const wrong = new ExcelJS.Workbook();
    wrong.addWorksheet("Sheet1").addRow(["Tên", "Tuổi"]);
    expect(await readImportSheet("STUDENTS", await bytesOf(wrong))).toEqual({
      ok: false,
      reason: "wrong_template",
      missing: ["Họ và tên", "Ngày sinh"],
    });
    const big = new ExcelJS.Workbook();
    const sheet = big.addWorksheet("Sheet1");
    sheet.addRow(["Mã khóa", "Tên khóa", "Số buổi", "Phút mỗi buổi"]);
    for (let i = 0; i < 1001; i += 1) sheet.addRow([`K${String(i)}`, "Khóa", 10, 90]);
    expect(await readImportSheet("COURSES", await bytesOf(big))).toEqual({
      ok: false,
      reason: "too_many_rows",
    });
  });
});
