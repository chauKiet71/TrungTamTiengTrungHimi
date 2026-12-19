/**
 * [VI] Test luật tài liệu (G2-08): nhận loại file theo nội dung, tên file gọn, tên/mô tả, hạn xem 90 ngày.
 * [EN] Material rule tests (G2-08): content-based type detection, tidy file names, title/description, 90-day window.
 * @req 3H, 5, 9
 */
import { describe, expect, it } from "vitest";
import {
  checkMaterialFile,
  materialAccess,
  parseMaterialText,
  readableUntil,
  sniffMaterial,
  tidyFileName,
} from "./rules";

const bytes = (...values: number[]) => new Uint8Array([...values, 0, 0, 0, 0, 0, 0, 0, 0]);
const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31);
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04);
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("sniffMaterial", () => {
  it("nhận theo nội dung, không theo đuôi / judges by content, not extension", () => {
    expect(sniffMaterial(PDF, "bai-1.docx")).toBe("application/pdf");
    expect(sniffMaterial(ZIP, "tu-vung.docx")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(sniffMaterial(ZIP, "de.pptx")).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
    expect(sniffMaterial(bytes(0x49, 0x44, 0x33), "nghe.mp3")).toBe("audio/mpeg");
    expect(sniffMaterial(bytes(0xff, 0xfb), "nghe.mp3")).toBe("audio/mpeg");
    expect(sniffMaterial(bytes(0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70), "bai-nghe.m4a")).toBe(
      "audio/mp4",
    );
  });

  it("từ chối ZIP không phải Office, file chạy, văn bản / rejects other ZIPs, executables, text", () => {
    expect(sniffMaterial(ZIP, "virus.zip")).toBeNull();
    expect(sniffMaterial(bytes(0x4d, 0x5a), "setup.exe")).toBeNull();
    expect(sniffMaterial(new TextEncoder().encode("<html>"), "a.pdf")).toBeNull();
  });
});

describe("checkMaterialFile", () => {
  it("báo thiếu file, quá cỡ, sai loại / reports missing, oversize, wrong type", () => {
    expect(checkMaterialFile(null, "a.pdf")).toEqual({ ok: false, reason: "file_missing" });
    const big = new Uint8Array(20 * 1024 * 1024 + 1);
    big.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(checkMaterialFile(big, "a.pdf")).toEqual({ ok: false, reason: "file_too_large" });
    expect(checkMaterialFile(bytes(1, 2, 3), "a.pdf")).toEqual({ ok: false, reason: "file_type" });
    expect(checkMaterialFile(PDF, "a.pdf")).toEqual({
      ok: true,
      type: "application/pdf",
      extension: "pdf",
      kind: "pdf",
    });
  });
});

describe("tidyFileName", () => {
  it("bỏ đường dẫn, giữ đuôi đúng loại thật / drops paths, keeps the real extension", () => {
    expect(tidyFileName("C:\\Users\\GV\\Bài 1  từ vựng.pdf", "pdf")).toBe("Bài 1 từ vựng.pdf");
    expect(tidyFileName("anh.png.exe", "png")).toBe("anh.png.png");
    expect(tidyFileName("", "pdf")).toBe("tai-lieu.pdf");
    expect(tidyFileName(`${"a".repeat(300)}.pdf`, "pdf")).toHaveLength(120);
  });
});

describe("parseMaterialText", () => {
  it("tên bắt buộc, gộp khoảng trắng / title required, spaces collapsed", () => {
    expect(parseMaterialText({ title: "  Bài  1 ", description: "" })).toEqual({
      ok: true,
      value: { title: "Bài 1", description: null },
    });
    expect(parseMaterialText({ title: " ", description: "x".repeat(501) })).toEqual({
      ok: false,
      errors: { title: "required", description: "too_long" },
    });
  });
});

describe("materialAccess", () => {
  it("mở khi đang tuyển/đang học / open while recruiting or active", () => {
    expect(materialAccess({ status: "ACTIVE", endedOn: null }, day("2026-12-19"))).toBe("open");
    expect(materialAccess({ status: "RECRUITING", endedOn: null }, day("2026-12-19"))).toBe("open");
  });

  it("chỉ xem 90 ngày sau khi kết thúc, hủy thì đóng / read-only 90 days after the end, cancelled closed", () => {
    const ended = { status: "ENDED", endedOn: day("2026-09-01") };
    expect(readableUntil(ended)).toEqual(day("2026-11-30"));
    expect(materialAccess(ended, day("2026-11-30"))).toBe("readonly");
    expect(materialAccess(ended, day("2026-12-01"))).toBe("closed");
    expect(materialAccess({ status: "CANCELLED", endedOn: null }, day("2026-12-01"))).toBe(
      "closed",
    );
  });
});
