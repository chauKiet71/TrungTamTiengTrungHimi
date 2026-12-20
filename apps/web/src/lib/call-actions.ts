/**
 * [VI] Server action cho gọi video lớp (4P, G4-02..05): mở phòng, xin vé vào phòng, kết thúc, chủ phòng tắt mic HV và
 *      cho/thu quyền chia sẻ màn hình (G4-03), gửi chat trong phòng (G4-05). Mọi kiểm tra thật (khung
 *      giờ, thành viên lớp, ngày nghỉ, giới hạn 2 lớp) nằm trong module calls; ở đây chỉ gọi service và đổi kết quả cho
 *      trình duyệt. Token chỉ trả cho đúng người vừa được kiểm.
 * [EN] Server actions for class video calls (4P, G4-02..05): open the room, ask for a join ticket, end the call, and
 *      the host muting students or granting/revoking screen sharing (G4-03), in-room chat (G4-05). Every
 *      real check (window, class membership, days off, the 2-class limit) lives in the calls module; this file calls the
 *      service and shapes the result for the browser. Tokens only go to the person just checked.
 * @req 4P, 7
 */
"use server";
import {
  callsRuntime,
  endCall,
  joinCall,
  muteStudentMicrophone,
  openCall,
  sendCallChat,
  setStudentScreenShare,
  type CallChatMessage,
} from "@ttt/domain/calls";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { callRoomHref, type CallFailureReason } from "./call-messages";
import { clientIp } from "./request-info";
import { sessionHref } from "./schedule-messages";
import { requireSession } from "./session";

/** [VI] Trạng thái form mở phòng. / [EN] Open-room form state. */
export interface OpenCallState {
  attempt: number;
  failure?: CallFailureReason;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** [VI] Ghi lỗi hệ thống mà không lộ dữ liệu. / [EN] Logs a system error without user data. */
function logFailure(label: string, error: unknown) {
  console.error(`[web] call ${label} failed`, error instanceof Error ? error.message : "unknown");
}

/**
 * [VI] Mở phòng học của buổi rồi chuyển vào phòng. / [EN] Opens the session's room, then enters it.
 * @req 4P, 7, 10
 */
export async function openCallAction(
  previous: OpenCallState,
  form: FormData,
): Promise<OpenCallState> {
  const attempt = previous.attempt + 1;
  const session = await requireSession();
  const sessionId = field(form, "sessionId");
  try {
    const result = await openCall(callsRuntime(), session, {
      sessionId,
      ipAddress: clientIp(await headers()),
    });
    if (!result.ok) return { attempt, failure: result.reason };
  } catch (error) {
    logFailure("open", error);
    return { attempt, failure: "unavailable" };
  }
  revalidatePath(sessionHref(sessionId));
  redirect(callRoomHref(sessionId));
}

/** [VI] Vé vào phòng gửi cho trình duyệt. / [EN] The join ticket sent to the browser. */
export type JoinCallReply =
  | { ok: true; url: string; token: string; role: "host" | "student"; closesAt: string }
  | { ok: false; reason: CallFailureReason };

/**
 * [VI] Xin vé vào phòng (token LiveKit) cho người đang đăng nhập. / [EN] Asks for a room ticket for the signed-in user.
 * @req 4P, 5, 7
 */
export async function joinCallAction(sessionId: string): Promise<JoinCallReply> {
  const session = await requireSession();
  try {
    const result = await joinCall(callsRuntime(), session, { sessionId });
    if (!result.ok) return { ok: false, reason: result.reason };
    const { ticket } = result;
    return {
      ok: true,
      url: ticket.url,
      token: ticket.token,
      role: ticket.role,
      closesAt: ticket.closesAt.toISOString(),
    };
  } catch (error) {
    logFailure("join", error);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * [VI] Chủ phòng kết thúc buổi học trực tuyến rồi về trang buổi. / [EN] The host ends the call, back to the session.
 * @req 4P, 7
 */
export async function endCallAction(form: FormData): Promise<void> {
  const session = await requireSession();
  const sessionId = field(form, "sessionId");
  let done = "";
  try {
    const result = await endCall(callsRuntime(), session, {
      sessionId,
      ipAddress: clientIp(await headers()),
    });
    if (result.ok) done = "da-ket-thuc";
  } catch (error) {
    logFailure("end", error);
  }
  revalidatePath(sessionHref(sessionId));
  redirect(done ? sessionHref(sessionId, done) : sessionHref(sessionId));
}

/** [VI] Kết quả thao tác của chủ phòng. / [EN] Outcome of a host control. */
export type HostControlReply =
  | { ok: true; muted?: boolean; screenShareUserIds?: string[] }
  | { ok: false; reason: CallFailureReason };

/**
 * [VI] Chủ phòng tắt mic của một HV trong phòng. / [EN] The host mutes a student in the room.
 * @req 4P, 7
 */
export async function muteStudentAction(
  sessionId: string,
  userId: string,
): Promise<HostControlReply> {
  const session = await requireSession();
  try {
    const result = await muteStudentMicrophone(callsRuntime(), session, {
      sessionId,
      userId,
      ipAddress: clientIp(await headers()),
    });
    return result.ok ? { ok: true, muted: result.muted } : { ok: false, reason: result.reason };
  } catch (error) {
    logFailure("mute", error);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * [VI] Chủ phòng cho hoặc thu quyền chia sẻ màn hình của một HV. / [EN] The host grants or revokes a student's sharing.
 * @req 4P, 7
 */
export async function screenShareAction(
  sessionId: string,
  userId: string,
  allowed: boolean,
): Promise<HostControlReply> {
  const session = await requireSession();
  try {
    const result = await setStudentScreenShare(callsRuntime(), session, {
      sessionId,
      userId,
      allowed,
      ipAddress: clientIp(await headers()),
    });
    return result.ok
      ? { ok: true, screenShareUserIds: result.screenShareUserIds }
      : { ok: false, reason: result.reason };
  } catch (error) {
    logFailure("share", error);
    return { ok: false, reason: "unavailable" };
  }
}

/** [VI] Kết quả gửi chat. / [EN] Outcome of sending chat. */
export type SendChatReply =
  | { ok: true; masked: boolean; message: CallChatMessage }
  | { ok: false; reason: CallFailureReason };

/**
 * [VI] Gửi một tin chat trong phòng; máy chủ che liên lạc rồi phát cho cả phòng.
 * [EN] Sends one chat message; the server masks contacts, then broadcasts to the room.
 * @req 4P, 6
 */
export async function sendCallChatAction(sessionId: string, text: string): Promise<SendChatReply> {
  const session = await requireSession();
  try {
    const result = await sendCallChat(callsRuntime(), session, { sessionId, text });
    return result.ok
      ? { ok: true, masked: result.masked, message: result.message }
      : { ok: false, reason: result.reason };
  } catch (error) {
    logFailure("chat", error);
    return { ok: false, reason: "unavailable" };
  }
}
