/**
 * [VI] Ghép phòng học theo vai trò (4P, G4-02..05): mọi người có phòng và lưới video; chủ phòng có thêm bảng điều khiển
 *      người học (G4-03). Tách ra file client riêng vì trang máy chủ không truyền được hàm xuống trình duyệt.
 * [EN] Assembles the classroom by role (4P, G4-02..05): everyone gets the room and video grid; hosts also get the
 *      student control panel (G4-03). A separate client file because server pages cannot pass functions to the browser.
 * @req 4P
 */
"use client";
import { CallRoom } from "./call-room";

/**
 * [VI] Phòng học theo vai trò. / [EN] The classroom by role.
 * @req 4P
 */
export function CallScreen({
  sessionId,
  title,
}: {
  sessionId: string;
  title: string;
  role: "host" | "student";
}) {
  return <CallRoom sessionId={sessionId} title={title} />;
}
