/**
 * [VI] Trang "Học bù" của Chủ TT và Giáo vụ (mục R, G2-20). Việc cần xem lại lên đầu (lượt bù có buổi đích vừa bị dời:
 *      "Giữ giờ mới" hoặc "Hủy học bù"). Sau đó: các lượt vắng chờ xếp bù, mỗi lượt kèm tối đa 5 buổi cùng bài ở lớp khác
 *      còn chỗ, bấm "Xếp vào buổi này" là xong (1 chạm). Cuối trang: các buổi bù đã xếp sắp diễn ra. Người khác 404.
 * [EN] The owners'/staff "Make-ups" page (section R, G2-20). Review items first (bookings whose target just moved: "Keep
 *      new time" or "Cancel make-up"). Then absences awaiting a make-up, each with up to 5 same-lesson sessions of other
 *      classes with free seats; one tap on "Book this session" does it. Last: upcoming booked make-ups. Anyone else 404.
 * @req R, 7, 10
 */
import {
  academicRuntime,
  makeupQueue,
  type MakeupBookingView,
  type MakeupQueueItem,
} from "@ttt/domain/academic";
import { Badge, buttonClass, NoticeBox, Section } from "@ttt/ui";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CalendarHeart,
  Scale,
  UserX,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  BookMakeupButton,
  CancelMakeupButton,
  KeepMakeupButton,
} from "@/components/makeups/makeup-controls";
import {
  ABSENCE_LABEL,
  ACADEMIC_POLICY_PAGE,
  allowanceLabel,
  MAKEUPS_DONE,
  seatsLabel,
} from "@/lib/makeup-messages";
import { longWhen, sessionHref, timeRange } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Học bù" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const when = (start: Date, end: Date) => `${longWhen(start)} · ${timeRange(start, end)}`;

/**
 * [VI] Trang học bù. / [EN] The make-up page.
 * @req R
 */
export default function MakeupsPage(props: PageProps<"/quan-tri/hoc-bu">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-48 rounded" />
          <div className="skeleton h-5 w-96 max-w-full rounded" />
          <div className="skeleton mt-6 h-64 rounded-card" />
          <div className="skeleton h-48 rounded-card" />
        </div>
      }
    >
      <MakeupsScreen {...props} />
    </Suspense>
  );
}

/** [VI] Một lượt vắng chờ xếp bù. / [EN] One absence awaiting a make-up. */
function AbsenceRow({ item }: { item: MakeupQueueItem }) {
  const out = item.used >= item.limit;
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{item.studentName}</span>
        <span className="text-sm text-muted">{item.studentCode}</span>
        <Badge tone={item.absence.status === "EXCUSED" ? "info" : "warning"}>
          {ABSENCE_LABEL[item.absence.status]}
        </Badge>
        <Badge tone={out ? "danger" : "neutral"}>{allowanceLabel(item.used, item.limit)}</Badge>
      </div>
      <p className="text-sm text-muted tabular-nums">
        Vắng: <span className="text-ink">{item.absence.className}</span> · Bài{" "}
        {item.absence.lessonNo} · {when(item.absence.startsAt, item.absence.endsAt)}
      </p>
      {out ? (
        <p className="text-sm text-muted">
          Đã dùng hết buổi bù theo quy định. Chủ trung tâm có thể đổi trong{" "}
          <Link href={ACADEMIC_POLICY_PAGE} className="font-semibold text-brand underline">
            Quy định học vụ
          </Link>
          .
        </p>
      ) : item.candidates.length === 0 ? (
        <p className="flex items-center gap-1.5 text-sm text-warning">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          Chưa có lớp nào cùng khóa học bài {item.absence.lessonNo} trong 60 ngày tới còn chỗ.
        </p>
      ) : (
        <ul
          className="grid gap-2 sm:grid-cols-2"
          aria-label={`Buổi có thể học bù cho ${item.studentName}`}
        >
          {item.candidates.map((candidate) => (
            <li
              key={candidate.id}
              className="flex flex-col gap-2 rounded-card border border-line bg-surface p-3"
            >
              <p className="flex items-center gap-1.5 text-sm">
                <ArrowRight className="size-4 shrink-0 text-success" aria-hidden />
                <span className="font-semibold text-ink">{candidate.className}</span>
                <span className="text-muted">· {seatsLabel(candidate.seatsLeft)}</span>
              </p>
              <p className="text-sm text-muted tabular-nums">
                {when(candidate.startsAt, candidate.endsAt)}
                {candidate.online ? " · Online" : candidate.room ? ` · ${candidate.room}` : ""}
              </p>
              <BookMakeupButton
                studentId={item.studentId}
                absentSessionId={item.absence.id}
                targetSessionId={candidate.id}
                label={`${item.studentName} vào ${candidate.className}, ${when(candidate.startsAt, candidate.endsAt)}`}
              />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** [VI] Một lượt bù đã xếp. / [EN] One booked make-up. */
function BookedRow({ row }: { row: MakeupBookingView }) {
  const label = `${row.studentName}, ${row.target.className} ${when(row.target.startsAt, row.target.endsAt)}`;
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{row.studentName}</span>
          <span className="text-sm text-muted">{row.studentCode}</span>
          {row.needsReview ? (
            <Badge tone="warning" icon={AlertTriangle}>
              Buổi vừa đổi giờ
            </Badge>
          ) : null}
        </p>
        <p className="text-sm text-muted tabular-nums">
          Bù bài {row.absence.lessonNo} ({row.absence.className}) →{" "}
          <Link
            href={sessionHref(row.target.id)}
            className="font-semibold text-ink underline-offset-2 hover:underline"
          >
            {row.target.className}, {when(row.target.startsAt, row.target.endsAt)}
          </Link>
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2 md:justify-end">
        {row.needsReview ? <KeepMakeupButton bookingId={row.id} label={label} /> : null}
        <CancelMakeupButton bookingId={row.id} label={label} />
      </div>
    </li>
  );
}

/**
 * [VI] Đọc hàng chờ học bù (404 với người không phải admin). / [EN] Reads the make-up queue (404 for non-admins).
 * @req R, 7
 */
async function MakeupsScreen({ searchParams }: PageProps<"/quan-tri/hoc-bu">) {
  const session = await requireSession();
  const query = await searchParams;
  const queue = await makeupQueue(academicRuntime(), session);
  if (!queue) notFound();
  const doneKey = first(query.xong);
  const done = doneKey ? MAKEUPS_DONE[doneKey] : undefined;
  const review = queue.booked.filter((row) => row.needsReview);
  const upcoming = queue.booked.filter((row) => !row.needsReview);
  const policy = queue.policy;

  return (
    <div className="rise mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl leading-tight">Học bù</h1>
          <p className="mt-1 max-w-2xl text-muted">
            Học viên vắng {policy.makeupForUnexcused ? "(có phép hoặc không phép)" : "có phép"} được
            học bù buổi cùng bài ở lớp khác cùng khóa, tối đa {policy.makeupMaxPerCourse} buổi mỗi
            lớp. Học viên thấy buổi bù trong lịch học và được điểm danh ở lớp đó.
          </p>
        </div>
        <Link href={ACADEMIC_POLICY_PAGE} className={buttonClass({ variant: "ghost" })}>
          <Scale className="size-4" aria-hidden />
          Quy định học vụ
        </Link>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      {review.length > 0 ? (
        <div data-testid="makeup-review">
          <Section
            title="Cần xem lại"
            icon={AlertTriangle}
            count={review.length}
            empty={{ title: "", hint: "" }}
          >
            <p className="mb-4 text-sm text-muted">
              Buổi học bù đã đổi giờ. Giữ giờ mới nếu học viên vẫn học được, hoặc hủy để xếp buổi
              khác.
            </p>
            <ul className="divide-y divide-line">
              {review.map((row) => (
                <BookedRow key={row.id} row={row} />
              ))}
            </ul>
          </Section>
        </div>
      ) : null}

      <div data-testid="makeup-queue">
        <Section
          title="Chờ xếp học bù"
          icon={UserX}
          count={queue.items.length}
          state={queue.items.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Không có buổi vắng nào chờ học bù",
            hint: "Buổi vắng có phép trong 60 ngày gần nhất sẽ hiện ở đây sau khi giáo viên điểm danh.",
            illustration: "done",
          }}
        >
          <ul className="divide-y divide-line">
            {queue.items.map((item) => (
              <AbsenceRow key={`${item.studentId}:${item.absence.id}`} item={item} />
            ))}
          </ul>
        </Section>
      </div>

      <div data-testid="makeup-booked">
        <Section
          title="Buổi học bù sắp tới"
          icon={CalendarHeart}
          count={upcoming.length}
          state={upcoming.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Chưa có buổi học bù nào",
            hint: "Buổi đã xếp sẽ hiện ở đây cho tới khi diễn ra.",
            illustration: "calendar",
          }}
        >
          <ul className="divide-y divide-line">
            {upcoming.map((row) => (
              <BookedRow key={row.id} row={row} />
            ))}
          </ul>
        </Section>
      </div>

      <p className="flex items-start gap-2 text-sm text-muted">
        <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Buổi học bù bị báo nghỉ thì tự hủy và học viên được trả quyền bù; bị dời giờ thì hiện ở
          mục “Cần xem lại”.
        </span>
      </p>
    </div>
  );
}
