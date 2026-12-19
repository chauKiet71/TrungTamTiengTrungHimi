/**
 * [VI] Test UUIDv7: đúng định dạng, version 7, sắp theo thời gian. / [EN] UUIDv7 tests: format, version 7, time order.
 * @req 11
 */
import { describe, expect, it } from "vitest";
import { uuidv7 } from "./events";

describe("uuidv7", () => {
  it("đúng định dạng và version 7 / has the v7 format", () => {
    expect(uuidv7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("id sau lớn hơn id trước khi khác mili-giây / later ids sort after earlier ones", () => {
    const first = uuidv7(new Date("2026-12-19T01:00:00.000Z"));
    const second = uuidv7(new Date("2026-12-19T01:00:00.001Z"));
    expect(first < second).toBe(true);
    expect(first.slice(0, 13)).toBe("01a28bd0-1680");
  });
});
