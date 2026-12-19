/**
 * [VI] Phần lịch của trang thời khóa biểu (3E, G2-05): nút đổi Tuần/Tháng, lịch tuần (7 cột trên máy tính, danh sách theo
 *      ngày trên điện thoại) hoặc lịch tháng (chạm ngày để xem buổi). Đổi tuần/tháng thì đổi đường dẫn (`?xem=&ngay=`)
 *      để nút Quay lại và chia sẻ link vẫn đúng; bộ lọc của admin được giữ nguyên.
 * [EN] The calendar part of the timetable page (3E, G2-05): the Week/Month switch, the week calendar (7 columns on
 *      desktop, a per-day list on phones) or the month calendar (tap a day to see its sessions). Changing week/month
 *      changes the URL (`?xem=&ngay=`) so Back and shared links stay right; admin filters are kept.
 * @req 3E, 10
 */
"use client";
import { MonthCalendar, Segmented, WeekCalendar, type CalendarEvent } from "@ttt/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { timetableHref, type TimetableQuery, type TimetableViewKey } from "@/lib/schedule-messages";

const VIEWS = [
  { value: "week", label: "Tuần" },
  { value: "month", label: "Tháng" },
] as const;

/**
 * [VI] Lịch tuần/tháng có điều hướng bằng đường dẫn. / [EN] Week/month calendar navigated through the URL.
 * @req 3E
 */
export function TimetableView({
  query,
  today,
  events,
  emptyTitle,
  emptyHint,
}: {
  query: TimetableQuery & { day: string };
  today: string;
  events: readonly CalendarEvent[];
  emptyTitle: string;
  emptyHint: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const month = query.day.slice(0, 7);
  const [selected, setSelected] = useState(today.startsWith(month) ? today : query.day);
  const go = (next: Partial<TimetableQuery>) => {
    startTransition(() => {
      router.push(timetableHref({ ...query, ...next }), { scroll: false });
    });
  };

  return (
    <div className="space-y-4" aria-busy={pending}>
      <Segmented<TimetableViewKey>
        label="Xem theo"
        value={query.view}
        options={VIEWS}
        onChange={(view) => go({ view })}
      />
      <div className={pending ? "opacity-60 transition-opacity" : "transition-opacity"}>
        {query.view === "week" ? (
          <WeekCalendar
            weekOf={query.day}
            today={today}
            events={events}
            empty={{ title: emptyTitle, hint: emptyHint, illustration: "calendar" }}
            onWeekChange={(day) => go({ day })}
            linkComponent={Link}
          />
        ) : (
          <MonthCalendar
            month={month}
            today={today}
            events={events}
            selected={selected}
            onSelect={setSelected}
            onMonthChange={(next) => {
              setSelected(today.startsWith(next) ? today : `${next}-01`);
              go({ day: `${next}-01` });
            }}
            linkComponent={Link}
          />
        )}
      </div>
    </div>
  );
}
