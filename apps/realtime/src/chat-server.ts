/**
 * [VI] Máy chủ chat thời gian thực (G3-07, mục 4O) trên Socket.IO:
 *      - Xác thực bằng cookie phiên của web (cùng tên miền qua Caddy). Phiên hết hạn, chưa xong bước đầu hoặc tài khoản
 *        bị khóa thì từ chối. Mỗi thao tác kiểm lại phiên, nên khóa tài khoản có hiệu lực ngay.
 *      - Client xin vào phòng của một cuộc trò chuyện (`join`); domain kiểm quyền xem. Chỉ người trong phòng mới gửi
 *        "đang gõ", "đã xem" và nhận tín hiệu của phòng.
 *      - Gửi tin (`send`) đi qua domain chat (che liên lạc, mã hóa bản gốc). Domain báo tín hiệu qua Redis; tiến trình
 *        nào cũng nghe kênh và chỉ phát cho socket của chính mình (`io.local`), nên chạy nhiều tiến trình không bị trùng.
 *      - Tín hiệu chỉ mang mã (cuộc trò chuyện, tin, người); client tự tải tin đã che qua web. Không ghi nội dung tin
 *        vào log.
 * [EN] The realtime chat server (G3-07, section 4O) on Socket.IO:
 *      - Authenticates with the web session cookie (same domain via Caddy). Expired sessions, unfinished onboarding or
 *        locked accounts are refused. Every action re-checks the session, so locking an account takes effect at once.
 *      - Clients ask to join a conversation room (`join`); the domain checks read access. Only room members may send
 *        "typing" and "seen" and receive the room's signals.
 *      - Sending (`send`) goes through the chat domain (masking, sealing the original). The domain signals over Redis;
 *        every process listens and emits to its own sockets only (`io.local`), so several processes never duplicate.
 *      - Signals carry ids only (conversation, message, user); clients fetch the masked text through the web. Message
 *        content is never logged.
 * @req 4O, 9
 */
import type { Server, Socket } from "socket.io";

/** [VI] Phiên tối thiểu máy chủ realtime cần. / [EN] The minimal session the realtime server needs. */
export interface RealtimeSession {
  userId: string;
  displayName: string;
}

/** [VI] Kết quả gửi tin trả về client. / [EN] Send result returned to the client. */
export type SendAck = { ok: true; messageId: string } | { ok: false; reason: string };

/** [VI] Tín hiệu từ domain. / [EN] A signal from the domain. */
export interface RoomSignal {
  type: "message" | "update" | "read";
  conversationId: string;
  messageId?: string;
  userId?: string;
}

/** [VI] Cổng nối tới domain (thật ở index.ts, giả ở test). / [EN] The domain gateway (real in index.ts, fake in tests). */
export interface ChatGateway<S extends RealtimeSession = RealtimeSession> {
  /** [VI] Đọc phiên từ header Cookie; không hợp lệ thì null. / [EN] Reads the session from the Cookie header. */
  authenticate(cookieHeader: string | undefined): Promise<S | null>;
  mayJoin(session: S, conversationId: string): Promise<boolean>;
  markRead(session: S, conversationId: string): Promise<boolean>;
  send(session: S, conversationId: string, text: string): Promise<SendAck>;
}

/**
 * [VI] Phòng riêng của một người dùng: mọi socket của người đó tự vào khi kết nối (G4-08, tín hiệu học phí).
 * [EN] A user's private room: every socket of that user joins it on connect (G4-08, tuition signals).
 * @req I.5
 */
export const userRoomOf = (userId: string) => `user:${userId}`;

/** [VI] Tên phòng của một cuộc trò chuyện. / [EN] A conversation's room name. */
export const roomOf = (conversationId: string) => `conv:${conversationId}`;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** [VI] Khoảng tối thiểu giữa hai lần báo "đang gõ". / [EN] Minimum gap between two "typing" pings. */
const TYPING_GAP_MS = 1500;

function conversationIdOf(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const value = (payload as { conversationId?: unknown }).conversationId;
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

function textOf(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const value = (payload as { text?: unknown }).text;
  return typeof value === "string" ? value : null;
}

type Ack = (value: unknown) => void;
const ackOf = (value: unknown): Ack => (typeof value === "function" ? (value as Ack) : () => {});

/**
 * [VI] Gắn xác thực và các sự kiện chat vào một máy chủ Socket.IO. Trả hàm phát tín hiệu từ domain tới phòng (chỉ socket
 *      của tiến trình này).
 * [EN] Attaches authentication and chat events to a Socket.IO server. Returns the function that emits a domain signal
 *      to its room (this process's sockets only).
 * @req 4O
 */
export function attachChat<S extends RealtimeSession>(
  io: Server,
  gateway: ChatGateway<S>,
): (signal: RoomSignal) => void {
  const sessions = new WeakMap<Socket, S>();

  io.use((socket, next) => {
    gateway
      .authenticate(socket.handshake.headers.cookie)
      .then((session) => {
        if (!session) {
          next(new Error("unauthorized"));
          return;
        }
        sessions.set(socket, session);
        next();
      })
      .catch(() => {
        next(new Error("unavailable"));
      });
  });

  io.on("connection", (socket) => {
    const cookie = socket.handshake.headers.cookie;
    let lastTyping = 0;
    const owner = sessions.get(socket);
    if (owner) void socket.join(userRoomOf(owner.userId));

    /** [VI] Kiểm lại phiên trước mỗi thao tác. / [EN] Re-checks the session before each action. */
    const fresh = async (): Promise<S | null> => {
      const session = await gateway.authenticate(cookie);
      if (!session || session.userId !== sessions.get(socket)?.userId) {
        socket.disconnect(true);
        return null;
      }
      return session;
    };

    socket.on("join", (payload: unknown, rawAck: unknown) => {
      const ack = ackOf(rawAck);
      const conversationId = conversationIdOf(payload);
      if (!conversationId) {
        ack({ ok: false });
        return;
      }
      void (async () => {
        const session = await fresh();
        if (!session || !(await gateway.mayJoin(session, conversationId))) {
          ack({ ok: false });
          return;
        }
        await socket.join(roomOf(conversationId));
        ack({ ok: true });
      })().catch(() => {
        ack({ ok: false });
      });
    });

    socket.on("leave", (payload: unknown) => {
      const conversationId = conversationIdOf(payload);
      if (conversationId) void socket.leave(roomOf(conversationId));
    });

    socket.on("typing", (payload: unknown) => {
      const conversationId = conversationIdOf(payload);
      const session = sessions.get(socket);
      if (!conversationId || !session || !socket.rooms.has(roomOf(conversationId))) return;
      const now = Date.now();
      if (now - lastTyping < TYPING_GAP_MS) return;
      lastTyping = now;
      socket.to(roomOf(conversationId)).emit("typing", {
        conversationId,
        userId: session.userId,
        name: session.displayName,
      });
    });

    socket.on("seen", (payload: unknown) => {
      const conversationId = conversationIdOf(payload);
      if (!conversationId || !socket.rooms.has(roomOf(conversationId))) return;
      void (async () => {
        const session = await fresh();
        if (session) await gateway.markRead(session, conversationId);
      })().catch(() => {});
    });

    socket.on("send", (payload: unknown, rawAck: unknown) => {
      const ack = ackOf(rawAck);
      const conversationId = conversationIdOf(payload);
      const text = textOf(payload);
      if (!conversationId || text === null) {
        ack({ ok: false, reason: "notFound" } satisfies SendAck);
        return;
      }
      void (async () => {
        const session = await fresh();
        if (!session) {
          ack({ ok: false, reason: "unauthorized" } satisfies SendAck);
          return;
        }
        ack(await gateway.send(session, conversationId, text));
      })().catch(() => {
        ack({ ok: false, reason: "unavailable" } satisfies SendAck);
      });
    });
  });

  return (signal) => {
    io.local.to(roomOf(signal.conversationId)).emit(signal.type, signal);
  };
}

/**
 * [VI] Lấy giá trị cookie theo tên từ header Cookie. / [EN] Reads a cookie value by name from a Cookie header.
 * @req 9
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      const value = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}
