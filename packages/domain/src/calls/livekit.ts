/**
 * [VI] Cổng media thật dùng LiveKit tự host (G4-01..05). Token chỉ cho vào đúng một phòng, chỉ phát các nguồn được
 *      phép, không cho tự gửi dữ liệu (chat trong phòng phải đi qua máy chủ để qua bộ lọc liên lạc, G4-05) và không cho
 *      tự sửa thông tin của mình. Tắt mic, đổi quyền, đóng phòng, gửi tin đều gọi API phòng bằng khóa máy chủ.
 * [EN] The real media port on self-hosted LiveKit (G4-01..05). Tokens admit one room only, publish only the allowed
 *      sources, never let clients send data themselves (in-room chat must pass the server's contact filter, G4-05) and
 *      never let them edit their own details. Muting, permission changes, closing rooms and messages all use the room
 *      API with the server key.
 * @req 4P, 6.1, 10
 */
import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
  TrackType,
  WebhookReceiver,
} from "livekit-server-sdk";
import type { CallMedia, CallWebhookEvent } from "./media";
import type { MediaSource } from "./rules";

/** [VI] Cấu hình LiveKit. / [EN] LiveKit settings. */
export interface LiveKitConfig {
  /** [VI] API máy chủ, ví dụ http://livekit:7880. / [EN] Server API, e.g. http://livekit:7880. */
  url: string;
  /** [VI] Địa chỉ trình duyệt nối (ws:// hoặc wss://). / [EN] Browser address (ws:// or wss://). */
  publicUrl: string;
  apiKey: string;
  apiSecret: string;
}

const SOURCE: Record<MediaSource, TrackSource> = {
  camera: TrackSource.CAMERA,
  microphone: TrackSource.MICROPHONE,
  screen_share: TrackSource.SCREEN_SHARE,
  screen_share_audio: TrackSource.SCREEN_SHARE_AUDIO,
};

const isMissingRoom = (error: unknown): boolean =>
  error instanceof Error && /not.?found|does not exist|404/i.test(error.message);

/**
 * [VI] Tạo cổng media LiveKit. / [EN] Creates the LiveKit media port.
 * @req 4P
 */
export function createLiveKitMedia(config: LiveKitConfig): CallMedia {
  const rooms = new RoomServiceClient(config.url, config.apiKey, config.apiSecret);
  const receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
  return {
    publicUrl: config.publicUrl,
    async issueToken(request) {
      const token = new AccessToken(config.apiKey, config.apiSecret, {
        identity: request.identity,
        name: request.name,
        metadata: request.metadata,
        ttl: request.ttlSeconds,
      });
      token.addGrant({
        roomJoin: true,
        room: request.roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        canUpdateOwnMetadata: false,
        canPublishSources: request.sources.map((source) => SOURCE[source]),
      });
      return token.toJwt();
    },
    async endRoom(roomName) {
      try {
        await rooms.deleteRoom(roomName);
      } catch (error) {
        // [VI] Phòng chưa ai vào thì LiveKit chưa tạo: coi như đã đóng. / [EN] A room nobody joined does not exist yet.
        if (!isMissingRoom(error)) throw error;
      }
    },
    async muteMicrophone(roomName, identity) {
      const participant = await rooms.getParticipant(roomName, identity).catch(() => null);
      const mic = participant?.tracks.find(
        (track) => track.source === TrackSource.MICROPHONE && track.type === TrackType.AUDIO,
      );
      if (!mic) return false;
      await rooms.mutePublishedTrack(roomName, identity, mic.sid, true);
      return true;
    },
    async setPublishSources(roomName, identity, sources) {
      try {
        await rooms.updateParticipant(roomName, identity, {
          permission: {
            canSubscribe: true,
            canPublish: true,
            canPublishData: false,
            canUpdateMetadata: false,
            canPublishSources: sources.map((source) => SOURCE[source]),
          },
        });
      } catch (error) {
        // [VI] Người đó đang không ở trong phòng: quyền mới có hiệu lực ở token lần vào sau.
        // [EN] The person is not in the room: the new right applies to their next token.
        if (!isMissingRoom(error)) throw error;
      }
    },
    async sendData(roomName, topic, payload) {
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      await rooms.sendData(roomName, bytes, DataPacket_Kind.RELIABLE, { topic });
    },
    async readWebhook(body, authorization): Promise<CallWebhookEvent | null> {
      if (!authorization) return null;
      const event = await receiver.receive(body, authorization).catch(() => null);
      if (!event) return null;
      const at = new Date(Number(event.createdAt) * 1000);
      const roomName = event.room?.name ?? "";
      if (event.event === "participant_joined" || event.event === "participant_left") {
        const userId = event.participant?.identity ?? "";
        return {
          kind: event.event === "participant_joined" ? "joined" : "left",
          id: event.id,
          roomName,
          userId,
          at,
        };
      }
      if (event.event === "room_finished")
        return { kind: "room_finished", id: event.id, roomName, at };
      return { kind: "other", id: event.id };
    },
  };
}
