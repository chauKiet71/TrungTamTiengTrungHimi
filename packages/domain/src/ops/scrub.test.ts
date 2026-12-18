/**
 * [VI] Test bộ lọc dữ liệu cá nhân của sổ lỗi: email, SĐT, OTP, CCCD, chuỗi trong ngoặc, tên có dấu, mã định danh,
 *      chuỗi truy vấn đều bị thay; thông điệp kỹ thuật thường vẫn đọc được; stack chỉ giữ dòng "at"; dấu vân tay gom
 *      các lỗi cùng loại khác giá trị.
 * [EN] Error log scrubber tests: emails, phones, OTPs, ID numbers, quoted strings, accented names, ids and query
 *      strings are replaced; ordinary technical messages stay readable; stacks keep only "at" frames; fingerprints group
 *      same-kind errors that differ only in values.
 * @req 9.1
 */
import { describe, expect, it } from "vitest";
import { MAX_ERROR_MESSAGE, scrubError, scrubStack, scrubText } from "./scrub";

describe("scrubText", () => {
  it("removes emails, phones, OTP codes and ID card numbers", () => {
    expect(scrubText("send to me.an@example.com failed")).toBe("send to [email] failed");
    expect(scrubText("SMS to 0912 345 678 rejected")).toBe("SMS to [số] rejected");
    expect(scrubText("SMS to +84912345678 rejected")).toBe("SMS to [số] rejected");
    expect(scrubText("code 482913 expired")).toBe("code [số] expired");
    expect(scrubText("CCCD 001203004567 invalid")).toBe("CCCD [số] invalid");
  });

  it("keeps short numbers such as HTTP codes, ports and counts", () => {
    expect(scrubText("HTTP 503 after 3 tries on port 5432")).toBe(
      "HTTP 503 after 3 tries on port 5432",
    );
  });

  it("removes quoted values, which usually hold user input", () => {
    expect(scrubText('Unique constraint failed for "lan.nguyen"')).toBe(
      "Unique constraint failed for [chuỗi]",
    );
    expect(scrubText("cannot parse 'Bảo An'")).toBe("cannot parse [chuỗi]");
    expect(scrubText("value `secret stuff` rejected")).toBe("value [chuỗi] rejected");
  });

  it("removes accented Vietnamese names but keeps capitalised ASCII words", () => {
    expect(scrubText("Không tìm thấy HV Nguyễn Văn An trong lớp")).toBe(
      "Không tìm thấy HV [tên] trong lớp",
    );
    expect(scrubText("Invalid Input for Prisma Client")).toBe("Invalid Input for Prisma Client");
  });

  it("removes ids and URL query strings", () => {
    expect(scrubText("user 0197a3b2-1c2d-7e8f-9a0b-1c2d3e4f5a6b not found")).toBe(
      "user [id] not found",
    );
    expect(scrubText("GET /tai-khoan?q=0912345678&name=An failed")).toBe(
      "GET /tai-khoan?[…] failed",
    );
  });

  it("collapses whitespace and caps the length", () => {
    expect(scrubText("a \n\t b")).toBe("a b");
    const long = scrubText("x".repeat(2000));
    expect(long).toHaveLength(MAX_ERROR_MESSAGE);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("scrubStack", () => {
  it("keeps only frames, shortens absolute paths, drops the message line", () => {
    const stack = [
      "Error: lookup failed for 0912345678",
      "    at findUser (D:\\Code\\repo\\packages\\domain\\src\\accounts\\repo.ts:10:5)",
      "    at async /srv/app/node_modules/next/dist/server.js:3:1",
      "not a frame",
    ].join("\n");
    expect(scrubStack(stack)).toBe(
      [
        "at findUser (packages/domain/src/accounts/repo.ts:10:5)",
        "at async node_modules/next/dist/server.js:3:1",
      ].join("\n"),
    );
  });

  it("returns null without frames", () => {
    expect(scrubStack(undefined)).toBeNull();
    expect(scrubStack("Error: only a message")).toBeNull();
  });
});

describe("scrubError", () => {
  it("groups errors that differ only in personal values", () => {
    // [VI] Cùng một chỗ ném lỗi, như trong code thật. / [EN] Same throw site, as in real code.
    const fail = (phone: string) => new Error(`SMS to ${phone} failed`);
    const a = scrubError(fail("0912345678"), { service: "worker" });
    const b = scrubError(fail("0987654321"), { service: "worker" });
    expect(a.message).toBe("SMS to [số] failed");
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it("separates the same message from different services or places", () => {
    const base = scrubError(new Error("boom"), { service: "web", location: "/a" });
    expect(
      scrubError(new Error("boom"), { service: "worker", location: "/a" }).fingerprint,
    ).not.toBe(base.fingerprint);
    expect(scrubError(new Error("boom"), { service: "web", location: "/b" }).fingerprint).not.toBe(
      base.fingerprint,
    );
  });

  it("never keeps the content of non-Error values", () => {
    const scrubbed = scrubError({ phone: "0912345678" }, { service: "web" });
    expect(scrubbed.name).toBe("Thrown object");
    expect(scrubbed.message).toBe("");
    expect(JSON.stringify(scrubbed)).not.toContain("0912345678");
  });
});
