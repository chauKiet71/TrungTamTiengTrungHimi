/**
 * [VI] Thẻ "Học trực tuyến" trên trang buổi (4P, G4-02): GV/admin thấy nút Mở phòng học trong ngày của buổi, mọi thành viên
 *      thấy nút Vào phòng học khi phòng đang mở, chủ phòng có nút Kết thúc và được nhắc khi quá giờ. Khác ngày hay ngày nghỉ thì hiện một
 *      dòng giải thích. Chỉ hiện chữ, mọi quyết định do máy chủ tính sẵn trong `CallPanel`.
 * [EN] The "Online class" card on the session page (4P, G4-02): teachers/admins get Open the room on the session's day,
 *      every member gets Join while it is open, hosts get End and a reminder past the end time. On another day or a day off a line explains why.
 *      Display only: every decision comes precomputed in `CallPanel`.
 * @req 4P, 7
 */
import type { CallPanel } from "@ttt/domain/calls";
import { Badge, Button, buttonClass } from "@ttt/ui";
import { PhoneOff, Video } from "lucide-react";
import Link from "next/link";
import { endCallAction } from "@/lib/call-actions";
import { callBlockLine, callRoomHref } from "@/lib/call-messages";
import { timeRange } from "@/lib/schedule-messages";
import { OpenCallForm } from "./open-call-form";

/**
 * [VI] Thẻ học trực tuyến. / [EN] The online class card.
 * @req 4P
 */
export function CallCard({ panel }: { panel: CallPanel }) {
  const line = panel.block
    ? callBlockLine(panel.block)
    : panel.roomOpen
      ? panel.overtime
        ? "Đã hết giờ học, phòng vẫn đang mở. Dạy xong thì bấm Kết thúc buổi học."
        : "Phòng học đang mở."
      : panel.role === "host"
        ? "Mở phòng để HV vào học."
        : callBlockLine("not_open");
  return (
    <section
      aria-label="Học trực tuyến"
      className="space-y-3 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Video className="size-5 text-muted" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            Học trực tuyến
            {panel.roomOpen ? <Badge tone="success">Đang mở</Badge> : null}
          </p>
          <p className="text-sm text-muted">
            {line} Giờ học{" "}
            <span className="tabular-nums">{timeRange(panel.startsAt, panel.endsAt)}</span>.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        {panel.canJoin ? (
          <Link
            href={callRoomHref(panel.sessionId)}
            className={buttonClass({ variant: "primary" })}
          >
            <Video className="size-4" aria-hidden />
            Vào phòng học
          </Link>
        ) : null}
        {panel.canOpen ? <OpenCallForm sessionId={panel.sessionId} /> : null}
        {panel.canEnd ? (
          <form action={endCallAction}>
            <input type="hidden" name="sessionId" value={panel.sessionId} />
            <Button type="submit" variant="secondary">
              <PhoneOff className="size-4" aria-hidden />
              Kết thúc buổi học
            </Button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
