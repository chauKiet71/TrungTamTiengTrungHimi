/**
 * [VI] Trang "Ngày nghỉ" của Chủ TT và Giáo vụ (mục S, G2-19). Việc gấp lên đầu: "Buổi học rơi vào ngày nghỉ" với giờ
 *      đề xuất "nối cuối khóa" và nút "Dời theo đề xuất" (1 chạm) hoặc "Sửa giờ" mở trang buổi học. Sau đó: ngày nghỉ
 *      của năm (đổi năm bằng nút), gợi ý lễ cố định và âm lịch chờ xác nhận, form thêm ngày nghỉ riêng. Người khác 404.
 * [EN] The owners'/staff "Days off" page (section S, G2-19). Urgent work first: "Sessions on days off" with the
 *      "append to the end" suggestion and a one-tap "Move as suggested" or "Edit time" opening the session page. Then:
 *      the year's days off (switch years with chips), fixed and lunar suggestions awaiting confirmation, and the form
 *      for custom days off. Anyone else gets a 404.
 * @req S, 7, 10
 */
import { classesRuntime, classNamesById } from "@ttt/domain/classes";
import { holidayYear, holidaysRuntime } from "@ttt/domain/holidays";
import { holidayImpacts, scheduleRuntime, type HolidayImpact } from "@ttt/domain/schedule";
import { Badge, buttonClass, NoticeBox, Section } from "@ttt/ui";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarClock,
  CalendarOff,
  CalendarPlus,
  Sparkles,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  AddHolidayForm,
  ConfirmSuggestionButton,
  MoveForHolidayButton,
  RemoveHolidayButton,
} from "@/components/holidays/holiday-controls";
import { FilterChips } from "@/components/list-controls";
import {
  daysUntilLabel,
  HOLIDAY_KIND_LABEL,
  holidayDayLabel,
  holidaysHref,
  HOLIDAYS_DONE,
  impactSummary,
  yearOfParam,
} from "@/lib/holiday-messages";
import { longWhen, sessionHref, timeRange } from "@/lib/schedule-messages";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Ngày nghỉ" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** [VI] Hôm nay theo giờ VN, "YYYY-MM-DD". / [EN] Today in Vietnam time, "YYYY-MM-DD". */
const vnTodayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/**
 * [VI] Trang ngày nghỉ. / [EN] The days off page.
 * @req S
 */
export default function HolidaysPage(props: PageProps<"/quan-tri/ngay-nghi">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-9 w-56 rounded" />
          <div className="skeleton h-5 w-96 max-w-full rounded" />
          <div className="skeleton mt-6 h-48 rounded-card" />
          <div className="skeleton h-72 rounded-card" />
        </div>
      }
    >
      <HolidaysScreen {...props} />
    </Suspense>
  );
}

/** [VI] Một buổi bị ảnh hưởng trên danh sách. / [EN] One affected session row. */
function ImpactRow({
  impact,
  className,
  year,
}: {
  impact: HolidayImpact;
  className: string;
  year: number;
}) {
  const { session, holiday, suggestion } = impact;
  const when = `${longWhen(session.startsAt)} · ${timeRange(session.startsAt, session.endsAt)}`;
  const suggested = suggestion
    ? `${holidayDayLabel(suggestion.date)} · ${clock(suggestion.start)}–${clock(suggestion.start + suggestion.duration)}`
    : null;
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0 space-y-1.5">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">{className}</span>
          <span className="text-sm text-muted">Bài {session.lessonNo}</span>
          <Badge tone="warning" icon={CalendarOff}>
            {holiday.name}
          </Badge>
        </p>
        <p className="text-sm text-muted tabular-nums">
          <span className="line-through decoration-danger/60">{when}</span>
        </p>
        <p className="flex items-center gap-1.5 text-sm tabular-nums">
          <ArrowRight className="size-4 shrink-0 text-success" aria-hidden />
          {suggested ? (
            <span>
              Đề xuất: <span className="font-semibold text-ink">{suggested}</span>
            </span>
          ) : (
            <span className="text-warning">Chưa tìm được giờ trống, hãy chọn giờ bằng tay.</span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2 md:justify-end">
        {suggestion ? (
          <MoveForHolidayButton
            sessionId={session.id}
            year={year}
            label={`${className}, ${when}`}
          />
        ) : null}
        <Link href={sessionHref(session.id)} className={buttonClass({ variant: "ghost" })}>
          Sửa giờ
        </Link>
      </div>
    </li>
  );
}

/**
 * [VI] Đọc năm, ngày nghỉ, gợi ý và buổi bị ảnh hưởng (404 với người không phải admin).
 * [EN] Reads the year, days off, suggestions and affected sessions (404 for non-admins).
 * @req S, 7
 */
async function HolidaysScreen({ searchParams }: PageProps<"/quan-tri/ngay-nghi">) {
  const session = await requireSession();
  const query = await searchParams;
  const today = vnTodayIso();
  const thisYear = Number(today.slice(0, 4));
  const year = yearOfParam(first(query.nam), thisYear);
  const [view, impacts] = await Promise.all([
    holidayYear(holidaysRuntime(), session, year),
    holidayImpacts(scheduleRuntime(), session),
  ]);
  if (!view || !impacts) notFound();
  const names = await classNamesById(
    classesRuntime().db,
    impacts.map((item) => item.session.classId),
  );
  const doneKey = first(query.xong);
  const done = doneKey ? HOLIDAYS_DONE[doneKey] : undefined;
  const isOwner = session.user.roles.includes("OWNER");

  return (
    <div className="rise mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <h1 className="font-heading text-3xl leading-tight">Ngày nghỉ</h1>
        <p className="mt-1 max-w-2xl text-muted">
          Ngày nghỉ lễ và ngày nghỉ riêng của trung tâm. Buổi học rơi vào ngày nghỉ được đề xuất dời
          nối vào cuối khóa, đúng thứ và giờ học của lớp, không trùng GV hay phòng.
        </p>
      </div>

      {done ? <NoticeBox tone="success" title={done} live /> : null}

      <div data-testid="holiday-impacts">
        <Section
          title="Buổi học rơi vào ngày nghỉ"
          icon={CalendarClock}
          count={impacts.length}
          state={impacts.length === 0 ? "empty" : "ready"}
          empty={{
            title: "Không có buổi nào cần dời",
            hint: impactSummary(0),
            illustration: "done",
          }}
        >
          <p className="mb-4 text-sm text-muted">{impactSummary(impacts.length)}</p>
          <ul className="divide-y divide-line">
            {impacts.map((impact) => (
              <ImpactRow
                key={impact.session.id}
                impact={impact}
                className={names.get(impact.session.classId) ?? "Lớp học"}
                year={year}
              />
            ))}
          </ul>
        </Section>
      </div>

      <FilterChips
        label="Năm"
        options={[thisYear, thisYear + 1].map((value) => ({
          label: `Năm ${String(value)}`,
          href: holidaysHref(value),
          active: value === year,
        }))}
      />

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div data-testid="holiday-list">
          <Section
            title={`Ngày nghỉ năm ${String(year)}`}
            icon={CalendarOff}
            count={view.holidays.length}
            state={view.holidays.length === 0 ? "empty" : "ready"}
            empty={{
              title: "Chưa có ngày nghỉ nào",
              hint: "Xác nhận các ngày lễ gợi ý hoặc thêm ngày nghỉ riêng.",
              illustration: "calendar",
            }}
          >
            <ul className="divide-y divide-line">
              {view.holidays.map((holiday) => (
                <li
                  key={holiday.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{holiday.name}</p>
                    <p className="text-sm text-muted tabular-nums">
                      {holidayDayLabel(holiday.day)} · {daysUntilLabel(holiday.day, today)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={holiday.kind === "CUSTOM" ? "brand" : "info"}>
                      {HOLIDAY_KIND_LABEL[holiday.kind]}
                    </Badge>
                    {holiday.past ? null : (
                      <RemoveHolidayButton
                        holidayId={holiday.id}
                        label={`${holiday.name} (${holidayDayLabel(holiday.day)})`}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <div data-testid="holiday-suggestions">
          <Section
            title="Gợi ý chờ xác nhận"
            icon={Sparkles}
            count={view.suggestions.length}
            state={view.suggestions.length === 0 ? "empty" : "ready"}
            empty={{
              title: "Đã xác nhận hết",
              hint: `Các ngày lễ của năm ${String(year)} đều đã có trong danh sách.`,
              illustration: "done",
            }}
          >
            <p className="mb-3 text-sm text-muted">
              Tết Nguyên đán và Giỗ Tổ Hùng Vương được tính sẵn theo âm lịch. Kiểm tra rồi bấm “Xác
              nhận”.
            </p>
            <ul className="divide-y divide-line">
              {view.suggestions.map((item) => (
                <li
                  key={item.day}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{item.name}</p>
                    <p className="text-sm text-muted tabular-nums">
                      {holidayDayLabel(item.day)} · {HOLIDAY_KIND_LABEL[item.kind]}
                    </p>
                  </div>
                  <ConfirmSuggestionButton day={item.day} name={item.name} />
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>

      <Section title="Thêm ngày nghỉ riêng" icon={CalendarPlus} empty={{ title: "", hint: "" }}>
        <AddHolidayForm minDay={today} />
      </Section>

      <p className="flex items-start gap-2 text-sm text-muted">
        <CalendarCheck2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Hạn học phí rơi vào ngày nghỉ được lùi sang ngày làm việc kế tiếp khi quy tắc đang bật.
          {isOwner ? (
            <>
              {" "}
              <Link href="/quan-tri/hoc-phi/cai-dat" className="font-semibold text-brand underline">
                Đổi trong Cài đặt học phí
              </Link>
              .
            </>
          ) : (
            " Chủ trung tâm bật hoặc tắt quy tắc này."
          )}
        </span>
      </p>
    </div>
  );
}
