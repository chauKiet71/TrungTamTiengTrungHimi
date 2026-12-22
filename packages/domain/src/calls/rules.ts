/**
 * [VI] Luật thuần của gọi video lớp (4P, S, 5, G4-02..04): GV tự mở phòng trong ngày của buổi và tự kết thúc, hệ thống
 *      không tự đóng; các lý do chặn (buổi đã nghỉ, lớp không còn học, ngày nghỉ lễ trừ buổi đã dời sang ngày đó, chưa
 *      tới hay đã qua ngày học), phòng nào đang có người, nguồn được phát theo vai trò, hạn token, tóm tắt có mặt từ nhật ký vào/ra và gợi ý điểm danh. Không đọc DB.
 * [EN] Pure rules for class video calls (4P, S, 5, G4-02..04): the teacher opens the room any time on the session's day
 *      and ends it by hand, the system never closes it; the blocking reasons (cancelled session, class no longer running,
 *      a day off unless the session was moved onto it, before or after the session's day), which rooms are in use,
 *      publishable sources per role, token lifetime, presence summaries from the join/leave log and
 *      attendance hints. No DB access.
 * @req 4P, S, 5, 3F
 */

/** [VI] Các con số của tính năng gọi video. / [EN] The numbers behind video calls. */
export const CALL_LIMITS = {
  /** [VI] Tối đa số lớp gọi cùng lúc (mục 10). / [EN] Most classes calling at once (section 10). */
  maxOpenRooms: 2,
  /** [VI] Vào sau giờ học quá số phút này thì gợi ý "đi muộn". / [EN] Joining later than this hints "late". */
  lateAfterMinutes: 10,
  /**
   * [VI] Token sống (giây). Chỉ cần lúc vào phòng, LiveKit tự cấp mới cho người đang ở trong; ngắn để sau khi GV kết
   *      thúc thì token cũ không vào lại được.
   * [EN] Token lifetime (seconds). Only needed to join, LiveKit renews it for people inside; short so an old token cannot
   *      get back in after the teacher ends the call.
   */
  tokenSeconds: 15 * 60,
  /** [VI] Phòng vừa mở được coi là đang dùng dù chưa ai vào (phút). / [EN] A fresh room counts as in use (minutes). */
  freshRoomMinutes: 5,
  /** [VI] Lần vào cũ hơn số giờ này mà không có lần ra thì bỏ qua. / [EN] A join older than this with no leave is stale. */
  staleJoinHours: 12,
} as const;

const MINUTE = 60_000;

/** [VI] Dữ kiện của buổi học cần để xét. / [EN] Session facts the rules need. */
export interface CallSessionFacts {
  status: "SCHEDULED" | "CANCELLED";
  startsAt: Date;
  endsAt: Date;
  /** [VI] Có giá trị khi buổi đã được dời bằng tay. / [EN] Set once the session was moved by hand. */
  movedFrom: Date | null;
}

/** [VI] Ngày theo giờ VN, để so hai thời điểm. / [EN] The Vietnam calendar day, for comparing two instants. */
const vnDay = (at: Date): number =>
  Math.floor((at.getTime() + 7 * 60 * MINUTE) / (24 * 60 * MINUTE));

/** [VI] Lý do không mở/vào được cuộc gọi. / [EN] Why a call cannot be opened or joined. */
export type CallBlock = "session_cancelled" | "class_closed" | "holiday" | "too_early" | "too_late";

/**
 * [VI] Lý do chặn cuộc gọi của một buổi lúc `now`, hoặc null khi mở được. GV mở được bất cứ lúc nào trong ngày của buổi
 *      (giờ VN); phòng đang mở (`roomOpen`) thì không xét ngày, để buổi học kéo dài không bị cắt. Ngày nghỉ (theo giờ VN) chặn mọi buổi rơi vào
 *      đó, trừ buổi đã được dời sang (movedFrom có giá trị, mục S, 5). Lớp chỉ gọi được khi đang học.
 * [EN] Why a session's call is blocked at `now`, or null when it may open. Teachers may open any time on the session's
 *      day (Vietnam time); an open room (`roomOpen`) skips the day check, so a class running long is never cut off. A day off (Vietnam time) blocks every session
 *      on it, except one moved onto it (movedFrom set, sections S, 5). Only active classes may call.
 * @req 4P, S, 5
 */
export function callBlock(input: {
  now: Date;
  session: CallSessionFacts;
  classStatus: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED" | null;
  dayOff: boolean;
  roomOpen: boolean;
}): CallBlock | null {
  const { now, session } = input;
  if (session.status === "CANCELLED") return "session_cancelled";
  if (input.classStatus !== "ACTIVE") return "class_closed";
  if (input.dayOff && session.movedFrom === null) return "holiday";
  if (input.roomOpen) return null;
  const today = vnDay(now);
  const day = vnDay(session.startsAt);
  if (today < day) return "too_early";
  return today > day ? "too_late" : null;
}

/**
 * [VI] Tên phòng LiveKit của một buổi. Chỉ có mã buổi, không có tên lớp hay tên người.
 * [EN] The LiveKit room name of a session. Only the session id, never a class or person name.
 * @req 4P
 */
export function roomNameOf(sessionId: string): string {
  return `buoi-${sessionId}`;
}

/** [VI] Vai trò trong phòng: chủ phòng (GV, admin) hay HV. / [EN] Role in the room: host (teacher, admin) or student. */
export type CallRole = "host" | "student";

/** [VI] Nguồn media được phát. / [EN] A publishable media source. */
export type MediaSource = "camera" | "microphone" | "screen_share" | "screen_share_audio";

/**
 * [VI] Nguồn được phát: chủ phòng phát mọi nguồn; HV phát camera, mic, và màn hình khi GV cho phép (mục 7).
 * [EN] Publishable sources: hosts publish everything; students publish camera and mic, plus the screen when the
 *      teacher allows it (section 7).
 * @req 4P, 7
 */
export function publishSourcesFor(role: CallRole, screenShareGranted: boolean): MediaSource[] {
  if (role === "host" || screenShareGranted) {
    return ["camera", "microphone", "screen_share", "screen_share_audio"];
  }
  return ["camera", "microphone"];
}

/** [VI] Một dòng nhật ký vào/ra. / [EN] One join/leave log line. */
export interface CallLogEntry {
  userId: string;
  event: "JOINED" | "LEFT";
  at: Date;
}

/**
 * [VI] Phòng có đang được dùng không: vừa mở, hoặc còn người vào mà chưa ra. Phòng GV quên kết thúc và đã trống thì không
 *      tính, để không chiếm chỗ của lớp khác trong giới hạn số lớp gọi cùng lúc.
 * [EN] Whether a room is in use: just opened, or someone joined and has not left. A room the teacher forgot to end and
 *      that is empty does not count, so it never takes another class's slot in the concurrent-call limit.
 * @req 4P, 10
 */
export function roomInUse(
  room: { openedAt: Date; logs: readonly CallLogEntry[] },
  now: Date,
): boolean {
  if (now.getTime() - room.openedAt.getTime() < CALL_LIMITS.freshRoomMinutes * MINUTE) return true;
  const last = new Map<string, CallLogEntry>();
  for (const entry of room.logs) {
    const seen = last.get(entry.userId);
    if (!seen || entry.at >= seen.at) last.set(entry.userId, entry);
  }
  const staleBefore = now.getTime() - CALL_LIMITS.staleJoinHours * 60 * MINUTE;
  return [...last.values()].some(
    (entry) => entry.event === "JOINED" && entry.at.getTime() > staleBefore,
  );
}

/** [VI] Tóm tắt có mặt của một người. / [EN] One person's presence summary. */
export interface PresenceSummary {
  userId: string;
  firstJoinedAt: Date | null;
  lastLeftAt: Date | null;
  totalSeconds: number;
}

/**
 * [VI] Tóm tắt có mặt theo nhật ký: cộng các đoạn từ lúc vào tới lúc ra. Vào hai lần liền (hai thiết bị, webhook đến
 *      lệch) chỉ tính đoạn đầu; ra mà chưa vào thì bỏ qua; còn trong phòng thì tính tới `until`.
 * [EN] Presence from the log: sums the spans from join to leave. A second join in a row (two devices, out-of-order
 *      webhooks) keeps the first; a leave without a join is ignored; someone still inside counts until `until`.
 * @req 4P, 3F
 */
export function summarizePresence(
  logs: readonly CallLogEntry[],
  until: Date,
): Map<string, PresenceSummary> {
  const sorted = [...logs].sort((a, b) => a.at.getTime() - b.at.getTime());
  const result = new Map<string, PresenceSummary>();
  const openSince = new Map<string, Date>();
  for (const entry of sorted) {
    const summary = result.get(entry.userId) ?? {
      userId: entry.userId,
      firstJoinedAt: null,
      lastLeftAt: null,
      totalSeconds: 0,
    };
    result.set(entry.userId, summary);
    if (entry.event === "JOINED") {
      summary.firstJoinedAt ??= entry.at;
      if (!openSince.has(entry.userId)) openSince.set(entry.userId, entry.at);
      continue;
    }
    const since = openSince.get(entry.userId);
    if (!since) continue;
    summary.totalSeconds += Math.max(0, Math.round((entry.at.getTime() - since.getTime()) / 1000));
    summary.lastLeftAt = entry.at;
    openSince.delete(entry.userId);
  }
  for (const [userId, since] of openSince) {
    const summary = result.get(userId);
    if (summary && until > since) {
      summary.totalSeconds += Math.round((until.getTime() - since.getTime()) / 1000);
    }
  }
  return result;
}

/** [VI] Gợi ý điểm danh từ cuộc gọi. / [EN] An attendance hint from the call. */
export type AttendanceHint = "PRESENT" | "LATE" | "ABSENT";

/**
 * [VI] Gợi ý điểm danh: không vào lần nào là vắng; vào lần đầu sau giờ học quá 10 phút là đi muộn; còn lại có mặt.
 *      Chỉ là gợi ý để Giáo vụ đối chiếu, không tự ghi điểm danh (3F).
 * [EN] Attendance hint: never joined is absent; first joining more than 10 minutes after the start is late; otherwise
 *      present. Only a hint for staff to compare, never written as attendance (3F).
 * @req 3F, 4P
 */
export function attendanceHint(
  summary: PresenceSummary | undefined,
  session: Pick<CallSessionFacts, "startsAt">,
): AttendanceHint {
  if (!summary?.firstJoinedAt || summary.totalSeconds === 0) return "ABSENT";
  const lateFrom = session.startsAt.getTime() + CALL_LIMITS.lateAfterMinutes * MINUTE;
  return summary.firstJoinedAt.getTime() > lateFrom ? "LATE" : "PRESENT";
}
