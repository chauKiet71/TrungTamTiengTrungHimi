/**
 * [VI] Bảng điều khiển của chủ phòng (4P, G4-03): danh sách HV đang trong phòng, mỗi người có nút Tắt mic (khi đang bật)
 *      và Cho/Thu quyền chia sẻ màn hình. Mọi thao tác đi qua server action để kiểm quyền và ghi audit; bảng chỉ giữ danh
 *      sách quyền chia sẻ máy chủ trả về. Có nút Kết thúc buổi học cho cả lớp.
 * [EN] The host's control panel (4P, G4-03): students in the room, each with Mute (while their mic is on) and
 *      Allow/Revoke screen sharing. Every action goes through a server action that checks rights and audits; the panel
 *      only keeps the share list the server returns. Has an End class button for everyone.
 * @req 4P, 7
 */
"use client";
import { Button, Card } from "@ttt/ui";
import type { Participant, Room } from "livekit-client";
import { MicOff, MonitorUp, MonitorX, PhoneOff } from "lucide-react";
import { useState, useTransition } from "react";
import { endCallAction, muteStudentAction, screenShareAction } from "@/lib/call-actions";
import { callBlockLine } from "@/lib/call-messages";

const NO_WINDOW = { opensAt: new Date(0), closesAt: new Date(0) };

/** [VI] Người trong phòng có phải chủ phòng không. / [EN] Whether a participant is a host. */
/** [VI] Tên hiện của một người, kể cả khi trống. / [EN] A participant's display name, even when blank. */
const nameOf = (participant: Participant): string => participant.name || "Học viên";

const isHost = (participant: Participant): boolean => {
  try {
    return (JSON.parse(participant.metadata ?? "{}") as { role?: string }).role === "host";
  } catch {
    return false;
  }
};

/**
 * [VI] Bảng điều khiển của chủ phòng. `version` đổi mỗi khi phòng có sự kiện để vẽ lại.
 * [EN] The host control panel. `version` changes on every room event to re-render.
 * @req 4P, 7
 */
export function HostPanel({
  room,
  version,
  sessionId,
  initialShareUserIds,
}: {
  room: Room;
  version: number;
  sessionId: string;
  initialShareUserIds: readonly string[];
}) {
  const [shareUserIds, setShareUserIds] = useState<readonly string[]>(initialShareUserIds);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const students = [...room.remoteParticipants.values()].filter((person) => !isHost(person));

  const run = (key: string, work: () => Promise<void>) => {
    setBusy(key);
    startTransition(async () => {
      await work();
      setBusy(null);
    });
  };

  const mute = (person: Participant) => {
    run(`mute:${person.identity}`, async () => {
      const reply = await muteStudentAction(sessionId, person.identity);
      if (!reply.ok) setMessage(callBlockLine(reply.reason, NO_WINDOW));
      else setMessage(reply.muted ? `Đã tắt mic của ${nameOf(person)}.` : "");
    });
  };

  const share = (person: Participant, allowed: boolean) => {
    run(`share:${person.identity}`, async () => {
      const reply = await screenShareAction(sessionId, person.identity, allowed);
      if (!reply.ok) {
        setMessage(callBlockLine(reply.reason, NO_WINDOW));
        return;
      }
      setShareUserIds(reply.screenShareUserIds ?? []);
      const name = nameOf(person);
      setMessage(
        allowed ? `${name} đã được chia sẻ màn hình.` : `Đã thu quyền chia sẻ của ${name}.`,
      );
    });
  };

  return (
    <Card className="space-y-3" data-version={version}>
      <h2 className="font-heading text-lg">Học viên trong phòng</h2>
      <p className="text-sm text-muted" role="status" aria-live="polite">
        {message || `${String(students.length)} học viên đang trong phòng.`}
      </p>
      {students.length > 0 ? (
        <ul className="divide-y divide-line">
          {students.map((person) => {
            const name = nameOf(person);
            const allowed = shareUserIds.includes(person.identity);
            return (
              <li key={person.identity} className="space-y-2 py-2">
                <p className="truncate font-semibold">{name}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={MicOff}
                    disabled={!person.isMicrophoneEnabled}
                    loading={busy === `mute:${person.identity}`}
                    aria-label={`Tắt mic của ${name}`}
                    onClick={() => mute(person)}
                  >
                    {person.isMicrophoneEnabled ? "Tắt mic" : "Mic đang tắt"}
                  </Button>
                  <Button
                    size="sm"
                    variant={allowed ? "danger-soft" : "secondary"}
                    icon={allowed ? MonitorX : MonitorUp}
                    aria-pressed={allowed}
                    loading={busy === `share:${person.identity}`}
                    aria-label={
                      allowed ? `Thu quyền chia sẻ của ${name}` : `Cho ${name} chia sẻ màn hình`
                    }
                    onClick={() => share(person, !allowed)}
                  >
                    {allowed ? "Thu quyền chia sẻ" : "Cho chia sẻ"}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <form action={endCallAction}>
        <input type="hidden" name="sessionId" value={sessionId} />
        <Button type="submit" variant="danger" icon={PhoneOff} block>
          Kết thúc buổi học
        </Button>
      </form>
    </Card>
  );
}
