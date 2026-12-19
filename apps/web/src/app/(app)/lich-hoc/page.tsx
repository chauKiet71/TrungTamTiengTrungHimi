/**
 * [VI] Trang thời khóa biểu (3E, G2-05) cho cả 4 vai trò, mỗi người chỉ thấy lịch của mình: Chủ TT và Giáo vụ thấy mọi
 *      lớp đang tuyển/đang học, lọc theo GV, lớp, phòng, có cảnh báo số buổi trùng GV/phòng và chú thích màu; GV thấy
 *      buổi mình dạy ("Lịch dạy"); HV thấy buổi của lớp mình học ("Lịch học"). Xem theo tuần hoặc tháng; bấm vào buổi
 *      để xem chi tiết (admin báo nghỉ, dời, xếp dạy bù ở đó).
 * [EN] The timetable page (3E, G2-05) for all 4 roles, each seeing only their own schedule: owners and staff see every
 *      recruiting/active class, filter by teacher, class and room, and get a clash warning and a colour legend;
 *      teachers see the sessions they teach ("Teaching schedule"); students see their classes' sessions. Week or month
 *      view; tap a session for details (admins cancel, move or schedule make-ups there).
 * @req 3E, 7, 10
 */
import { classesRuntime, timetable, type TimetableResult } from "@ttt/domain/classes";
import { NoticeBox, TONE_SOFT, buttonClass, cx, type CalendarEvent } from "@ttt/ui";
import { ClipboardCheck, Filter, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AutoSubmitSelect } from "@/components/class/auto-submit-select";
import { TimetableView } from "@/components/schedule/timetable-view";
import {
  entryLook,
  sessionHref,
  TIMETABLE_LEGEND,
  timetableHref,
  viewOfParam,
  vnClock,
  vnDay,
} from "@/lib/schedule-messages";
import { CONFIRM_PAGE } from "@/lib/attendance-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Lịch học" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const COPY = {
  admin: {
    title: "Thời khóa biểu",
    sub: "Lịch mọi lớp đang tuyển và đang học. Bấm vào buổi để báo nghỉ, dời giờ hoặc xếp dạy bù.",
    empty: "Không có buổi học nào trong khoảng này.",
    hint: "Lớp mới tạo sẽ tự có lịch theo ngày bắt đầu và lịch hằng tuần.",
  },
  teacher: {
    title: "Lịch dạy",
    sub: "Các buổi bạn dạy. Khi có thay đổi, Giáo vụ cập nhật ở đây.",
    empty: "Bạn không có buổi dạy nào trong khoảng này.",
    hint: "Khi Giáo vụ xếp bạn vào lớp, buổi dạy sẽ hiện ở đây.",
  },
  student: {
    title: "Lịch học",
    sub: "Các buổi của lớp bạn đang học. Buổi nghỉ và buổi học bù đều hiện ở đây.",
    empty: "Bạn không có buổi học nào trong khoảng này.",
    hint: "Khi trung tâm xếp bạn vào lớp, buổi học sẽ hiện ở đây.",
  },
} as const;

/**
 * [VI] Trang thời khóa biểu. / [EN] The timetable page.
 * @req 3E
 */
export default function TimetablePage(props: PageProps<"/lich-hoc">) {
  return (
    <Suspense fallback={<TimetableSkeleton />}>
      <TimetableScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên, tham số và lịch của người đang xem. / [EN] Reads the session, parameters and the viewer's timetable.
 * @req 3E, 7
 */
async function TimetableScreen({ searchParams }: PageProps<"/lich-hoc">) {
  const session = await requireSession();
  const query = await searchParams;
  const view = viewOfParam(first(query.xem));
  const result = await timetable(classesRuntime(), session, {
    view,
    ...optional("day", first(query.ngay)),
    ...optional("teacherId", first(query.gv)),
    ...optional("classId", first(query.lop)),
    ...optional("room", first(query.phong)),
  });
  const copy = COPY[result.scope];
  const filtered = Object.keys(result.filters).length > 0;
  const events = toEvents(result);

  return (
    <div className="rise mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl leading-tight">{copy.title}</h1>
          <p className="mt-2 max-w-2xl text-muted">{copy.sub}</p>
        </div>
        {result.scope === "admin" ? (
          <Link href={CONFIRM_PAGE} className={buttonClass({ variant: "secondary", size: "sm" })}>
            <ClipboardCheck className="size-4" aria-hidden />
            Xác nhận buổi dạy
          </Link>
        ) : null}
      </header>

      {result.scope === "admin" && result.clashCount > 0 ? (
        <NoticeBox
          tone="danger"
          title={`${String(result.clashCount)} buổi trùng lịch ${view === "week" ? "trong tuần này" : "trong khoảng đang xem"}.`}
        >
          Buổi có viền đỏ đang trùng GV hoặc trùng phòng với buổi khác. Bấm vào buổi để dời giờ hoặc
          đổi phòng.
        </NoticeBox>
      ) : null}

      {result.scope === "admin" && result.options ? (
        <FilterBar result={result} filtered={filtered} />
      ) : null}

      <section
        aria-label={copy.title}
        className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
      >
        <TimetableView
          query={{ view, day: result.day, ...result.filters }}
          today={result.today}
          events={events}
          emptyTitle={filtered ? "Không có buổi nào khớp bộ lọc." : copy.empty}
          emptyHint={filtered ? "Bỏ bớt bộ lọc hoặc xem tuần khác." : copy.hint}
        />
      </section>

      <ul aria-label="Chú thích màu" className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
        {TIMETABLE_LEGEND.filter((item) => result.scope === "admin" || item.tone !== "danger").map(
          (item) => (
            <li key={item.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cx("size-3 rounded-full", TONE_SOFT[item.tone])} />
              {item.label}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

/** [VI] Bỏ khóa có giá trị rỗng. / [EN] Drops keys with empty values. */
function optional<K extends string>(key: K, value: string | undefined) {
  return value ? ({ [key]: value } as Record<K, string>) : {};
}

/**
 * [VI] Đổi các buổi sang sự kiện của lịch: giờ Việt Nam, màu theo trạng thái, dòng phụ theo vai trò.
 * [EN] Turns sessions into calendar events: Vietnam time, tone by state, a role-specific detail line.
 */
function toEvents(result: TimetableResult): CalendarEvent[] {
  return result.entries.map((entry) => {
    const look = entryLook(entry);
    const place = entry.online ? "Trực tuyến" : `Phòng ${entry.room ?? "?"}`;
    const who =
      result.scope === "teacher"
        ? null
        : entry.teacherName
          ? `GV ${entry.teacherName}`
          : "Chưa có GV";
    return {
      id: entry.id,
      date: vnDay(entry.startsAt),
      start: vnClock(entry.startsAt),
      end: vnClock(entry.endsAt),
      title: entry.className,
      detail: [`Bài ${String(entry.lessonNo)}`, who, place].filter(Boolean).join(" · "),
      tone: look.tone,
      ...(look.note ? { note: look.note } : {}),
      struck: look.struck,
      href: sessionHref(entry.id),
    };
  });
}

/**
 * [VI] Bộ lọc của admin: GV, lớp, phòng. Ô chọn tự gửi; không có JavaScript thì bấm "Lọc".
 * [EN] Admin filters: teacher, class, room. Selects submit themselves; without JavaScript press "Filter".
 * @req 3E, 10
 */
function FilterBar({ result, filtered }: { result: TimetableResult; filtered: boolean }) {
  const options = result.options;
  if (!options) return null;
  const select = "min-h-11 w-full";
  return (
    <form
      action="/lich-hoc"
      className="grid gap-3 rounded-card border border-line bg-surface p-4 shadow-card sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
    >
      <input type="hidden" name="xem" value={result.view === "month" ? "thang" : "tuan"} />
      <input type="hidden" name="ngay" value={result.day} />
      <div className="space-y-1.5">
        <label htmlFor="loc-gv" className="block text-sm font-semibold">
          Giáo viên
        </label>
        <AutoSubmitSelect
          id="loc-gv"
          name="gv"
          defaultValue={result.filters.teacherId ?? ""}
          className={select}
        >
          <option value="">Tất cả GV</option>
          {options.teachers.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.fullName}
            </option>
          ))}
        </AutoSubmitSelect>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="loc-lop" className="block text-sm font-semibold">
          Lớp
        </label>
        <AutoSubmitSelect
          id="loc-lop"
          name="lop"
          defaultValue={result.filters.classId ?? ""}
          className={select}
        >
          <option value="">Tất cả lớp</option>
          {options.classes.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
        </AutoSubmitSelect>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="loc-phong" className="block text-sm font-semibold">
          Phòng
        </label>
        <AutoSubmitSelect
          id="loc-phong"
          name="phong"
          defaultValue={result.filters.room ?? ""}
          className={select}
        >
          <option value="">Tất cả phòng</option>
          {options.rooms.map((room) => (
            <option key={room} value={room}>
              {room}
            </option>
          ))}
        </AutoSubmitSelect>
      </div>
      <div className="flex gap-2">
        <noscript>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl border border-line px-4 font-semibold"
          >
            <Filter className="size-4" aria-hidden />
            Lọc
          </button>
        </noscript>
        {filtered ? (
          <Link
            href={timetableHref({ view: result.view, day: result.day })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-4" aria-hidden />
            Bỏ lọc
          </Link>
        ) : null}
      </div>
    </form>
  );
}

/** [VI] Khung chờ. / [EN] Loading skeleton. */
function TimetableSkeleton() {
  return (
    <div aria-hidden className="mx-auto max-w-6xl space-y-4 px-4 py-10 sm:px-6">
      <div className="skeleton h-9 w-56 rounded" />
      <div className="skeleton h-4 w-96 max-w-full rounded" />
      <div className="skeleton mt-6 h-96 rounded-card" />
    </div>
  );
}
