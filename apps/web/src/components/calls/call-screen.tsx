/**
 * [VI] Ghép phòng học theo vai trò (4P, G4-02..05): mọi người có phòng và lưới video; chủ phòng có thêm bảng điều khiển
 *      người học (G4-03). Tách ra file client riêng vì trang máy chủ không truyền được hàm xuống trình duyệt.
 * [EN] Assembles the classroom by role (4P, G4-02..05): everyone gets the room and video grid; hosts also get the
 *      student control panel (G4-03). A separate client file because server pages cannot pass functions to the browser.
 * @req 4P
 */
"use client";
import { CallChat } from "./call-chat";
import { CallRoom } from "./call-room";
import { HostPanel } from "./host-panel";

/**
 * [VI] Phòng học theo vai trò: ai cũng có chat; chủ phòng có thêm bảng điều khiển HV. / [EN] The classroom by role:
 *      everyone gets the chat; hosts also get the student control panel.
 * @req 4P
 */
export function CallScreen({
  sessionId,
  title,
  role,
  screenShareUserIds,
}: {
  sessionId: string;
  title: string;
  role: "host" | "student";
  screenShareUserIds: readonly string[];
}) {
  return (
    <CallRoom
      sessionId={sessionId}
      title={title}
      hostPanel={
        role === "host"
          ? (room, version) => (
              <HostPanel
                room={room}
                version={version}
                sessionId={sessionId}
                initialShareUserIds={screenShareUserIds}
              />
            )
          : undefined
      }
      chat={(room) => <CallChat room={room} sessionId={sessionId} />}
    />
  );
}
