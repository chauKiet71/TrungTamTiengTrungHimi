/**
 * [VI] Test ghép gợi ý điểm danh từ phòng học trực tuyến. / [EN] Online-room attendance hint tests.
 * @req 3F, 4P
 */
import { describe, expect, it } from "vitest";
import { callHintRows } from "./call-hints";

const joined = new Date("2027-03-03T11:40:00Z");

describe("Gợi ý điểm danh từ cuộc gọi / Call attendance hints", () => {
  it("keeps sheet order and treats missing students as never joined", () => {
    const rows = callHintRows(
      [
        { studentId: "a", fullName: "An", status: null },
        { studentId: "b", fullName: "Bình", status: null },
      ],
      [{ studentId: "b", hint: "PRESENT", minutes: 80, firstJoinedAt: joined }],
    );
    expect(rows.map((row) => [row.studentId, row.hint, row.minutes])).toEqual([
      ["a", "ABSENT", 0],
      ["b", "PRESENT", 80],
    ]);
    expect(rows.every((row) => !row.differs)).toBe(true);
  });

  it("flags marks that disagree with the room", () => {
    const rows = callHintRows(
      [
        { studentId: "a", fullName: "An", status: "PRESENT" },
        { studentId: "b", fullName: "Bình", status: "ABSENT" },
        { studentId: "c", fullName: "Chi", status: "LATE" },
        { studentId: "d", fullName: "Dũng", status: "EXCUSED" },
      ],
      [
        { studentId: "b", hint: "PRESENT", minutes: 75, firstJoinedAt: joined },
        { studentId: "c", hint: "LATE", minutes: 50, firstJoinedAt: joined },
      ],
    );
    expect(rows.map((row) => row.differs)).toEqual([true, true, false, false]);
  });
});
