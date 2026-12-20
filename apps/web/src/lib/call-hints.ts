/**
 * [VI] Ghép gợi ý điểm danh từ phòng học trực tuyến với phiếu điểm danh (3F, 4P, G4-04): mỗi HV một dòng có phút trong
 *      phòng, lúc vào, gợi ý, và cờ "khác điểm danh" khi có mặt trong phòng mà GV ghi vắng (hoặc ngược lại). Thuần, có
 *      test riêng. Chỉ để Giáo vụ đối chiếu, không ghi gì.
 * [EN] Joins the online-room attendance hints with the attendance sheet (3F, 4P, G4-04): one row per student with
 *      minutes in the room, first join, the hint, and a "differs" flag when the room says present but the teacher
 *      marked absent (or the other way round). Pure, tested on its own. For staff to compare; writes nothing.
 * @req 3F, 4P
 */

/** [VI] Gợi ý từ cuộc gọi. / [EN] A hint from the call. */
export type CallHint = "PRESENT" | "LATE" | "ABSENT";

/** [VI] Điểm danh GV đã ghi. / [EN] The teacher's mark. */
export type SheetMark = "PRESENT" | "LATE" | "EXCUSED" | "ABSENT";

/** [VI] Một dòng gợi ý. / [EN] One hint row. */
export interface CallHintRow {
  studentId: string;
  fullName: string;
  hint: CallHint;
  minutes: number;
  firstJoinedAt: Date | null;
  mark: SheetMark | null;
  differs: boolean;
}

/** [VI] Nhãn gợi ý. / [EN] Hint labels. */
export const CALL_HINT_LABEL: Readonly<Record<CallHint, string>> = {
  PRESENT: "Có mặt",
  LATE: "Vào muộn",
  ABSENT: "Không vào phòng",
};

const attended = (value: CallHint | SheetMark) => value === "PRESENT" || value === "LATE";

/**
 * [VI] Dòng gợi ý theo thứ tự phiếu điểm danh. HV không có trong gợi ý là chưa vào phòng. Chưa điểm danh thì không gắn
 *      cờ khác.
 * [EN] Hint rows in sheet order. Students missing from the hints never joined. Unmarked students are never flagged.
 * @req 3F, 4P
 */
export function callHintRows(
  students: readonly { studentId: string; fullName: string; status: SheetMark | null }[],
  hints: readonly {
    studentId: string;
    hint: CallHint;
    minutes: number;
    firstJoinedAt: Date | null;
  }[],
): CallHintRow[] {
  const byStudent = new Map(hints.map((hint) => [hint.studentId, hint]));
  return students.map((student) => {
    const found = byStudent.get(student.studentId);
    const hint = found?.hint ?? "ABSENT";
    return {
      studentId: student.studentId,
      fullName: student.fullName,
      hint,
      minutes: found?.minutes ?? 0,
      firstJoinedAt: found?.firstJoinedAt ?? null,
      mark: student.status,
      differs: student.status !== null && attended(hint) !== attended(student.status),
    };
  });
}
