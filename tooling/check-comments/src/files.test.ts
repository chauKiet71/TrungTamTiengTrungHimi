import { describe, expect, it } from "vitest";
import { isCheckedFile } from "./files.ts";

describe("isCheckedFile / chọn file cần kiểm", () => {
  it("checks TypeScript sources", () => {
    expect(isCheckedFile("packages/policy/src/can.ts")).toBe(true);
    expect(isCheckedFile("apps/web/src/app/page.tsx")).toBe(true);
  });

  it("skips tests, declarations, generated code and non-TS files", () => {
    expect(isCheckedFile("packages/policy/src/can.test.ts")).toBe(false);
    expect(isCheckedFile("apps/web/src/x.spec.tsx")).toBe(false);
    expect(isCheckedFile("packages/db/src/env.d.ts")).toBe(false);
    expect(isCheckedFile("packages/db/src/generated/client.ts")).toBe(false);
    expect(isCheckedFile("apps/web/src/app/globals.css")).toBe(false);
  });
});
