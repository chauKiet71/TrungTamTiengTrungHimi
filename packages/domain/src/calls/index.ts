/**
 * [VI] API công khai của module calls (ADR-0002, G4-02..05): gọi video lớp trên LiveKit tự host. Module duy nhất phát
 *      `call.ended` (ADR-0003). `callsRuntime()` nối sẵn DB và LiveKit (biến LIVEKIT_*) cho app.
 * [EN] Public API of the calls module (ADR-0002, G4-02..05): class video calls on self-hosted LiveKit. The only emitter
 *      of `call.ended` (ADR-0003). `callsRuntime()` wires the DB and LiveKit (LIVEKIT_* variables) for apps.
 * @req 4P
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import { createLiveKitMedia } from "./livekit";
import type { CallMedia } from "./media";
import type { CallsDeps } from "./service";

export { createLiveKitMedia, type LiveKitConfig } from "./livekit";
export {
  createMemoryCallMedia,
  type CallMedia,
  type CallTokenRequest,
  type CallWebhookEvent,
  type MemoryCallMedia,
  type RecordedMediaCall,
} from "./media";
export {
  CALL_LIMITS,
  attendanceHint,
  callBlock,
  callWindow,
  publishSourcesFor,
  roomNameOf,
  summarizePresence,
  tokenTtlSeconds,
  type AttendanceHint,
  type CallBlock,
  type CallLogEntry,
  type CallRole,
  type CallWindow,
  type MediaSource,
  type PresenceSummary,
} from "./rules";
export {
  CALL_CHAT_MAX_LENGTH,
  CALL_CHAT_TOPIC,
  callAttendanceHints,
  callPanel,
  closeExpiredCalls,
  endCall,
  joinCall,
  muteStudentMicrophone,
  openCall,
  receiveCallWebhook,
  sendCallChat,
  setStudentScreenShare,
  type CallAttendanceHint,
  type CallAttendanceHints,
  type CallChatMessage,
  type CallFailure,
  type CallFailureReason,
  type CallPanel,
  type CallTicket,
  type CallWebhookResult,
  type CallsDeps,
  type EndCallResult,
  type JoinCallResult,
  type MuteResult,
  type OpenCallResult,
  type ScreenShareResult,
  type SendCallChatResult,
} from "./service";

let media: CallMedia | undefined;

/**
 * [VI] Cổng LiveKit thật, đọc từ biến môi trường một lần. Thiếu biến thì báo lỗi lúc dùng, không lúc khởi động, để app
 *      chưa cấu hình video vẫn chạy các phần khác.
 * [EN] The real LiveKit port, read from the environment once. Missing variables fail on use, not at boot, so an app
 *      without video configured still runs everything else.
 * @req 4P
 */
export function getCallMedia(): CallMedia {
  if (media) return media;
  const { LIVEKIT_URL, LIVEKIT_PUBLIC_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_PUBLIC_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    throw new Error("[calls] thiếu biến LIVEKIT_* / missing LIVEKIT_* variables");
  }
  media = createLiveKitMedia({
    url: LIVEKIT_URL,
    publicUrl: LIVEKIT_PUBLIC_URL,
    apiKey: LIVEKIT_API_KEY,
    apiSecret: LIVEKIT_API_SECRET,
  });
  return media;
}

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 4P
 */
export function callsRuntime(): CallsDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date(), media: getCallMedia() };
}
