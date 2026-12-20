/**
 * [VI] Điểm khởi động tiến trình realtime (chat, đã xem, đang gõ). Chạy riêng khỏi web vì tải kết nối lâu dài khác hẳn
 *      trang web (ADR 0001). G3-07: máy chủ HTTP có /healthz, gắn Socket.IO với adapter Redis (nhiều tiến trình dùng
 *      chung phòng), nghe kênh tín hiệu chat từ domain, xác thực bằng cookie phiên của web. G4-08: tín hiệu học phí tới phòng
 *      riêng của HV.
 *      Biến môi trường: PORT (mặc định 3001), DATABASE_URL, REDIS_URL, CHAT_ENCRYPTION_KEY(_FILE),
 *      TWO_FACTOR_ENCRYPTION_KEY, PUBLIC_APP_URL (origin được phép, thêm REALTIME_ALLOWED_ORIGINS nếu cần).
 * [EN] Entry point of the realtime process (chat, read receipts, typing). Runs apart from web because long-lived
 *      connections load the server very differently from pages (ADR 0001). G3-07: an HTTP server with /healthz,
 *      Socket.IO with the Redis adapter (rooms shared across processes), the chat signal channel from the domain and
 *      web session cookie authentication. G4-08: tuition payment signals go to the student's own room.
 *      Env: PORT (default 3001), DATABASE_URL, REDIS_URL, CHAT_ENCRYPTION_KEY(_FILE), TWO_FACTOR_ENCRYPTION_KEY,
 *      PUBLIC_APP_URL (allowed origin; REALTIME_ALLOWED_ORIGINS adds more).
 * @req 4O, 11
 */
import { createAdapter } from "@socket.io/redis-adapter";
import { accountsRuntime, resolveSession, type SessionView } from "@ttt/domain/accounts";
import {
  CHAT_CHANNEL,
  chatRuntime,
  markRead,
  mayJoinRoom,
  parseChatSignal,
  sendMessage,
} from "@ttt/domain/chat";
import { PAYMENT_CHANNEL, parsePaymentSignal } from "@ttt/domain/payments";
import { createClient } from "redis";
import { Server } from "socket.io";
import {
  attachChat,
  readCookie,
  userRoomOf,
  type ChatGateway,
  type RealtimeSession,
} from "./chat-server";
import { createHealthServer } from "./health";

// [VI] Cổng lấy từ biến môi trường, mặc định 3001. / [EN] Port from env, default 3001.
const port = Number(process.env.PORT ?? 3001);
const production = process.env.NODE_ENV === "production";
const cookieName = production ? "__Host-ttt_session" : "ttt_session";
const origins = [
  process.env.PUBLIC_APP_URL,
  ...(process.env.REALTIME_ALLOWED_ORIGINS ?? "").split(","),
]
  .map((value) => value?.trim() ?? "")
  .filter((value) => value !== "");

const redisUrl = process.env.REDIS_URL ?? "";
if (redisUrl === "") throw new Error("[realtime] thiếu REDIS_URL / REDIS_URL missing");

interface Session extends RealtimeSession {
  view: SessionView;
}

const accounts = await accountsRuntime();
const chat = chatRuntime();

const gateway: ChatGateway<Session> = {
  async authenticate(header) {
    const lookup = await resolveSession(accounts, readCookie(header, cookieName), {
      touch: false,
    });
    if (lookup.status !== "active" || lookup.session.user.pendingSteps.length > 0) return null;
    return {
      userId: lookup.session.user.id,
      displayName: lookup.session.user.displayName,
      view: lookup.session,
    };
  },
  mayJoin: (session, conversationId) => mayJoinRoom(chat, session.view, conversationId),
  markRead: (session, conversationId) => markRead(chat, session.view, conversationId),
  async send(session, conversationId, text) {
    const result = await sendMessage(chat, session.view, conversationId, text);
    return result.ok ? { ok: true, messageId: result.message.id } : result;
  },
};

const server = createHealthServer("realtime");
const io = new Server(server, {
  path: "/socket.io",
  serveClient: false,
  ...(origins.length > 0 ? { cors: { origin: origins, credentials: true } } : {}),
});

// [VI] Adapter Redis: phòng dùng chung giữa các tiến trình. / [EN] Redis adapter: rooms shared across processes.
const pub = createClient({ url: redisUrl });
const sub = pub.duplicate();
const signals = pub.duplicate();
await Promise.all([pub.connect(), sub.connect(), signals.connect()]);
io.adapter(createAdapter(pub, sub));

const emitSignal = attachChat(io, gateway);
await signals.subscribe(CHAT_CHANNEL, (raw) => {
  const parsed = parseChatSignal(raw);
  if (parsed) emitSignal(parsed);
});
// [VI] G4-08: tiền học phí về thì báo trang chuyển khoản của đúng HV (chỉ mã đợt).
// [EN] G4-08: a recorded tuition payment nudges that student's transfer page (installment id only).
await signals.subscribe(PAYMENT_CHANNEL, (raw) => {
  const parsed = parsePaymentSignal(raw);
  if (parsed) {
    io.local.to(userRoomOf(parsed.userId)).emit("tuition", { installmentId: parsed.installmentId });
  }
});

server.listen(port, () => {
  console.info(`[realtime] listening on :${String(port)}`);
});

// [VI] Tắt êm khi Docker dừng container. / [EN] Shut down cleanly when Docker stops the container.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void io.close().then(async () => {
      await Promise.allSettled([pub.quit(), sub.quit(), signals.quit()]);
      process.exit(0);
    });
  });
}
