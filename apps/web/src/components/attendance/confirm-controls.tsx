/**
 * [VI] Nút xác nhận buổi dạy (3F, G2-06) cho Chủ TT và Giáo vụ: "Xác nhận buổi dạy" trên trang điểm danh, "Bỏ xác nhận"
 *      (hỏi lại trước vì buổi sẽ ra khỏi lương), và danh sách chọn nhiều buổi để xác nhận một lần trên trang "Xác nhận
 *      buổi dạy". Buổi GV chưa điểm danh không chọn được và hiện "GV chưa điểm danh"; điểm danh muộn hiện "trễ 3 giờ".
 * [EN] Session confirmation controls (3F, G2-06) for owners and staff: "Confirm session" on the attendance page,
 *      "Unconfirm" (asks first, since the session leaves payroll), and a multi-select list on the "Confirm sessions"
 *      page. Sessions without attendance cannot be picked and say "Teacher has not taken attendance"; late attendance
 *      says "3 hours late".
 * @req 3F, 3J, 10
 */
"use client";
import { Button, ConfirmDialog, NoticeBox, cx } from "@ttt/ui";
import { ArrowRight, BadgeCheck, CheckCheck, Undo2, Users, Video } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  confirmSessionsAction,
  unconfirmSessionAction,
  type AttendanceFormState,
} from "@/lib/attendance-actions";
import { attendanceHref, lateLabel, noticeForAttendanceFailure } from "@/lib/attendance-messages";
import { shortWhen, timeRange } from "@/lib/schedule-messages";

/** [VI] Lời báo lỗi chung. / [EN] Shared failure notice. */
function Failure({ state }: { state: AttendanceFormState }) {
  if (!state.failure) return null;
  const notice = noticeForAttendanceFailure(state.failure);
  return (
    <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Nút "Xác nhận buổi dạy" trên trang điểm danh. / [EN] The "Confirm session" button on the attendance page.
 * @req 3F
 */
export function ConfirmSheetButton({ sessionId }: { sessionId: string }) {
  const [state, formAction, pending] = useActionState<AttendanceFormState, FormData>(
    confirmSessionsAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="from" value="sheet" />
      <Failure state={state} />
      <Button type="submit" variant="dark" icon={BadgeCheck} loading={pending}>
        Xác nhận buổi dạy
      </Button>
    </form>
  );
}

/**
 * [VI] Nút "Bỏ xác nhận" kèm hộp hỏi lại. / [EN] The "Unconfirm" button with a confirmation dialog.
 * @req 3F, 3J
 */
export function UnconfirmButton({ sessionId }: { sessionId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<AttendanceFormState, FormData>(
    unconfirmSessionAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  return (
    <div className="space-y-3">
      <Failure state={state} />
      <Button type="button" variant="secondary" icon={Undo2} onClick={() => setOpen(true)}>
        Bỏ xác nhận
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Bỏ xác nhận buổi này?"
        consequence="Buổi sẽ không được tính vào lương GV cho tới khi xác nhận lại. GV sửa được điểm danh trong lúc này."
        confirmLabel="Bỏ xác nhận"
        danger
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("sessionId", sessionId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/** [VI] Một buổi trên danh sách xác nhận (ngày giờ dạng chuỗi ISO). / [EN] One queue row (ISO date strings). */
export interface QueueItem {
  sessionId: string;
  className: string;
  lessonNo: number;
  makeup: boolean;
  startsAt: string;
  endsAt: string;
  online: boolean;
  room: string | null;
  teacherName: string | null;
  taken: boolean;
  attended: number;
  total: number;
  lateMinutes: number | null;
  confirmedAt: string | null;
}

/** [VI] Dòng chữ phụ của một buổi. / [EN] A row's secondary line. */
function rowMeta(item: QueueItem): string {
  const starts = new Date(item.startsAt);
  const place = item.online ? "Trực tuyến" : `Phòng ${item.room ?? "?"}`;
  return `${shortWhen(starts)} · ${timeRange(starts, new Date(item.endsAt))} · ${place} · GV ${item.teacherName ?? "chưa có"}`;
}

/** [VI] Nội dung một dòng (dùng chung hai tab). / [EN] One row's body (shared by both tabs). */
function RowBody({ item }: { item: QueueItem }) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 font-semibold">
          {item.className}
          <span className="text-sm font-normal text-muted">
            · Bài {item.lessonNo}
            {item.makeup ? " · dạy bù" : ""}
          </span>
          {item.online ? <Video className="size-4 text-muted" aria-label="Trực tuyến" /> : null}
        </span>
        <span className="block text-sm text-muted">{rowMeta(item)}</span>
        {!item.taken ? (
          <span className="mt-0.5 block text-sm font-semibold text-danger">GV chưa điểm danh</span>
        ) : item.lateMinutes !== null ? (
          <span className="mt-0.5 block text-sm font-semibold text-warning">
            Điểm danh {lateLabel(item.lateMinutes)}
          </span>
        ) : null}
      </span>
      <span className="flex items-center gap-1 text-sm tabular-nums" title="Có mặt / sĩ số">
        <Users className="size-4 text-muted" aria-hidden />
        {item.taken ? `${String(item.attended)}/${String(item.total)}` : "—"}
        <span className="sr-only"> có mặt</span>
      </span>
      <Link
        href={attendanceHref(item.sessionId)}
        className="inline-flex min-h-11 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-brand hover:underline"
      >
        Xem điểm danh
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </>
  );
}

/**
 * [VI] Danh sách chờ xác nhận: chọn nhiều buổi (mặc định chọn sẵn mọi buổi đủ điều kiện) rồi bấm "Xác nhận N buổi".
 * [EN] The pending list: pick several sessions (every eligible one is pre-selected) then press "Confirm N sessions".
 * @req 3F, 3J
 */
export function PendingQueue({ items }: { items: readonly QueueItem[] }) {
  const eligible = items.filter((item) => item.taken).map((item) => item.sessionId);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(eligible));
  const [state, formAction, pending] = useActionState<AttendanceFormState, FormData>(
    confirmSessionsAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allPicked = eligible.length > 0 && eligible.every((id) => picked.has(id));

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Failure state={state} />
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-(--primary)"
            checked={allPicked}
            disabled={eligible.length === 0}
            onChange={() => setPicked(allPicked ? new Set() : new Set(eligible))}
          />
          Chọn tất cả buổi đã điểm danh
        </label>
        <Button
          type="submit"
          variant="dark"
          icon={CheckCheck}
          className="ml-auto"
          loading={pending}
          disabled={picked.size === 0}
        >
          Xác nhận {picked.size} buổi
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {items.map((item) => {
          const checked = picked.has(item.sessionId);
          return (
            <li
              key={item.sessionId}
              className={cx(
                "flex flex-wrap items-center gap-3 px-4 py-3 transition-colors duration-150",
                checked ? "bg-surface-2/70" : "",
              )}
            >
              <input
                type="checkbox"
                name="sessionId"
                value={item.sessionId}
                aria-label={`Chọn ${item.className} bài ${String(item.lessonNo)}`}
                className="size-5 shrink-0 accent-(--primary)"
                disabled={!item.taken}
                checked={checked}
                onChange={() => toggle(item.sessionId)}
              />
              <RowBody item={item} />
            </li>
          );
        })}
      </ul>
    </form>
  );
}

/**
 * [VI] Danh sách buổi đã xác nhận (chỉ xem). / [EN] The confirmed list (read only).
 * @req 3F
 */
export function ConfirmedQueue({ items }: { items: readonly QueueItem[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.sessionId} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <BadgeCheck className="size-5 shrink-0 text-success" aria-label="Đã xác nhận" />
          <RowBody item={item} />
        </li>
      ))}
    </ul>
  );
}
