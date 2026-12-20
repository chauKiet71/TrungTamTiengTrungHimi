/**
 * [VI] Test chữ hiển thị hóa đơn điện tử (G2B-07): đuôi URL bộ lọc, đường dẫn danh sách, lời lỗi ô, lời báo phát hành.
 * [EN] E-invoice display text tests (G2B-07): filter slugs, list paths, field errors, issue notices.
 * @req U
 */
import { describe, expect, it } from "vitest";
import {
  BUYER_FIELD_ERROR,
  fieldError,
  invoiceListHref,
  invoiceXmlHref,
  noticeForIssueFailure,
  SETTINGS_FIELD_ERROR,
  statusOfSlug,
} from "./invoice-messages";

describe("invoice messages", () => {
  it("maps filter slugs and builds list paths", () => {
    expect(statusOfSlug("loi")).toBe("FAILED");
    expect(statusOfSlug("nhap")).toBe("DRAFT");
    expect(statusOfSlug("xyz")).toBeUndefined();
    expect(invoiceListHref(null)).toBe("/quan-tri/hoa-don");
    expect(invoiceListHref("loi", 2)).toBe("/quan-tri/hoa-don?trang-thai=loi&trang=2");
    expect(invoiceXmlHref("abc")).toBe("/hoa-don/abc/xml");
  });

  it("explains field issues, falling back to a generic line", () => {
    expect(fieldError(SETTINGS_FIELD_ERROR, "series", "invalid")).toContain("C26TAA");
    expect(fieldError(SETTINGS_FIELD_ERROR, "series", undefined)).toBeUndefined();
    expect(fieldError(BUYER_FIELD_ERROR, "kind", "required")).toBe("Ô này chưa đúng.");
  });

  it("explains issue failures with the provider error", () => {
    expect(noticeForIssueFailure({ reason: "failed", error: "NETWORK" }).body).toContain(
      "Thử phát hành lại",
    );
    expect(noticeForIssueFailure({ reason: "forbidden" }).tone).toBe("danger");
  });
});
