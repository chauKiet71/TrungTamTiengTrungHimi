/**
 * [VI] Cổng media của module calls (G4-02..05): ký token vào phòng, đóng phòng, tắt mic, đổi quyền phát, gửi tin trong
 *      phòng, đọc webhook. Bản thật dùng LiveKit (`livekit.ts`); bản trong bộ nhớ cho test ghi lại mọi lệnh. Service
 *      chỉ thấy giao diện này nên đổi nhà cung cấp video (tách LiveKit sang máy khác) không đụng luật nghiệp vụ.
 * [EN] The calls module's media port (G4-02..05): sign room tokens, close rooms, mute mics, change publish rights, send
 *      in-room messages, read webhooks. The real one uses LiveKit (`livekit.ts`); the in-memory one records every
 *      command for tests. Services only see this interface, so swapping the video backend leaves the rules untouched.
 * @req 4P, 10
 */
import type { MediaSource } from "./rules";

/** [VI] Yêu cầu ký token vào phòng. / [EN] A room token request. */
export interface CallTokenRequest {
  roomName: string;
  identity: string;
  name: string;
  metadata: string;
  sources: readonly MediaSource[];
  ttlSeconds: number;
}

/** [VI] Một sự kiện webhook đã kiểm chữ ký. / [EN] A webhook event with a checked signature. */
export type CallWebhookEvent =
  | { kind: "joined" | "left"; id: string; roomName: string; userId: string; at: Date }
  | { kind: "room_finished"; id: string; roomName: string; at: Date }
  | { kind: "other"; id: string };

/** [VI] Cổng media. / [EN] The media port. */
export interface CallMedia {
  /** [VI] Địa chỉ trình duyệt nối tới. / [EN] The address browsers connect to. */
  readonly publicUrl: string;
  issueToken(request: CallTokenRequest): Promise<string>;
  endRoom(roomName: string): Promise<void>;
  /** [VI] Tắt mic đang phát của một người; false khi người đó không phát mic. / [EN] Mutes someone's mic; false if none. */
  muteMicrophone(roomName: string, identity: string): Promise<boolean>;
  setPublishSources(
    roomName: string,
    identity: string,
    sources: readonly MediaSource[],
  ): Promise<void>;
  sendData(roomName: string, topic: string, payload: unknown): Promise<void>;
  /** [VI] Kiểm chữ ký rồi đọc webhook; sai chữ ký thì null. / [EN] Verifies then reads a webhook; null when unsigned. */
  readWebhook(body: string, authorization: string | null): Promise<CallWebhookEvent | null>;
}

/** [VI] Một lệnh mà bản trong bộ nhớ đã nhận. / [EN] One command the in-memory media received. */
export type RecordedMediaCall =
  | { op: "token"; request: CallTokenRequest }
  | { op: "end"; roomName: string }
  | { op: "mute"; roomName: string; identity: string }
  | { op: "sources"; roomName: string; identity: string; sources: readonly MediaSource[] }
  | { op: "data"; roomName: string; topic: string; payload: unknown };

/** [VI] Cổng media trong bộ nhớ cho test. / [EN] In-memory media port for tests. */
export interface MemoryCallMedia extends CallMedia {
  readonly calls: RecordedMediaCall[];
  /** [VI] Webhook sẽ trả lần tới (chữ ký "ok"). / [EN] Webhook returned next (signature "ok"). */
  nextWebhook: CallWebhookEvent | null;
}

/**
 * [VI] Tạo cổng media trong bộ nhớ: token là chuỗi JSON của yêu cầu, webhook chỉ nhận chữ ký "ok".
 * [EN] Creates the in-memory media port: tokens are the request as JSON, webhooks only accept the signature "ok".
 * @req 4P
 */
export function createMemoryCallMedia(): MemoryCallMedia {
  const calls: RecordedMediaCall[] = [];
  const media: MemoryCallMedia = {
    publicUrl: "ws://media.test",
    calls,
    nextWebhook: null,
    issueToken: (request) => {
      calls.push({ op: "token", request });
      return Promise.resolve(JSON.stringify(request));
    },
    endRoom: (roomName) => {
      calls.push({ op: "end", roomName });
      return Promise.resolve();
    },
    muteMicrophone: (roomName, identity) => {
      calls.push({ op: "mute", roomName, identity });
      return Promise.resolve(true);
    },
    setPublishSources: (roomName, identity, sources) => {
      calls.push({ op: "sources", roomName, identity, sources });
      return Promise.resolve();
    },
    sendData: (roomName, topic, payload) => {
      calls.push({ op: "data", roomName, topic, payload });
      return Promise.resolve();
    },
    readWebhook: (_body, authorization) =>
      Promise.resolve(authorization === "ok" ? media.nextWebhook : null),
  };
  return media;
}
