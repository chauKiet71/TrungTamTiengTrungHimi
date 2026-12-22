/**
 * [VI] Test luật gọi video: mở trong ngày của buổi, lý do chặn, phòng đang dùng, nguồn phát, tóm tắt có mặt, gợi ý điểm danh.
 * [EN] Video call rule tests: opening on the session's day, blocking reasons, rooms in use, sources, presence, hints.
 * @req 4P, S, 5, 3F
 */
import { describe, expect, it } from "vitest";
import {
  attendanceHint,
  callBlock,
  publishSourcesFor,
  roomInUse,
  roomNameOf,
  summarizePresence,
  type CallSessionFacts,
} from "./rules";

const at = (hhmm: string, day = "2027-03-03") => new Date(`${day}T${hhmm}:00+07:00`);
const session: CallSessionFacts = {
  status: "SCHEDULED",
  startsAt: at("18:30"),
  endsAt: at("20:00"),
  movedFrom: null,
};
const block = (now: Date, extra: Partial<Parameters<typeof callBlock>[0]> = {}) =>
  callBlock({ now, session, classStatus: "ACTIVE", dayOff: false, roomOpen: false, ...extra });

describe("Ngày mở phòng / Opening day", () => {
  it("opens any time on the session's day in Vietnam", () => {
    expect(block(at("23:59", "2027-03-02"))).toBe("too_early");
    expect(block(at("00:00"))).toBeNull();
    expect(block(at("09:00"))).toBeNull();
    expect(block(at("23:59"))).toBeNull();
    expect(block(at("00:00", "2027-03-04"))).toBe("too_late");
  });

  it("never cuts off a room that is already open", () => {
    expect(block(at("00:30", "2027-03-04"), { roomOpen: true })).toBeNull();
    expect(block(at("18:30"), { roomOpen: true, classStatus: "ENDED" })).toBe("class_closed");
  });
});

describe("Phòng đang dùng / Rooms in use", () => {
  const now = at("20:30");
  const use = (openedAt: Date, logs: Parameters<typeof roomInUse>[0]["logs"]) =>
    roomInUse({ openedAt, logs }, now);

  it("counts fresh rooms and rooms with someone inside", () => {
    expect(use(at("20:27"), [])).toBe(true);
    expect(use(at("18:30"), [{ userId: "a", event: "JOINED", at: at("18:31") }])).toBe(true);
  });

  it("skips forgotten empty rooms and stale joins", () => {
    expect(use(at("18:30"), [])).toBe(false);
    expect(
      use(at("18:30"), [
        { userId: "a", event: "JOINED", at: at("18:31") },
        { userId: "a", event: "LEFT", at: at("20:00") },
      ]),
    ).toBe(false);
    expect(
      use(at("18:30", "2027-03-02"), [
        { userId: "a", event: "JOINED", at: at("18:31", "2027-03-02") },
      ]),
    ).toBe(false);
  });
});

describe("Lý do chặn / Blocking reasons", () => {
  it("refuses cancelled sessions and classes that are not running", () => {
    expect(block(at("18:30"), { session: { ...session, status: "CANCELLED" } })).toBe(
      "session_cancelled",
    );
    for (const classStatus of ["RECRUITING", "ENDED", "CANCELLED", null] as const) {
      expect(block(at("18:30"), { classStatus })).toBe("class_closed");
    }
  });

  it("refuses a day off unless the session was moved onto it", () => {
    expect(block(at("18:30"), { dayOff: true })).toBe("holiday");
    expect(
      block(at("18:30"), {
        dayOff: true,
        session: { ...session, movedFrom: at("18:30", "2027-02-24") },
      }),
    ).toBeNull();
  });
});

describe("Phòng và token / Room and token", () => {
  it("names the room by session id only", () => {
    expect(roomNameOf("0193f0c4-0000-7000-8000-000000000001")).toBe(
      "buoi-0193f0c4-0000-7000-8000-000000000001",
    );
  });

  it("lets students share the screen only when granted", () => {
    expect(publishSourcesFor("student", false)).toEqual(["camera", "microphone"]);
    expect(publishSourcesFor("student", true)).toContain("screen_share");
    expect(publishSourcesFor("host", false)).toContain("screen_share");
  });
});

describe("Có mặt và gợi ý điểm danh / Presence and hints", () => {
  const A = "a";
  const B = "b";

  it("sums join-leave spans and counts people still inside", () => {
    const summary = summarizePresence(
      [
        { userId: A, event: "JOINED", at: at("18:25") },
        { userId: A, event: "LEFT", at: at("19:00") },
        { userId: A, event: "JOINED", at: at("19:10") },
        { userId: A, event: "LEFT", at: at("20:00") },
        { userId: B, event: "JOINED", at: at("19:00") },
      ],
      at("19:30"),
    );
    expect(summary.get(A)).toEqual({
      userId: A,
      firstJoinedAt: at("18:25"),
      lastLeftAt: at("20:00"),
      totalSeconds: (35 + 50) * 60,
    });
    expect(summary.get(B)?.totalSeconds).toBe(30 * 60);
  });

  it("ignores duplicate joins and stray leaves", () => {
    const summary = summarizePresence(
      [
        { userId: A, event: "LEFT", at: at("18:20") },
        { userId: A, event: "JOINED", at: at("18:30") },
        { userId: A, event: "JOINED", at: at("18:40") },
        { userId: A, event: "LEFT", at: at("19:30") },
      ],
      at("20:00"),
    );
    expect(summary.get(A)?.totalSeconds).toBe(60 * 60);
  });

  it("hints present, late or absent", () => {
    const of = (first: string) => ({
      userId: A,
      firstJoinedAt: at(first),
      lastLeftAt: null,
      totalSeconds: 60,
    });
    expect(attendanceHint(of("18:20"), session)).toBe("PRESENT");
    expect(attendanceHint(of("18:40"), session)).toBe("PRESENT");
    expect(attendanceHint(of("18:41"), session)).toBe("LATE");
    expect(attendanceHint(undefined, session)).toBe("ABSENT");
    expect(attendanceHint({ ...of("18:30"), totalSeconds: 0 }, session)).toBe("ABSENT");
  });
});
