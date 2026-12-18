/**
 * [VI] Test luật phiên và bộ đếm sai mật khẩu bản bộ nhớ: mốc 15/30 phút, 12 giờ, ngưỡng 5 lần,
 *      cửa sổ 15 phút, nhiều lần thử cùng lúc và giới hạn theo mạng. G1-11: tên đăng nhập hợp lệ, gợi ý tên từ
 *      họ tên, mở khóa sớm.
 * [EN] Tests for the session rules and the in-memory failure counter: 15/30-minute and 12-hour limits,
 *      the 5-failure threshold, the 15-minute window, parallel attempts and the per-network limit. G1-11: valid
 *      usernames, name-based suggestions, early unlock.
 * @req 3A
 */
import { describe, expect, it } from "vitest";
import {
  ABSOLUTE_SESSION_SECONDS,
  firstFreeUsername,
  hasAdminRole,
  idleTimeoutSecondsFor,
  isValidUsername,
  normalizeUsername,
  sessionClockState,
  shouldTouch,
  suggestUsernameBase,
} from "./rules";
import { createMemoryLoginThrottle, type LoginThrottle } from "./throttle";

const MIN = 60_000;

describe("idle timeout by role", () => {
  it("is 15 minutes for owner and staff, 30 for teachers and students", () => {
    expect(idleTimeoutSecondsFor(["OWNER"])).toBe(15 * 60);
    expect(idleTimeoutSecondsFor(["STAFF"])).toBe(15 * 60);
    expect(idleTimeoutSecondsFor(["TEACHER"])).toBe(30 * 60);
    expect(idleTimeoutSecondsFor(["STUDENT"])).toBe(30 * 60);
  });

  it("uses the stricter limit when an account mixes admin and non-admin roles", () => {
    expect(idleTimeoutSecondsFor(["TEACHER", "STAFF"])).toBe(15 * 60);
  });
});

describe("normalizeUsername", () => {
  it("trims, lower-cases and NFC-normalises", () => {
    expect(normalizeUsername("  GV.Lan ")).toBe("gv.lan");
    expect(normalizeUsername("Hoà")).toBe("hoà");
  });
});

describe("sessionClockState", () => {
  const start = new Date("2026-12-17T08:00:00Z");
  const session = {
    lastSeenAt: start,
    expiresAt: new Date(start.getTime() + ABSOLUTE_SESSION_SECONDS * 1000),
    idleTimeoutSeconds: 30 * 60,
  };

  it("stays active just under the idle limit and goes idle at it", () => {
    expect(sessionClockState(session, new Date(start.getTime() + 30 * MIN - 1))).toBe("active");
    expect(sessionClockState(session, new Date(start.getTime() + 30 * MIN))).toBe("idle");
  });

  it("expires at the absolute limit even if recently seen", () => {
    const recent = { ...session, lastSeenAt: new Date(session.expiresAt.getTime() - MIN) };
    expect(sessionClockState(recent, session.expiresAt)).toBe("expired");
  });
});

describe("shouldTouch", () => {
  it("waits 60 seconds between writes", () => {
    const seen = new Date("2026-12-17T08:00:00Z");
    expect(shouldTouch(seen, new Date(seen.getTime() + 59_999))).toBe(false);
    expect(shouldTouch(seen, new Date(seen.getTime() + 60_000))).toBe(true);
  });
});

describe("memory login throttle", () => {
  const setup = () => {
    let now = new Date("2026-12-17T08:00:00Z");
    const throttle = createMemoryLoginThrottle(() => now);
    return { throttle, advance: (ms: number) => (now = new Date(now.getTime() + ms)) };
  };

  /** [VI] Một lần thử sai trọn vẹn: giữ chỗ rồi báo sai. / [EN] One full failed attempt: reserve, then report. */
  const fail = async (throttle: LoginThrottle, name: string, ip?: string) => {
    const gate = await throttle.reserve(name, ip);
    return gate.allowed ? throttle.recordFailure(name, gate.attempt) : gate;
  };

  it("locks for 15 minutes on the fifth consecutive failure", async () => {
    const { throttle, advance } = setup();
    for (const left of [4, 3, 2, 1]) {
      expect(await fail(throttle, "a")).toEqual({ locked: false, failuresLeft: left });
    }
    expect(await fail(throttle, "a")).toEqual({ locked: true, retryAfterSeconds: 900 });
    advance(14 * MIN);
    expect(await throttle.reserve("a")).toEqual({
      allowed: false,
      scope: "username",
      retryAfterSeconds: 60,
    });
    advance(MIN);
    expect(await throttle.reserve("a")).toEqual({ allowed: true, attempt: 1 });
  });

  it("lets only five attempts through when they arrive together", async () => {
    const { throttle } = setup();
    const gates = await Promise.all(Array.from({ length: 20 }, () => throttle.reserve("a")));
    expect(gates.filter((gate) => gate.allowed)).toHaveLength(5);
  });

  it("does not extend the lock while locked", async () => {
    const { throttle, advance } = setup();
    for (let i = 0; i < 5; i++) await fail(throttle, "a");
    advance(10 * MIN);
    expect(await throttle.reserve("a")).toMatchObject({ allowed: false, retryAfterSeconds: 300 });
  });

  it("forgets failures after a quiet 15-minute window and on success", async () => {
    const { throttle, advance } = setup();
    await fail(throttle, "a");
    await fail(throttle, "a");
    advance(15 * MIN);
    expect(await throttle.reserve("a")).toEqual({ allowed: true, attempt: 1 });
    await throttle.succeeded("a");
    expect(await throttle.reserve("a")).toEqual({ allowed: true, attempt: 1 });
  });

  it("keeps usernames apart", async () => {
    const { throttle } = setup();
    for (let i = 0; i < 5; i++) await fail(throttle, "a");
    expect(await throttle.reserve("b")).toEqual({ allowed: true, attempt: 1 });
  });

  it("stops one network after 30 unsuccessful attempts across many usernames", async () => {
    const { throttle, advance } = setup();
    for (let i = 0; i < 30; i++) await fail(throttle, `u${String(i)}`, "203.0.113.7");
    expect(await throttle.reserve("fresh", "203.0.113.7")).toMatchObject({
      allowed: false,
      scope: "network",
    });
    expect(await throttle.reserve("fresh", "198.51.100.1")).toEqual({ allowed: true, attempt: 1 });
    advance(15 * MIN);
    expect(await throttle.reserve("later", "203.0.113.7")).toEqual({ allowed: true, attempt: 1 });
  });

  it("gives the network slot back on success, so a shared classroom network keeps working", async () => {
    const { throttle } = setup();
    for (let i = 0; i < 100; i++) {
      const gate = await throttle.reserve(`hs${String(i)}`, "203.0.113.7");
      expect(gate.allowed).toBe(true);
      await throttle.succeeded(`hs${String(i)}`, "203.0.113.7");
    }
  });

  it("reports how long a lock lasts and lifts it on clear", async () => {
    const { throttle, advance } = setup();
    expect(await throttle.lockedFor("gv.lan")).toBeNull();
    for (let i = 0; i < 5; i++) await fail(throttle, "gv.lan");
    expect(await throttle.lockedFor("gv.lan")).toBe(15 * 60);
    advance(5 * MIN);
    expect(await throttle.lockedFor("gv.lan")).toBe(10 * 60);
    await throttle.clear("gv.lan");
    expect(await throttle.lockedFor("gv.lan")).toBeNull();
    // [VI] Xóa luôn số lần sai: lần sai kế tiếp không khóa lại ngay. / [EN] Failures are wiped too.
    expect(await fail(throttle, "gv.lan")).toMatchObject({ locked: false });
  });
});

describe("usernames for new accounts", () => {
  it("accepts lower-case letters, digits and . _ - inside, 3 to 32 characters", () => {
    for (const ok of ["hv.an", "gv_lan2", "chu-tt", "abc"]) expect(isValidUsername(ok)).toBe(true);
    for (const bad of ["ab", ".an", "an.", "lê.an", "a b", "HV.AN", "x".repeat(33)]) {
      expect(isValidUsername(bad)).toBe(false);
    }
  });

  it("suggests role prefix plus the given name without accents", () => {
    expect(suggestUsernameBase("Lê Bảo An", "STUDENT")).toBe("hv.an");
    expect(suggestUsernameBase("  Đặng Thị Đào ", "TEACHER")).toBe("gv.dao");
    expect(suggestUsernameBase("Trần Minh", "STAFF")).toBe("giaovu.minh");
    expect(isValidUsername(suggestUsernameBase("Nguyễn Văn Ước", "OWNER"))).toBe(true);
  });

  it("adds the first free number when the name is taken", () => {
    expect(firstFreeUsername("hv.an", new Set())).toBe("hv.an");
    expect(firstFreeUsername("hv.an", new Set(["hv.an", "hv.an2"]))).toBe("hv.an3");
  });

  it("treats owner and staff as admin roles", () => {
    expect(hasAdminRole(["TEACHER", "STAFF"])).toBe(true);
    expect(hasAdminRole(["TEACHER", "STUDENT"])).toBe(false);
  });
});
