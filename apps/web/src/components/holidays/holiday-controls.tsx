/**
 * [VI] Các form và nút của trang "Ngày nghỉ" (mục S, G2-19), chỉ Chủ TT và Giáo vụ thấy: thêm ngày nghỉ riêng (chọn
 *      ngày + tên), "Xác nhận" một ngày gợi ý, "Xóa" ngày nghỉ (hỏi lại, nói rõ buổi đã dời giữ nguyên), "Dời theo đề
 *      xuất" một buổi rơi vào ngày nghỉ (trùng GV/phòng thì hiện danh sách và nút "Vẫn dời dù trùng"). Máy chủ kiểm lại
 *      mọi điều kiện.
 * [EN] Forms and buttons of the "Days off" page (section S, G2-19), owners and staff only: add a custom day off (date +
 *      name), "Confirm" a suggested day, "Remove" a day off (asks again, saying moved sessions stay), "Move as
 *      suggested" for a session on a day off (clashes show a list and a "Move anyway" button). The server re-checks
 *      everything.
 * @req S, 10
 */
"use client";
import { Button, ConfirmDialog, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { CalendarCheck2, CalendarClock, CalendarPlus, Trash2 } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { AcceptClashesButton, ClashList } from "@/components/schedule/clash-list";
import {
  addHolidayAction,
  confirmSuggestionAction,
  moveForHolidayAction,
  removeHolidayAction,
  type HolidayFormState,
  type HolidayMoveState,
} from "@/lib/holiday-actions";
import { noticeForHolidayFailure } from "@/lib/holiday-messages";
import { noticeForScheduleFailure } from "@/lib/schedule-messages";

/** [VI] Lời báo lỗi của form ngày nghỉ. / [EN] Day-off form failure notice. */
function HolidayFailureNotice({ state }: { state: HolidayFormState }) {
  if (!state.failure || state.failure === "invalid") return null;
  const notice = noticeForHolidayFailure(state.failure);
  return (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Form thêm ngày nghỉ riêng. `minDay` là hôm nay ("YYYY-MM-DD"). / [EN] The custom day-off form; `minDay` is today.
 * @req S
 */
export function AddHolidayForm({ minDay }: { minDay: string }) {
  const [state, formAction, pending] = useActionState<HolidayFormState, FormData>(
    addHolidayAction,
    {
      attempt: 0,
    },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [day, setDay] = useState("");
  const [name, setName] = useState("");
  const id = useId();
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate aria-label="Thêm ngày nghỉ riêng">
      <HolidayFailureNotice state={state} />
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field id={`${id}-day`} label="Ngày" error={errors.day}>
          <input
            id={`${id}-day`}
            name="day"
            type="date"
            min={minDay}
            value={day}
            onChange={(event) => setDay(event.target.value)}
            required
            aria-invalid={errors.day ? true : undefined}
            aria-describedby={describedBy(`${id}-day`, { error: errors.day })}
            className={FIELD_CLASS}
          />
        </Field>
        <Field
          id={`${id}-name`}
          label="Tên ngày nghỉ"
          hint="Ví dụ: Nghỉ hè, Bảo trì phòng học."
          error={errors.name}
        >
          <input
            id={`${id}-name`}
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            required
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy(`${id}-name`, { hint: true, error: errors.name })}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" icon={CalendarPlus} loading={pending}>
          Thêm ngày nghỉ
        </Button>
      </div>
    </form>
  );
}

/**
 * [VI] Nút "Xác nhận" một ngày gợi ý. / [EN] The "Confirm" button of a suggested day.
 * @req S
 */
export function ConfirmSuggestionButton({ day, name }: { day: string; name: string }) {
  const [state, formAction, pending] = useActionState<HolidayFormState, FormData>(
    confirmSuggestionAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="day" value={day} />
      <HolidayFailureNotice state={state} />
      <Button
        type="submit"
        variant="secondary"
        icon={CalendarCheck2}
        loading={pending}
        aria-label={`Xác nhận nghỉ ${name}`}
      >
        Xác nhận
      </Button>
    </form>
  );
}

/**
 * [VI] Nút "Xóa" một ngày nghỉ kèm hộp hỏi lại. / [EN] The "Remove" button with a confirmation dialog.
 * @req S
 */
export function RemoveHolidayButton({ holidayId, label }: { holidayId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<HolidayFormState, FormData>(
    removeHolidayAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <HolidayFailureNotice state={state} />
      <Button
        type="button"
        variant="ghost"
        icon={Trash2}
        onClick={() => setOpen(true)}
        aria-label={`Xóa ngày nghỉ ${label}`}
      >
        Xóa
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Xóa ngày nghỉ ${label}?`}
        consequence="Ngày này sẽ thành ngày học bình thường. Buổi học đã dời và hạn học phí đã lùi vẫn giữ nguyên."
        confirmLabel="Xóa ngày nghỉ"
        danger
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("holidayId", holidayId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Nút "Dời theo đề xuất" cho một buổi rơi vào ngày nghỉ. / [EN] "Move as suggested" for a session on a day off.
 * @req S, 3E
 */
export function MoveForHolidayButton({
  sessionId,
  year,
  label,
}: {
  sessionId: string;
  year: number;
  /** [VI] Mô tả buổi cho trình đọc màn hình. / [EN] Session description for screen readers. */
  label: string;
}) {
  const [state, formAction, pending] = useActionState<HolidayMoveState, FormData>(
    moveForHolidayAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const notice = state.failure ? noticeForScheduleFailure(state.failure) : null;
  const clashes = state.failure?.reason === "clashes" ? state.failure.clashes : null;
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="year" value={String(year)} />
      {notice ? (
        <NoticeBox tone={notice.tone} title={notice.title} live>
          {clashes
            ? "Giờ đề xuất trùng lịch GV hoặc phòng. Mở buổi học để chọn giờ khác, hoặc vẫn dời nếu chấp nhận trùng."
            : notice.body}
        </NoticeBox>
      ) : null}
      {clashes ? <ClashList clashes={clashes} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          icon={CalendarClock}
          loading={pending}
          aria-label={`Dời theo đề xuất: ${label}`}
        >
          Dời theo đề xuất
        </Button>
        {clashes ? <AcceptClashesButton pending={pending} label="Vẫn dời dù trùng" /> : null}
      </div>
    </form>
  );
}
