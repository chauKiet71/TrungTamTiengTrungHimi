/**
 * [VI] Test chữ và hàm thuần của trang "Nhập dữ liệu từ Excel" (G2-22). / [EN] Tests for the import page copy and helpers.
 * @req I.2, 10
 */
import { IMPORT_KINDS } from "@ttt/domain/imports/client";
import { describe, expect, it } from "vitest";
import {
  importHref,
  importWhen,
  kindOfSlug,
  noticeForBatchFailure,
  noticeForUploadFailure,
  tallyText,
  templateHref,
} from "./import-messages";

describe("import messages", () => {
  it("builds links and maps slugs both ways", () => {
    expect(templateHref("STUDENTS")).toBe("/quan-tri/nhap-du-lieu/mau/hoc-vien");
    expect(importHref("abc")).toBe("/quan-tri/nhap-du-lieu/abc");
    expect(importHref("abc", "da-nhap")).toBe("/quan-tri/nhap-du-lieu/abc?xong=da-nhap");
    for (const kind of IMPORT_KINDS) {
      expect(kindOfSlug(templateHref(kind).split("/").pop() ?? "")).toBe(kind);
    }
    expect(kindOfSlug("la")).toBeNull();
  });

  it("formats Vietnam time and tallies", () => {
    expect(importWhen("2026-12-19T07:05:00Z")).toBe("19/12/2026 14:05");
    expect(tallyText({ create: 3, update: 0, skip: 2, error: 1 })).toBe(
      "3 tạo mới · 2 bỏ qua · 1 lỗi",
    );
    expect(tallyText({ create: 0, update: 0, skip: 0, error: 0 })).toBe("Không có dòng nào");
  });

  it("explains failures in Vietnamese", () => {
    expect(noticeForUploadFailure("wrong_template", ["Họ và tên", "Ngày sinh"]).body).toContain(
      "Thiếu cột: Họ và tên, Ngày sinh",
    );
    expect(noticeForUploadFailure("too_large").title).toBe("File lớn hơn 5 MB.");
    expect(noticeForBatchFailure("in_use", 7).body).toContain("Dòng 7");
    expect(noticeForBatchFailure("has_errors").tone).toBe("warning");
  });
});
