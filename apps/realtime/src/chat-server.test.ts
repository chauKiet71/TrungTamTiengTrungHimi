/**
 * [VI] Test máy chủ chat thời gian thực (G3-07) với Socket.IO thật và cổng domain giả: từ chối phiên sai, chỉ vào phòng
 *      khi domain cho, "đang gõ" chỉ tới người khác trong phòng, gửi tin đi qua cổng domain, tín hiệu chỉ tới đúng phòng,
 *      đọc cookie đúng tên.
 * [EN] Realtime chat server tests (G3-07) with a real Socket.IO server and a fake domain gateway: bad sessions are
 *      refused, rooms are joined only when the domain allows, "typing" reaches others in the room only, sending goes
 *      through the gateway, signals reach the right room only, and cookies are read by name.
 * @req 4O
 */
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "socket.io";
import { io as connect, type Socket as ClientSocket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  attachChat,
  readCookie,
  userRoomOf,
  type ChatGateway,
  type RoomSignal,
} from "./chat-server";

const ROOM = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const OTHER_ROOM = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c";
const USERS: Record<string, { userId: string; displayName: string }> = {
  "tok-a": { userId: "user-a", displayName: "An" },
  "tok-b": { userId: "user-b", displayName: "Bình" },
  "tok-c": { userId: "user-c", displayName: "Chi" },
};

describe("máy chủ chat / chat server", () => {
  let http: HttpServer;
  let io: Server;
  let url = "";
  let emit: (signal: RoomSignal) => void = () => {};
  const sent: { userId: string; conversationId: string; text: string }[] = [];
  const clients: ClientSocket[] = [];

  const gateway: ChatGateway = {
    authenticate: (header) =>
      Promise.resolve(USERS[readCookie(header, "ttt_session") ?? ""] ?? null),
    // [VI] user-c không thuộc phòng. / [EN] user-c is not in the room.
    mayJoin: (session, conversationId) =>
      Promise.resolve(conversationId === ROOM && session.userId !== "user-c"),
    markRead: () => Promise.resolve(true),
    send: (session, conversationId, text) => {
      sent.push({ userId: session.userId, conversationId, text });
      return Promise.resolve({ ok: true, messageId: "m-1" });
    },
  };

  const client = async (token: string): Promise<ClientSocket> => {
    const socket = connect(url, {
      path: "/socket.io",
      transports: ["websocket"],
      extraHeaders: { cookie: `ttt_session=${token}` },
      reconnection: false,
    });
    clients.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", () => {
        resolve();
      });
      socket.once("connect_error", reject);
    });
    return socket;
  };

  const join = (socket: ClientSocket, conversationId: string) =>
    socket.emitWithAck("join", { conversationId }) as Promise<{ ok: boolean }>;

  const next = <T>(socket: ClientSocket, event: string, ms = 1000) =>
    new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => {
        resolve(null);
      }, ms);
      socket.once(event, (value: T) => {
        clearTimeout(timer);
        resolve(value);
      });
    });

  beforeAll(async () => {
    http = createServer();
    io = new Server(http, { path: "/socket.io" });
    emit = attachChat(io, gateway);
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${String((http.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    for (const socket of clients) socket.disconnect();
    await io.close();
  });

  it("refuses a connection without a valid session", async () => {
    await expect(client("bad")).rejects.toThrow(/unauthorized/);
  });

  it("joins only rooms the domain allows", async () => {
    const a = await client("tok-a");
    const c = await client("tok-c");
    expect(await join(a, ROOM)).toEqual({ ok: true });
    expect(await join(c, ROOM)).toEqual({ ok: false });
    expect(await join(a, "not-a-uuid")).toEqual({ ok: false });
  });

  it("sends typing to the others in the room only", async () => {
    const a = await client("tok-a");
    const b = await client("tok-b");
    const c = await client("tok-c");
    await join(a, ROOM);
    await join(b, ROOM);
    const toB = next<{ name: string; userId: string }>(b, "typing");
    const toA = next(a, "typing", 300);
    const toC = next(c, "typing", 300);
    a.emit("typing", { conversationId: ROOM });
    expect(await toB).toMatchObject({ name: "An", userId: "user-a" });
    expect(await toA).toBeNull();
    expect(await toC).toBeNull();
  });

  it("sends through the gateway and acknowledges", async () => {
    const b = await client("tok-b");
    await join(b, ROOM);
    const ack = (await b.emitWithAck("send", { conversationId: ROOM, text: "Chào cô" })) as unknown;
    expect(ack).toEqual({ ok: true, messageId: "m-1" });
    expect(sent.at(-1)).toEqual({ userId: "user-b", conversationId: ROOM, text: "Chào cô" });
  });

  it("delivers domain signals to the right room only", async () => {
    const a = await client("tok-a");
    const c = await client("tok-c");
    await join(a, ROOM);
    const toA = next<RoomSignal>(a, "message");
    const toC = next(c, "message", 300);
    emit({ type: "message", conversationId: ROOM, messageId: "m-2" });
    emit({ type: "message", conversationId: OTHER_ROOM, messageId: "m-3" });
    expect(await toA).toEqual({ type: "message", conversationId: ROOM, messageId: "m-2" });
    expect(await toC).toBeNull();
  });

  it("mỗi người tự vào phòng riêng của mình (G4-08) / each user joins their own room", async () => {
    const a = await client("tok-a");
    const b = await client("tok-b");
    const toA = next<{ installmentId: string }>(a, "tuition");
    const toB = next(b, "tuition", 300);
    io.to(userRoomOf("user-a")).emit("tuition", { installmentId: "i-1" });
    expect(await toA).toEqual({ installmentId: "i-1" });
    expect(await toB).toBeNull();
  });

  it("reads a cookie by exact name", () => {
    expect(readCookie("a=1; ttt_session=xyz; b=2", "ttt_session")).toBe("xyz");
    expect(readCookie("xttt_session=nope", "ttt_session")).toBeUndefined();
    expect(readCookie(undefined, "ttt_session")).toBeUndefined();
  });
});
