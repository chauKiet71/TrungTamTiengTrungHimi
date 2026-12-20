/**
 * [VI] Luật thuần của gọi video lớp (4P, S, 5, G4-02..04): khung giờ ±15 phút quanh buổi học, các lý do chặn (buổi đã
 *      nghỉ, lớp không còn học, ngày nghỉ lễ trừ buổi đã dời sang ngày đó, quá sớm, quá muộn), nguồn được phát theo vai
 *      trò, hạn token, tóm tắt có mặt từ nhật ký vào/ra và gợi ý điểm danh. Không đọc DB.
 * [EN] Pure rules for class video calls (4P, S, 5, G4-02..04): the ±15-minute window around a session, the blocking
 *      reasons (cancelled session, class no longer running, a day off unless the session was moved onto it, too early,
 *      too late), publishable sources per role, token lifetime, presence summaries from the join/leave log and
 *      attendance hints. No DB access.
 * @req 4P, S, 5, 3F
 */

/** [VI] Các con số của tính năng gọi video. / [EN] The numbers behind video calls. */
export const CALL_LIMITS = {
  /** [VI] Mở trước giờ học (phút). / [EN] Opens this many minutes before the start. */
  beforeMinutes: 15,
  /** [VI] Còn mở sau giờ kết thúc (phút). / [EN] Stays open this many minutes after the end. */
  afterMinutes: 15,
  /** [VI] Tối đa số lớp gọi cùng lúc (mục 10). / [EN] Most classes calling at once (section 10). */
  maxOpenRooms: 2,
  /** [VI] Vào sau giờ học quá số phút này thì gợi ý "đi muộn". / [EN] Joining later than this hints "late". */
  lateAfterMinutes: 10,
  /** [VI] Token sống ít nhất (giây). / [EN] Minimum token lifetime (seconds). */
  minTokenSeconds: 60,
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

/** [VI] Khung giờ mở cuộc gọi. / [EN] The call window. */
export interface CallWindow {
  opensAt: Date;
  closesAt: Date;
}

/**
 * [VI] Khung giờ của buổi: 15 phút trước giờ học tới 15 phút sau giờ kết thúc.
 * [EN] The session's window: 15 minutes before the start to 15 minutes after the end.
 * @req 4P
 */
export function callWindow(session: Pick<CallSessionFacts, "startsAt" | "endsAt">): CallWindow {
  return {
    opensAt: new Date(session.startsAt.getTime() - CALL_LIMITS.beforeMinutes * MINUTE),
    closesAt: new Date(session.endsAt.getTime() + CALL_LIMITS.afterMinutes * MINUTE),
  };
}

/** [VI] Lý do không mở/vào được cuộc gọi. / [EN] Why a call cannot be opened or joined. */
export type CallBlock = "session_cancelled" | "class_closed" | "holiday" | "too_early" | "too_late";

/**
 * [VI] Lý do chặn cuộc gọi của một buổi lúc `now`, hoặc null khi mở được. Ngày nghỉ (theo giờ VN) chặn mọi buổi rơi vào
 *      đó, trừ buổi đã được dời sang (movedFrom có giá trị, mục S, 5). Lớp chỉ gọi được khi đang học.
 * [EN] Why a session's call is blocked at `now`, or null when it may open. A day off (Vietnam time) blocks every session
 *      on it, except one moved onto it (movedFrom set, sections S, 5). Only active classes may call.
 * @req 4P, S, 5
 */
export function callBlock(input: {
  now: Date;
  session: CallSessionFacts;
  classStatus: "RECRUITING" | "ACTIVE" | "ENDED" | "CANCELLED" | null;
  dayOff: boolean;
}): CallBlock | null {
  const { now, session } = input;
  if (session.status === "CANCELLED") return "session_cancelled";
  if (input.classStatus !== "ACTIVE") return "class_closed";
  if (input.dayOff && session.movedFrom === null) return "holiday";
  const window = callWindow(session);
  if (now < window.opensAt) return "too_early";
  if (now >= window.closesAt) return "too_late";
  return null;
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

/**
 * [VI] Hạn token tính bằng giây: tới hết khung giờ, ít nhất 60 giây. Token chỉ dùng để vào phòng.
 * [EN] Token lifetime in seconds: until the window ends, at least 60 seconds. Tokens only gate joining.
 * @req 4P
 */
export function tokenTtlSeconds(now: Date, closesAt: Date): number {
  return Math.max(
    CALL_LIMITS.minTokenSeconds,
    Math.ceil((closesAt.getTime() - now.getTime()) / 1000),
  );
}

/** [VI] Một dòng nhật ký vào/ra. / [EN] One join/leave log line. */
export interface CallLogEntry {
  userId: string;
  event: "JOINED" | "LEFT";
  at: Date;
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
