/**
 * [VI] Danh sách chờ ở trang lớp (mục Q, G2B-05): người chờ theo thứ tự vào trước (lead hoặc HV, mã, ngày vào), lớp có
 *      chỗ thì HV đang chờ có nút "Xếp vào lớp"; lead đang chờ có lối mở hồ sơ tuyển sinh để đăng ký học; ai cũng bỏ
 *      khỏi danh sách được.
 * [EN] The waiting list on the class page (section Q, G2B-05): people in arrival order (lead or student, code, date);
 *      when a seat is free waiting students get "Enrol"; waiting leads link to their enrolment record; anyone can be
 *      dropped from the list.
 * @req Q, 10
 */
"use client";
import { useKeptSubmit } from "@/components/kept-form";
import { admitWaitlistAction, leaveWaitlistAction, type WaitlistState } from "@/lib/lead-actions";
import { leadDay, leadHref, noticeForWaitlist } from "@/lib/lead-messages";
import { Avatar, Badge, Button, NoticeBox } from "@ttt/ui";
import { ChevronRight, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

/** [VI] Một người chờ. / [EN] One waiting person. */
export interface ClassWaitlistItem {
  id: string;
  kind: "lead" | "student";
  name: string;
  code: string;
  leadId: string | null;
  createdAt: Date;
}

/**
 * [VI] Danh sách chờ của lớp. / [EN] The class's waiting list.
 * @req Q
 */
export function ClassWaitlist({
  items,
  seatsLeft,
}: {
  items: ClassWaitlistItem[];
  seatsLeft: number;
}) {
  const [admitState, admit, admitting] = useActionState<WaitlistState, FormData>(
    admitWaitlistAction,
    { attempt: 0 },
  );
  const [leaveState, leave, leaving] = useActionState<WaitlistState, FormData>(
    leaveWaitlistAction,
    { attempt: 0 },
  );
  const onAdmit = useKeptSubmit(admit);
  const onLeave = useKeptSubmit(leave);
  const failure = admitState.failure ?? leaveState.failure;
  const notice = failure ? noticeForWaitlist(failure) : undefined;
  const done = admitState.done ?? leaveState.done;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {seatsLeft > 0
          ? `Lớp còn ${String(seatsLeft)} chỗ: xếp người chờ vào theo thứ tự.`
          : "Lớp đã đầy. Bạn được báo khi có chỗ trống."}
      </p>
      {notice ? <NoticeBox tone={notice.tone} title={notice.title} live /> : null}
      {done ? <NoticeBox tone="success" title={done} live /> : null}
      {items.length === 0 ? (
        <p className="rounded-ctl border border-dashed border-line px-4 py-3 text-sm text-muted">
          Chưa có ai chờ lớp này.
        </p>
      ) : (
        <ol className="divide-y divide-line rounded-ctl border border-line">
          {items.map((item, index) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <span className="w-6 text-center text-sm font-semibold text-muted tabular-nums">
                {index + 1}
              </span>
              <Avatar name={item.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{item.name}</p>
                <p className="text-xs text-muted">
                  <span className="font-mono">{item.code}</span> · chờ từ {leadDay(item.createdAt)}
                </p>
              </div>
              <Badge tone={item.kind === "lead" ? "brand" : "info"}>
                {item.kind === "lead" ? "Lead" : "Học viên"}
              </Badge>
              <div className="flex w-full gap-2 sm:w-auto">
                {item.kind === "student" && seatsLeft > 0 ? (
                  <form onSubmit={onAdmit} className="flex-1 sm:flex-none">
                    <input type="hidden" name="entryId" value={item.id} />
                    <Button
                      type="submit"
                      size="sm"
                      icon={UserPlus}
                      loading={admitting}
                      block
                      aria-label={`Xếp ${item.name} vào lớp`}
                    >
                      Xếp vào lớp
                    </Button>
                  </form>
                ) : null}
                {item.leadId ? (
                  <Link
                    href={`${leadHref(item.leadId)}#dang-ky`}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-ctl px-3 text-sm font-semibold text-brand hover:underline sm:flex-none"
                  >
                    Đăng ký học
                    <ChevronRight className="size-4" aria-hidden />
                  </Link>
                ) : null}
                <form onSubmit={onLeave} className="flex-1 sm:flex-none">
                  <input type="hidden" name="entryId" value={item.id} />
                  <Button
                    type="submit"
                    size="sm"
                    variant="ghost"
                    icon={X}
                    loading={leaving}
                    block
                    aria-label={`Bỏ ${item.name} khỏi danh sách chờ`}
                  >
                    Bỏ
                  </Button>
                </form>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
