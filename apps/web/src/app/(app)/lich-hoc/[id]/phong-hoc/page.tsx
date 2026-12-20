/**
 * [VI] Trang phòng học trực tuyến của một buổi (4P, G4-02). Chỉ thành viên của buổi (admin, GV của lớp, HV trong lớp, HV
 *      học bù đúng buổi) mở được; người khác nhận 404. Vào được hay không (khung giờ, phòng đã mở) do máy chủ quyết lúc
 *      cấp vé trong trang.
 * [EN] A session's online classroom page (4P, G4-02). Only the session's members (admins, the class teacher, class
 *      students, that session's make-up students) can open it; anyone else gets a 404. Whether they may enter (window,
 *      room open) is decided by the server when the page asks for a ticket.
 * @req 4P, 5, 7
 */
import { callPanel, callsRuntime } from "@ttt/domain/calls";
import { classesRuntime, sessionDetail } from "@ttt/domain/classes";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CallScreen } from "@/components/calls/call-screen";
import { sessionHref, shortWhen, timeRange } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Phòng học trực tuyến" };

/**
 * [VI] Trang phòng học. / [EN] The classroom page.
 * @req 4P
 */
export default function CallRoomPage(props: PageProps<"/lich-hoc/[id]/phong-hoc">) {
  return (
    <Suspense
      fallback={
        <p role="status" className="py-10 text-center text-muted">
          Đang mở phòng học…
        </p>
      }
    >
      <RoomScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Kiểm người xem có liên quan tới buổi rồi dựng phòng. / [EN] Checks the viewer belongs to the session, then
 *      renders the room.
 * @req 4P, 7
 */
async function RoomScreen({ params }: PageProps<"/lich-hoc/[id]/phong-hoc">) {
  const session = await requireSession();
  const { id } = await params;
  const [panel, detail] = await Promise.all([
    callPanel(callsRuntime(), session, id).catch(() => null),
    sessionDetail(classesRuntime(), session, id),
  ]);
  if (!panel || !detail.ok) notFound();
  const { className, lessonNo, startsAt, endsAt } = detail.detail;
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
      <Link
        href={sessionHref(id)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {className} · Bài {lessonNo} · {shortWhen(startsAt)} {timeRange(startsAt, endsAt)}
      </Link>
      <CallScreen
        sessionId={id}
        title={`${className} · Bài ${String(lessonNo)}`}
        role={panel.role}
        screenShareUserIds={panel.screenShareUserIds}
      />
    </div>
  );
}
