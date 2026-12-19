/**
 * [VI] Lịch tuần và lịch tháng (mục 2A.3). Lịch tuần: trên máy tính là 7 cột, trên điện thoại là danh sách theo ngày
 *      (chỉ ngày có buổi và hôm nay), hôm nay luôn được đánh dấu. Lịch tháng: lưới ngày có chấm báo số buổi, chạm một
 *      ngày để xem danh sách buổi của ngày đó. Ngày là chuỗi "YYYY-MM-DD" giờ Việt Nam. Đủ 4 trạng thái.
 * [EN] Week and month calendars (section 2A.3). Week: 7 columns on desktop, a per-day list on phones (only days with
 *      sessions plus today), today always marked. Month: a day grid with dots for the session count; tap a day to see
 *      its sessions. Days are "YYYY-MM-DD" strings in Vietnam time. All 4 states.
 * @req 10
 * @see implementation-plan 2A.3
 */
"use client";
import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { useState, type ComponentType, type ReactNode } from "react";
import {
  addDays,
  addMonths,
  groupByDay,
  longDay,
  monthGrid,
  monthLabel,
  shortDay,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  weekDays,
  weekdayIndex,
} from "./logic/calendar";
import { StateView, type EmptyCopy, type ErrorCopy, type ViewState } from "./surface";
import { cx, TONE_SOFT, type Tone } from "./styles";

/** [VI] Một buổi/sự kiện trên lịch. / [EN] One session/event on the calendar. */
export interface CalendarEvent {
  id: string;
  date: string;
  start: string;
  end?: string;
  title: string;
  detail?: string;
  tone?: Tone;
  href?: string;
  /** [VI] Nhãn nhỏ theo sắc thái, ví dụ "Trùng GV". / [EN] A small tone-coloured label, e.g. "Teacher clash". */
  note?: string;
  /** [VI] Gạch tên và làm mờ (buổi đã nghỉ). / [EN] Strikes the title and dims the card (cancelled session). */
  struck?: boolean;
}

type LinkLike = ComponentType<{ href: string; className?: string; children: ReactNode }>;

const EVENT_TONE: Readonly<Record<Tone, string>> = {
  neutral: "border-l-line",
  brand: "border-l-brand",
  success: "border-l-success",
  warning: "border-l-warning",
  danger: "border-l-danger",
  info: "border-l-info",
};

/** [VI] Link thường khi nơi dùng không truyền `linkComponent`. / [EN] Plain link when no `linkComponent` is passed. */
const PlainAnchor: LinkLike = (props) => <a {...props} />;

const NAV_BUTTON =
  "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-ctl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-2";

/**
 * [VI] Thẻ một buổi: giờ, tên, chi tiết; có `href` thì bấm được. / [EN] One session card: time, title, detail;
 *      clickable when it has an `href`.
 */
function EventCard({ event, linkComponent }: { event: CalendarEvent; linkComponent?: LinkLike }) {
  const body = (
    <>
      <p className="flex items-center gap-1 text-xs font-semibold text-muted tabular-nums">
        <Clock3 className="size-3.5" aria-hidden />
        {event.start}
        {event.end ? `–${event.end}` : ""}
      </p>
      <p className={cx("mt-0.5 text-sm font-semibold text-ink", event.struck && "line-through")}>
        {event.title}
      </p>
      {event.detail ? <p className="text-xs text-muted">{event.detail}</p> : null}
      {event.note ? (
        <p
          className={cx(
            "mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold",
            TONE_SOFT[event.tone ?? "brand"],
          )}
        >
          {event.note}
        </p>
      ) : null}
    </>
  );
  const className = cx(
    "block rounded-ctl border border-line border-l-4 bg-surface px-3 py-2",
    EVENT_TONE[event.tone ?? "brand"],
    event.struck && "opacity-75",
    event.href && "transition-colors hover:bg-surface-2",
  );
  if (!event.href) return <div className={className}>{body}</div>;
  const Anchor = linkComponent ?? PlainAnchor;
  return (
    <Anchor href={event.href} className={className}>
      {body}
    </Anchor>
  );
}

/**
 * [VI] Lịch tuần. `onWeekChange` (nếu có) bật nút tuần trước/sau và "Hôm nay".
 * [EN] Week calendar. `onWeekChange` (when given) enables previous/next week and "Today".
 * @req 10
 */
export function WeekCalendar({
  weekOf,
  today,
  events,
  state = "ready",
  empty,
  error,
  onWeekChange,
  linkComponent,
}: {
  weekOf: string;
  today: string;
  events: readonly CalendarEvent[];
  state?: ViewState;
  empty: EmptyCopy;
  error?: ErrorCopy;
  onWeekChange?: (day: string) => void;
  linkComponent?: LinkLike;
}) {
  const days = weekDays(weekOf);
  const first = days[0] ?? weekOf;
  const lastDay = days[6] ?? weekOf;
  const byDay = groupByDay(events);
  const hasAny = days.some((day) => (byDay.get(day)?.length ?? 0) > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-lg tabular-nums">
          {shortDay(first)} – {shortDay(lastDay)}/{lastDay.slice(0, 4)}
        </h3>
        {onWeekChange ? (
          <div className="flex gap-1.5">
            <button
              type="button"
              className={NAV_BUTTON}
              aria-label="Tuần trước"
              onClick={() => {
                onWeekChange(addDays(first, -7));
              }}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              className={NAV_BUTTON}
              onClick={() => {
                onWeekChange(today);
              }}
            >
              Hôm nay
            </button>
            <button
              type="button"
              className={NAV_BUTTON}
              aria-label="Tuần sau"
              onClick={() => {
                onWeekChange(addDays(first, 7));
              }}
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      <StateView state={state === "ready" && !hasAny ? "empty" : state} empty={empty} error={error}>
        {/* [VI] Máy tính: 7 cột. / [EN] Desktop: 7 columns. */}
        <div className="hidden grid-cols-7 gap-2 lg:grid">
          {days.map((day, index) => {
            const isToday = day === today;
            return (
              <section
                key={day}
                aria-label={longDay(day)}
                className={cx(
                  "min-h-40 rounded-ctl p-2",
                  isToday ? "bg-brand-soft/60" : "bg-surface-2/60",
                )}
              >
                <h4
                  className={cx(
                    "mb-2 text-center text-xs font-semibold",
                    isToday ? "text-brand" : "text-muted",
                  )}
                >
                  {WEEKDAY_SHORT[index]} <span className="tabular-nums">{shortDay(day)}</span>
                  {isToday ? <span className="sr-only"> (hôm nay)</span> : null}
                </h4>
                <div className="space-y-2">
                  {(byDay.get(day) ?? []).map((event) => (
                    <EventCard key={event.id} event={event} linkComponent={linkComponent} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* [VI] Điện thoại: danh sách theo ngày. / [EN] Phones: a per-day list. */}
        <div className="space-y-4 lg:hidden">
          {days
            .filter((day) => day === today || (byDay.get(day)?.length ?? 0) > 0)
            .map((day) => {
              const list = byDay.get(day) ?? [];
              return (
                <section key={day} aria-label={longDay(day)}>
                  <h4
                    className={cx(
                      "mb-2 text-sm font-semibold",
                      day === today ? "text-brand" : "text-ink",
                    )}
                  >
                    {WEEKDAY_LONG[weekdayIndex(day)]},{" "}
                    <span className="tabular-nums">{shortDay(day)}</span>
                    {day === today ? " · Hôm nay" : ""}
                  </h4>
                  {list.length > 0 ? (
                    <div className="space-y-2">
                      {list.map((event) => (
                        <EventCard key={event.id} event={event} linkComponent={linkComponent} />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted">Không có buổi nào.</p>
                  )}
                </section>
              );
            })}
        </div>
      </StateView>
    </div>
  );
}

/**
 * [VI] Lịch tháng. Không truyền `selected`/`onSelect` thì lịch tự nhớ ngày đang chọn (mặc định hôm nay).
 * [EN] Month calendar. Without `selected`/`onSelect` the calendar keeps its own chosen day (today by default).
 * @req 10
 */
export function MonthCalendar({
  month,
  today,
  events,
  state = "ready",
  error,
  selected,
  onSelect,
  onMonthChange,
  linkComponent,
}: {
  month: string;
  today: string;
  events: readonly CalendarEvent[];
  state?: ViewState;
  error?: ErrorCopy;
  selected?: string;
  onSelect?: (day: string) => void;
  onMonthChange?: (month: string) => void;
  linkComponent?: LinkLike;
}) {
  const [localSelected, setLocalSelected] = useState(today);
  const chosen = selected ?? localSelected;
  const choose = (day: string) => {
    if (onSelect) onSelect(day);
    else setLocalSelected(day);
  };
  const byDay = groupByDay(events);
  const chosenEvents = byDay.get(chosen) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-heading text-lg">{monthLabel(month)}</h3>
        {onMonthChange ? (
          <div className="flex gap-1.5">
            <button
              type="button"
              className={NAV_BUTTON}
              aria-label="Tháng trước"
              onClick={() => {
                onMonthChange(addMonths(month, -1));
              }}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              className={NAV_BUTTON}
              aria-label="Tháng sau"
              onClick={() => {
                onMonthChange(addMonths(month, 1));
              }}
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      <StateView state={state === "empty" ? "ready" : state} empty={{ title: "" }} error={error}>
        <table className="w-full table-fixed border-separate border-spacing-1 text-center">
          <caption className="sr-only">{monthLabel(month)}</caption>
          <thead>
            <tr>
              {WEEKDAY_SHORT.map((label, index) => (
                <th key={label} scope="col" className="pb-1 text-xs font-semibold text-muted">
                  <abbr title={WEEKDAY_LONG[index]} className="no-underline">
                    {label}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(month).map((week) => (
              <tr key={week[0]?.day}>
                {week.map(({ day, inMonth }) => {
                  const count = byDay.get(day)?.length ?? 0;
                  const isChosen = day === chosen;
                  return (
                    <td key={day} className="p-0">
                      <button
                        type="button"
                        aria-pressed={isChosen}
                        aria-label={`${longDay(day)}${count > 0 ? `, ${String(count)} buổi` : ""}${day === today ? ", hôm nay" : ""}`}
                        onClick={() => {
                          choose(day);
                        }}
                        className={cx(
                          "flex min-h-11 w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-ctl text-sm tabular-nums transition-colors",
                          isChosen
                            ? "bg-primary text-primary-fg"
                            : day === today
                              ? "bg-brand-soft font-semibold text-brand"
                              : inMonth
                                ? "text-ink hover:bg-surface-2"
                                : "text-muted/60 hover:bg-surface-2",
                        )}
                      >
                        {Number(day.slice(8, 10))}
                        <span aria-hidden className="flex h-1.5 gap-0.5">
                          {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                            <span
                              key={i}
                              className={cx(
                                "size-1.5 rounded-full",
                                isChosen ? "bg-primary-fg" : "bg-brand",
                              )}
                            />
                          ))}
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <section aria-live="polite" className="space-y-2">
          <h4 className="text-sm font-semibold text-ink">
            {longDay(chosen)}
            <span className="font-normal text-muted">
              {" "}
              · {chosenEvents.length > 0 ? `${String(chosenEvents.length)} buổi` : "không có buổi"}
            </span>
          </h4>
          {chosenEvents.map((event) => (
            <EventCard key={event.id} event={event} linkComponent={linkComponent} />
          ))}
        </section>
      </StateView>
    </div>
  );
}
