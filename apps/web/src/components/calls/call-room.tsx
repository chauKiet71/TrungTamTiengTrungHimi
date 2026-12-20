/**
 * [VI] Phòng học trực tuyến trong trình duyệt (4P, 10, G4-01..03): xin vé ở máy chủ, nối LiveKit, bật camera và mic
 *      (HV bật camera mặc định), phát video có simulcast để người mạng yếu nhận bản nhỏ. Mỗi người xem tối đa 9 ô video;
 *      ô còn lại chỉ hiện avatar và không tải hình. Thanh dưới có Mic, Camera, Chia sẻ màn hình (khi được phép) và Rời
 *      phòng. Phòng bị đóng (hết giờ, GV kết thúc) thì báo và dẫn về trang buổi.
 * [EN] The online classroom in the browser (4P, 10, G4-01..03): asks the server for a ticket, connects to LiveKit, turns
 *      on camera and mic (students start with the camera on), publishes simulcast so weak connections receive the small
 *      layer. Each viewer gets at most 9 video tiles; the rest show an avatar and download no video. The bottom bar has
 *      Mic, Camera, Share screen (when allowed) and Leave. A closed room (time is up, the teacher ended it) says so and
 *      links back to the session.
 * @req 4P, 10
 */
"use client";
import { Button, NoticeBox, cx, initialsOf } from "@ttt/ui";
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type Participant,
  type RemoteTrackPublication,
} from "livekit-client";
import { Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { joinCallAction } from "@/lib/call-actions";
import { noticeForCallFailure, type CallFailureReason } from "@/lib/call-messages";
import { MAX_VIDEO_TILES, orderTiles, videoIdentities } from "@/lib/call-tiles";
import { sessionHref } from "@/lib/schedule-messages";

/** [VI] Giai đoạn của phòng. / [EN] Room phase. */
type Phase =
  | { kind: "joining" }
  | { kind: "connected" }
  | { kind: "failed"; reason: CallFailureReason }
  | { kind: "left" }
  | { kind: "closed" };

/** [VI] Nguồn "chia sẻ màn hình" trong quyền LiveKit (TrackSource.SCREEN_SHARE). / [EN] LiveKit's screen-share source. */
const SCREEN_SHARE_SOURCE = 3;

const isHost = (participant: Participant): boolean => {
  try {
    return (JSON.parse(participant.metadata ?? "{}") as { role?: string }).role === "host";
  } catch {
    return false;
  }
};

/** [VI] Quyền chia sẻ màn hình hiện tại của mình. / [EN] Whether I may share my screen right now. */
const canShareScreen = (room: Room): boolean => {
  const sources = room.localParticipant.permissions?.canPublishSources ?? [];
  return sources.length === 0 || sources.includes(SCREEN_SHARE_SOURCE);
};

/** [VI] Mọi người trong phòng, mình trước. / [EN] Everyone in the room, me first. */
const everyone = (room: Room): Participant[] => [
  room.localParticipant,
  ...room.remoteParticipants.values(),
];

/**
 * [VI] Bật/tắt nhận video theo danh sách 9 ô; âm thanh và màn hình chia sẻ luôn nhận.
 * [EN] Subscribes video for the 9 tiles; audio and shared screens always.
 */
function applySubscriptions(room: Room, withVideo: ReadonlySet<string>) {
  for (const participant of room.remoteParticipants.values()) {
    for (const publication of participant.trackPublications.values()) {
      const remote = publication as RemoteTrackPublication;
      const want =
        remote.kind === Track.Kind.Audio ||
        remote.source === Track.Source.ScreenShare ||
        withVideo.has(participant.identity);
      if (remote.isSubscribed !== want) remote.setSubscribed(want);
    }
  }
}

/**
 * [VI] Phòng học trực tuyến. `hostPanel` là phần thêm cho chủ phòng (G4-03), `chat` là khung chat (G4-05).
 * [EN] The online classroom. `hostPanel` adds host controls (G4-03), `chat` is the chat box (G4-05).
 * @req 4P, 10
 */
export function CallRoom({
  sessionId,
  title,
  hostPanel,
  chat,
}: {
  sessionId: string;
  title: string;
  hostPanel?: (room: Room, version: number) => ReactNode;
  chat?: (room: Room) => ReactNode;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "joining" });
  const [version, setVersion] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const next = new Room({
      adaptiveStream: true,
      dynacast: true,
      publishDefaults: {
        simulcast: true,
        videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
      },
      videoCaptureDefaults: { resolution: VideoPresets.h540.resolution },
    });
    const events = [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackPublished,
      RoomEvent.TrackUnpublished,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ActiveSpeakersChanged,
      RoomEvent.ParticipantPermissionsChanged,
      RoomEvent.ParticipantMetadataChanged,
    ] as const;
    for (const event of events) next.on(event, bump);
    next.on(RoomEvent.Disconnected, () => {
      if (!cancelled) {
        setPhase((current) => (current.kind === "left" ? current : { kind: "closed" }));
      }
    });

    void (async () => {
      const reply = await joinCallAction(sessionId);
      if (cancelled) return;
      if (!reply.ok) {
        setPhase({ kind: "failed", reason: reply.reason });
        return;
      }
      try {
        await next.connect(reply.url, reply.token, { autoSubscribe: false });
      } catch {
        if (!cancelled) setPhase({ kind: "failed", reason: "unavailable" });
        return;
      }
      if (cancelled) {
        await next.disconnect();
        return;
      }
      setRoom(next);
      setPhase({ kind: "connected" });
      try {
        await next.localParticipant.enableCameraAndMicrophone();
      } catch {
        setMediaError(true);
      }
      bump();
    })();

    return () => {
      cancelled = true;
      for (const event of events) next.off(event, bump);
      void next.disconnect();
    };
  }, [sessionId, bump]);

  const connected = phase.kind === "connected" && room !== null;
  const people = useMemo(() => {
    if (!connected) return [];
    return everyone(room).map((participant) => {
      return {
        participant,
        identity: participant.identity,
        isLocal: participant === room.localParticipant,
        isHost: isHost(participant),
        sharingScreen: participant.isScreenShareEnabled,
        lastSpokeAt: participant.lastSpokeAt?.getTime() ?? 0,
        joinOrder: participant.joinedAt?.getTime() ?? 0,
        version,
      };
    });
  }, [room, connected, version]);
  const withVideo = useMemo(() => videoIdentities(people), [people]);

  useEffect(() => {
    if (room && connected) applySubscriptions(room, withVideo);
  }, [room, connected, withVideo]);

  // [VI] Bị thu quyền chia sẻ khi đang chia sẻ: tự dừng (máy chủ cũng chặn phát lại).
  // [EN] Sharing revoked mid-share: stop it here too (the server refuses to republish anyway).
  useEffect(() => {
    if (!room || !connected) return;
    const local = room.localParticipant;
    if (local.isScreenShareEnabled && !canShareScreen(room)) {
      void local.setScreenShareEnabled(false).then(bump, bump);
    }
  }, [room, connected, version, bump]);

  if (!connected) return <RoomState phase={phase} sessionId={sessionId} />;

  const local = room.localParticipant;
  const ordered = orderTiles(people);
  const leave = () => {
    setPhase({ kind: "left" });
    void room.disconnect();
  };
  const toggle = (work: Promise<unknown>) => {
    void work.then(bump, () => {
      setMediaError(true);
      bump();
    });
  };

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-heading text-2xl">{title}</h1>
          <p className="text-sm text-muted" aria-live="polite">
            {people.length} người trong phòng
            {people.length > MAX_VIDEO_TILES ? ` · hiện hình ${String(MAX_VIDEO_TILES)} người` : ""}
          </p>
        </div>
        {mediaError ? (
          <NoticeBox tone="warning" title="Chưa bật được camera hoặc micro">
            Kiểm tra trình duyệt đã cho phép dùng camera và micro, rồi bấm nút Camera hoặc Mic bên
            dưới.
          </NoticeBox>
        ) : null}
        <ul aria-label="Người trong phòng" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {ordered.map((person) => (
            <Tile
              key={person.identity}
              participant={person.participant}
              isLocal={person.isLocal}
              host={person.isHost}
              showVideo={withVideo.has(person.identity)}
              version={version}
            />
          ))}
        </ul>
        <AudioSink room={room} version={version} />
        <div
          role="toolbar"
          aria-label="Điều khiển cuộc gọi"
          className="sticky bottom-2 flex flex-wrap justify-center gap-2 rounded-card border border-line bg-surface p-3 shadow-card"
        >
          <Button
            variant={local.isMicrophoneEnabled ? "secondary" : "danger"}
            aria-pressed={local.isMicrophoneEnabled}
            onClick={() => toggle(local.setMicrophoneEnabled(!local.isMicrophoneEnabled))}
          >
            {local.isMicrophoneEnabled ? (
              <Mic className="size-4" aria-hidden />
            ) : (
              <MicOff className="size-4" aria-hidden />
            )}
            {local.isMicrophoneEnabled ? "Tắt mic" : "Bật mic"}
          </Button>
          <Button
            variant={local.isCameraEnabled ? "secondary" : "danger"}
            aria-pressed={local.isCameraEnabled}
            onClick={() => toggle(local.setCameraEnabled(!local.isCameraEnabled))}
          >
            {local.isCameraEnabled ? (
              <Video className="size-4" aria-hidden />
            ) : (
              <VideoOff className="size-4" aria-hidden />
            )}
            {local.isCameraEnabled ? "Tắt camera" : "Bật camera"}
          </Button>
          {canShareScreen(room) ? (
            <Button
              variant="secondary"
              aria-pressed={local.isScreenShareEnabled}
              onClick={() => toggle(local.setScreenShareEnabled(!local.isScreenShareEnabled))}
            >
              <MonitorUp className="size-4" aria-hidden />
              {local.isScreenShareEnabled ? "Dừng chia sẻ" : "Chia sẻ màn hình"}
            </Button>
          ) : null}
          <Button variant="danger" onClick={leave}>
            <PhoneOff className="size-4" aria-hidden />
            Rời phòng
          </Button>
        </div>
      </div>
      {hostPanel || chat ? (
        <aside className="w-full space-y-4 lg:w-80">
          {hostPanel ? hostPanel(room, version) : null}
          {chat ? chat(room) : null}
        </aside>
      ) : null}
    </div>
  );
}

/** [VI] Màn hình khi chưa vào, vào lỗi, đã rời, phòng đã đóng. / [EN] Joining, failed, left and closed screens. */
function RoomState({ phase, sessionId }: { phase: Phase; sessionId: string }) {
  const back = (
    <Link href={sessionHref(sessionId)} className="font-semibold text-brand hover:underline">
      Về trang buổi học
    </Link>
  );
  if (phase.kind === "joining" || phase.kind === "connected") {
    return (
      <p role="status" className="py-10 text-center text-muted">
        Đang vào phòng học…
      </p>
    );
  }
  if (phase.kind === "failed") {
    const now = new Date();
    const notice = noticeForCallFailure(phase.reason, { opensAt: now, closesAt: now });
    return (
      <NoticeBox tone={notice.tone} title={notice.title} live>
        <p>{notice.body}</p>
        {back}
      </NoticeBox>
    );
  }
  return (
    <NoticeBox
      tone="info"
      title={phase.kind === "left" ? "Bạn đã rời phòng học." : "Phòng học đã đóng."}
      live
    >
      {back}
    </NoticeBox>
  );
}

/** [VI] Một ô người trong phòng. / [EN] One person's tile. */
function Tile({
  participant,
  isLocal,
  host,
  showVideo,
  version,
}: {
  participant: Participant;
  isLocal: boolean;
  host: boolean;
  showVideo: boolean;
  version: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const screen = participant.getTrackPublication(Track.Source.ScreenShare);
  const camera = participant.getTrackPublication(Track.Source.Camera);
  const sharing = Boolean(screen?.track);
  const publication = sharing ? screen : showVideo ? camera : undefined;
  const track = publication && !publication.isMuted ? publication.track : undefined;

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !track) return;
    track.attach(element);
    return () => {
      track.detach(element);
    };
  }, [track, version]);

  const name = participant.name || "Người dự";
  return (
    <li
      className={cx(
        "relative aspect-video overflow-hidden rounded-card border bg-ink/90",
        participant.isSpeaking ? "border-brand ring-2 ring-brand" : "border-line",
      )}
      data-video={track ? "on" : "off"}
    >
      {track ? (
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={cx(
            "size-full",
            sharing ? "object-contain" : "object-cover",
            isLocal && !sharing && "-scale-x-100",
          )}
        />
      ) : (
        <div className="flex size-full items-center justify-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-surface-2 font-heading text-xl text-ink">
            {initialsOf(name)}
          </span>
        </div>
      )}
      <p className="absolute inset-x-1 bottom-1 flex items-center gap-1 truncate rounded bg-ink/70 px-2 py-0.5 text-xs text-white">
        {participant.isMicrophoneEnabled ? null : (
          <MicOff className="size-3 shrink-0" aria-label="Mic tắt" />
        )}
        <span className="truncate">
          {name}
          {isLocal ? " (bạn)" : ""}
          {host ? " · GV" : ""}
        </span>
      </p>
    </li>
  );
}

/** [VI] Phát âm thanh của mọi người (ẩn). / [EN] Plays everyone's audio (hidden). */
function AudioSink({ room, version }: { room: Room; version: number }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = holder.current;
    if (!box) return;
    const elements: HTMLMediaElement[] = [];
    for (const participant of room.remoteParticipants.values()) {
      for (const publication of participant.audioTrackPublications.values()) {
        const track = publication.track;
        if (!track) continue;
        const element = track.attach();
        box.appendChild(element);
        elements.push(element);
      }
    }
    return () => {
      for (const element of elements) element.remove();
    };
  }, [room, version]);
  return <div ref={holder} hidden />;
}
