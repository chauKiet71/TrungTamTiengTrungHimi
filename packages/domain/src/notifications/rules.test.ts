/**
 * [VI] Test luật thông báo (G2-13): đường dẫn chỉ trong app, cắt chữ, gom người nhận, con trỏ trang.
 * [EN] Notification rule tests (G2-13): in-app links only, clipping, recipient de-duplication, page cursor.
 * @req I.4, 3K, 9
 */
import { describe, expect, it } from "vitest";
import { clipText, cursorOf, isInAppHref, parseCursor, prepareNotifications } from "./rules";

const A = "0190f5a4-1111-7000-8000-000000000001";
const B = "0190f5a4-1111-7000-8000-000000000002";

describe("isInAppHref", () => {
  it("chỉ nhận đường dẫn trong app / accepts in-app paths only", () => {
    expect(isInAppHref("/hoc-phi")).toBe(true);
    expect(isInAppHref("/quan-tri/hoc-phi/cai-dat?tab=1#bang-gia")).toBe(true);
    expect(isInAppHref("/")).toBe(true);
    expect(isInAppHref("//evil.example")).toBe(false);
    expect(isInAppHref("/\\evil.example")).toBe(false);
    expect(isInAppHref("https://evil.example")).toBe(false);
    expect(isInAppHref("hoc-phi")).toBe(false);
    expect(isInAppHref("/có khoảng trắng")).toBe(false);
    expect(isInAppHref(`/${"a".repeat(200)}`)).toBe(false);
  });
});

describe("clipText", () => {
  it("gọn khoảng trắng và cắt kèm dấu … / collapses spaces and clips with an ellipsis", () => {
    expect(clipText("  Nhắc   học\nphí  ", 50)).toBe("Nhắc học phí");
    expect(clipText("abcdefghij", 5)).toBe("abcd…");
    expect(clipText("abcde", 5)).toBe("abcde");
  });
});

describe("prepareNotifications", () => {
  it("bỏ người nhận trùng và mã sai / drops duplicate and malformed recipients", () => {
    const rows = prepareNotifications({
      userIds: [A, B, A, "không-phải-mã"],
      kind: "GENERAL",
      title: " Chào ",
      body: "Nội dung",
      href: "/",
      dedupeKey: "k1",
    });
    expect(rows).toEqual([
      { userId: A, kind: "GENERAL", title: "Chào", body: "Nội dung", href: "/", dedupeKey: "k1" },
      { userId: B, kind: "GENERAL", title: "Chào", body: "Nội dung", href: "/", dedupeKey: "k1" },
    ]);
  });

  it("từ chối thông báo hỏng / refuses broken notifications", () => {
    const base = { userIds: [A], kind: "GENERAL" as const, title: "T", body: "B" };
    expect(() => prepareNotifications({ ...base, title: "   " })).toThrow();
    expect(() => prepareNotifications({ ...base, href: "https://x.vn" })).toThrow();
    expect(() => prepareNotifications({ ...base, dedupeKey: "" })).toThrow();
    expect(() => prepareNotifications({ ...base, dedupeKey: "x".repeat(121) })).toThrow();
    expect(prepareNotifications({ ...base, href: null, dedupeKey: null })).toHaveLength(1);
  });
});

describe("cursor", () => {
  it("đọc lại con trỏ đã tạo, bỏ qua con trỏ sai / round-trips and ignores junk", () => {
    const row = { createdAt: new Date("2026-12-19T01:02:03.456Z"), id: A };
    expect(parseCursor(cursorOf(row))).toEqual(row);
    expect(parseCursor("rác")).toBeNull();
    expect(parseCursor("2026-13-40_x")).toBeNull();
    expect(parseCursor(undefined)).toBeNull();
  });
});
