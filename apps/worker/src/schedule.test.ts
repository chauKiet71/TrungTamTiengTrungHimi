/**
 * [VI] Test hẹn giờ của worker: mốc giờ Việt Nam qua nửa đêm UTC, tác vụ chu kỳ, chạy bù tác vụ hằng ngày bị lỡ, không
 *      chạy lại trong ngày, đợi 15 phút sau lỗi.
 * [EN] Worker scheduling tests: Vietnam slots across UTC midnight, interval jobs, catching up a missed daily job, no
 *      rerun within the day, a 15-minute wait after a failure.
 * @req 9.1
 */
import { describe, expect, it } from "vitest";
import { isDue, latestDailySlot } from "./schedule";

const at = (iso: string) => new Date(iso);

describe("latestDailySlot", () => {
  it("uses Vietnam time (UTC+7)", () => {
    // [VI] 03:00 giờ VN ngày 18/12 = 20:00 UTC ngày 17/12. / [EN] 03:00 Vietnam on 18 Dec = 20:00 UTC on 17 Dec.
    expect(latestDailySlot("03:00", at("2026-12-17T20:00:00Z"))).toEqual(
      at("2026-12-17T20:00:00Z"),
    );
    expect(latestDailySlot("03:00", at("2026-12-18T03:00:00Z"))).toEqual(
      at("2026-12-17T20:00:00Z"),
    );
  });

  it("goes back a day before the slot", () => {
    expect(latestDailySlot("03:00", at("2026-12-17T19:59:00Z"))).toEqual(
      at("2026-12-16T20:00:00Z"),
    );
  });
});

describe("isDue: interval", () => {
  const every5 = { kind: "interval", minutes: 5 } as const;
  it("runs at start-up, then every N minutes", () => {
    const now = at("2026-12-18T03:00:00Z");
    expect(isDue(every5, { lastStartedAt: null, lastSuccessAt: null }, now)).toBe(true);
    expect(
      isDue(every5, { lastStartedAt: at("2026-12-18T02:56:00Z"), lastSuccessAt: null }, now),
    ).toBe(false);
    expect(
      isDue(every5, { lastStartedAt: at("2026-12-18T02:55:00Z"), lastSuccessAt: null }, now),
    ).toBe(true);
  });
});

describe("isDue: daily", () => {
  const daily = { kind: "daily", at: "03:00" } as const;
  const slot = at("2026-12-17T20:00:00Z");

  it("catches up after a restart past the slot", () => {
    const nine = at("2026-12-18T02:00:00Z"); // 09:00 VN
    expect(
      isDue(daily, { lastStartedAt: null, lastSuccessAt: at("2026-12-16T20:01:00Z") }, nine),
    ).toBe(true);
    expect(isDue(daily, { lastStartedAt: null, lastSuccessAt: null }, nine)).toBe(true);
  });

  it("does not run again once it succeeded after today's slot", () => {
    const later = at("2026-12-18T10:00:00Z");
    expect(
      isDue(
        daily,
        { lastStartedAt: null, lastSuccessAt: new Date(slot.getTime() + 60_000) },
        later,
      ),
    ).toBe(false);
  });

  it("waits 15 minutes after a failed attempt", () => {
    const started = new Date(slot.getTime() + 60_000);
    const state = { lastStartedAt: started, lastSuccessAt: null };
    expect(isDue(daily, state, new Date(started.getTime() + 14 * 60_000))).toBe(false);
    expect(isDue(daily, state, new Date(started.getTime() + 15 * 60_000))).toBe(true);
  });
});
