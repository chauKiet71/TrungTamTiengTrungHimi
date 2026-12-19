/**
 * [VI] Các nút và hộp thoại trên trang một buổi học (3E, G2-05), chỉ cho Chủ TT và Giáo vụ: "Báo nghỉ" (bắt buộc lý do,
 *      nói rõ HV sẽ thấy buổi nghỉ), "Dời buổi" (ngày, giờ, thời lượng, phòng) và "Xếp dạy bù" (điền sẵn giờ đề xuất "nối
 *      cuối khóa"). Trùng GV/phòng thì hiện danh sách và nút "Vẫn lưu dù trùng". Máy chủ kiểm lại mọi điều kiện.
 * [EN] Buttons and dialogs on a session page (3E, G2-05), owners and staff only: "Cancel" (reason required, saying
 *      students will see it), "Move" (date, time, duration, room) and "Schedule make-up" (prefilled with the
 *      "append to the end" suggestion). Teacher/room clashes show a list and a "Save anyway" button. The server
 *      re-checks everything.
 * @req 3E, 10
 */
"use client";
import { Button, describedBy, Dialog, Field, FIELD_CLASS, NoticeBox, cx } from "@ttt/ui";
import { CalendarClock, CalendarPlus, CalendarX2, Save } from "lucide-react";
import { useActionState, useId, useState, type InputHTMLAttributes } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { AcceptClashesButton, ClashList } from "@/components/schedule/clash-list";
import {
  cancelSessionAction,
  moveSessionAction,
  scheduleMakeupAction,
  type ScheduleFormState,
} from "@/lib/schedule-actions";
import {
  noticeForScheduleFailure,
  scheduleFieldError,
  type ScheduleFailure,
} from "@/lib/schedule-messages";

/** [VI] Lời báo lỗi trong hộp thoại. / [EN] Failure notice inside a dialog. */
function FailureNotice({ failure }: { failure?: ScheduleFailure }) {
  if (!failure) return null;
  const notice = noticeForScheduleFailure(failure);
  return (
    <div className="space-y-3">
      <NoticeBox tone={notice.tone} title={notice.title} live>
        {notice.body}
      </NoticeBox>
      {failure.reason === "clashes" ? <ClashList clashes={failure.clashes} /> : null}
    </div>
  );
}

const fieldErrors = (failure?: ScheduleFailure): Record<string, string> =>
  failure?.reason === "invalid"
    ? Object.fromEntries(
        Object.entries(failure.errors).map(([key, issue]) => [key, scheduleFieldError(key, issue)]),
      )
    : {};

/**
 * [VI] Nút "Báo nghỉ" và hộp nhập lý do. / [EN] The "Cancel session" button and its reason dialog.
 * @req 3E, R
 */
export function CancelSessionButton({ sessionId, label }: { sessionId: string; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" icon={CalendarX2} onClick={() => setOpen(true)}>
        Báo nghỉ
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Báo nghỉ buổi học"
        description={label}
      >
        <CancelForm sessionId={sessionId} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** [VI] Form lý do báo nghỉ. / [EN] The cancel reason form. */
function CancelForm({ sessionId, onCancel }: { sessionId: string; onCancel: () => void }) {
  const [state, formAction, pending] = useActionState<ScheduleFormState, FormData>(
    cancelSessionAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [reason, setReason] = useState("");
  const id = useId();
  const errors = fieldErrors(state.failure);
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="sessionId" value={sessionId} />
      <FailureNotice failure={state.failure?.reason === "invalid" ? undefined : state.failure} />
      <Field
        id={`${id}-reason`}
        label="Lý do"
        hint="Ví dụ: GV ốm, mất điện. HV và GV thấy buổi này là “Đã nghỉ”."
        error={errors.reason}
      >
        <textarea
          id={`${id}-reason`}
          name="reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={200}
          required
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={describedBy(`${id}-reason`, { hint: true, error: errors.reason })}
          className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
        />
      </Field>
      <p className="text-sm text-muted">
        Sau khi báo nghỉ, bạn xếp buổi dạy bù ngay trên trang này hoặc để sau.
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" variant="danger" icon={CalendarX2} loading={pending}>
          Báo nghỉ
        </Button>
      </div>
    </form>
  );
}

/** [VI] Giá trị điền sẵn của form giờ. / [EN] Prefilled time form values. */
export interface SessionTimeDefaults {
  date: string;
  start: string;
  duration: string;
  room: string;
}

/**
 * [VI] Nút "Dời buổi" hoặc "Xếp dạy bù" với form ngày giờ. / [EN] The "Move" or "Schedule make-up" button with its
 *      date/time form.
 * @req 3E, S
 */
export function SessionTimeButton({
  kind,
  sessionId,
  label,
  online,
  today,
  defaults,
  suggested = false,
}: {
  kind: "move" | "makeup";
  sessionId: string;
  label: string;
  online: boolean;
  today: string;
  defaults: SessionTimeDefaults;
  suggested?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const move = kind === "move";
  return (
    <>
      <Button
        type="button"
        variant={move ? "secondary" : "primary"}
        icon={move ? CalendarClock : CalendarPlus}
        onClick={() => setOpen(true)}
      >
        {move ? "Dời buổi" : "Xếp dạy bù"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={move ? "Dời buổi sang giờ khác" : "Xếp buổi dạy bù"}
        description={label}
      >
        <TimeForm
          kind={kind}
          sessionId={sessionId}
          online={online}
          today={today}
          defaults={defaults}
          suggested={suggested}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

/** [VI] Form ngày giờ mới. / [EN] The new date/time form. */
function TimeForm({
  kind,
  sessionId,
  online,
  today,
  defaults,
  suggested,
  onCancel,
}: {
  kind: "move" | "makeup";
  sessionId: string;
  online: boolean;
  today: string;
  defaults: SessionTimeDefaults;
  suggested: boolean;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<ScheduleFormState, FormData>(
    kind === "move" ? moveSessionAction : scheduleMakeupAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [values, setValues] = useState(defaults);
  const id = useId();
  const errors = fieldErrors(state.failure);
  const clashes = state.failure?.reason === "clashes";
  const set = (key: keyof SessionTimeDefaults) => (event: { target: { value: string } }) => {
    setValues((current) => ({ ...current, [key]: event.target.value }));
  };
  const input = (key: keyof SessionTimeDefaults, props: InputHTMLAttributes<HTMLInputElement>) => (
    <input
      id={`${id}-${key}`}
      name={key}
      value={values[key]}
      onChange={set(key)}
      aria-invalid={errors[key] ? true : undefined}
      aria-describedby={describedBy(`${id}-${key}`, { error: errors[key] })}
      className={FIELD_CLASS}
      {...props}
    />
  );

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="sessionId" value={sessionId} />
      <FailureNotice failure={state.failure} />
      {suggested && kind === "makeup" ? (
        <p className="text-sm text-muted">
          Đã điền sẵn buổi trống đầu tiên sau buổi cuối của lớp, đúng thứ và giờ lớp hay học. Bạn
          sửa được.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-date`} label="Ngày" error={errors.date}>
          {input("date", { type: "date", min: today, required: true })}
        </Field>
        <Field id={`${id}-start`} label="Giờ bắt đầu" error={errors.start}>
          {input("start", { type: "time", step: 300, required: true })}
        </Field>
        <Field id={`${id}-duration`} label="Thời lượng (phút)" error={errors.duration}>
          {input("duration", {
            type: "number",
            inputMode: "numeric",
            min: 15,
            max: 480,
            step: 5,
            required: true,
          })}
        </Field>
        {online ? (
          <input type="hidden" name="room" value="" />
        ) : (
          <Field id={`${id}-room`} label="Phòng" error={errors.room}>
            {input("room", { maxLength: 60, required: true, autoComplete: "off" })}
          </Field>
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        {clashes ? <AcceptClashesButton pending={pending} /> : null}
        <Button type="submit" icon={kind === "move" ? Save : CalendarPlus} loading={pending}>
          {kind === "move" ? "Dời buổi" : "Xếp dạy bù"}
        </Button>
      </div>
    </form>
  );
}
