/**
 * [VI] Hợp đồng sự kiện của module calls (ADR-0003 danh mục v1, G4-02). Payload chỉ có ID, thời điểm và con số; không có
 *      tên người hay nội dung chat (ADR-0003 mục 6). Mọi schema đều `.strict()`.
 * [EN] Event contracts of the calls module (ADR-0003 catalog v1, G4-02). Payloads carry only IDs, instants and counts;
 *      never names or chat text (ADR-0003 section 6). Every schema is `.strict()`.
 * @req 4P, 3F
 * @see ADR-0003
 */
import { z } from "zod";

/** [VI] Vì sao phòng đóng. / [EN] Why the room closed. */
export const CALL_END_CAUSES = ["MANUAL", "EXPIRED", "EMPTY"] as const;

/**
 * [VI] Phòng gọi của một buổi đã đóng: GV/admin bấm kết thúc, hết khung giờ, hoặc LiveKit đóng phòng trống. Chỉ kèm số
 *      người đã vào; thời gian có mặt từng người thì hỏi `calls` (gợi ý điểm danh, G4-04).
 * [EN] A session's call room closed: ended by a teacher/admin, the window ran out, or LiveKit closed the empty room.
 *      Carries only how many people joined; per-person presence is asked from `calls` (attendance hints, G4-04).
 */
export const CallEndedV1 = z.strictObject({
  callRoomId: z.uuid(),
  sessionId: z.uuid(),
  classId: z.uuid(),
  endedAt: z.iso.datetime(),
  cause: z.enum(CALL_END_CAUSES),
  participantCount: z.number().int().min(0),
});
