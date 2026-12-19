/**
 * [VI] Test bộ giới hạn request theo cửa sổ cố định: đủ số lần thì chặn, sang cửa sổ mới thì cho lại, mỗi khóa đếm riêng.
 * [EN] Fixed-window limiter tests: blocks past the limit, resets in the next window, counts each key separately.
 * @req I.5, 9
 */
import { describe, expect, it } from "vitest";
import { createMemoryRateLimiter } from "./rate-limit";

describe("rate limiter", () => {
  it("blocks past the limit and resets per window", async () => {
    let now = 0;
    const limiter = createMemoryRateLimiter({ limit: 2, windowSeconds: 60 }, () => now);
    expect(await limiter.hit("a")).toBe(true);
    expect(await limiter.hit("a")).toBe(true);
    expect(await limiter.hit("a")).toBe(false);
    expect(await limiter.hit("b")).toBe(true);
    now = 60_000;
    expect(await limiter.hit("a")).toBe(true);
  });
});
