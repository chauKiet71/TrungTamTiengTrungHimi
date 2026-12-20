/**
 * [VI] Khối "Lịch hẹn" ở trang lead (mục Q, G2B-02): danh sách lịch gọi lại / test xếp lớp / học thử (đang hẹn trước,
 *      lịch quá giờ có nhãn "Quá giờ"), nút "Xong" và "Hủy hẹn" cho lịch đang hẹn, và form đặt lịch mới (loại hẹn,
 *      ngày, giờ theo giờ Việt Nam, người được nhắc, ghi chú). Người được nhắc nhận thông báo trong tài khoản đúng giờ.
 * [EN] The "Appointments" block on the lead page (section Q, G2B-02): callbacks / placement tests / trial lessons
 *      (planned first, overdue ones tagged "Overdue"), "Done" and "Cancel" buttons for planned ones, and a booking
 *      form (kind, Vietnam-time date and time, who gets reminded, note). The assignee gets an in-app reminder on time.
 * @req Q, 10
 */
"use client";
import {
  APPOINTMENT_KIND_LABEL,
  APPOINTMENT_KINDS,
  APPOINTMENT_LIMITS,
  APPOINTMENT_STATUS_LABEL,
  type AppointmentInput,
  type AppointmentKindId,
  type AppointmentStatusId,
} from "@ttt/domain/leads/client";
import { Badge, Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox, Segmented } from "@ttt/ui";
import {
  CalendarPlus,
  Check,
  ClipboardList,
  GraduationCap,
  PhoneCall,
  X,
  type LucideIcon,
} from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  bookAppointmentAction,
  closeAppointmentAction,
  type AppointmentCloseState,
  type AppointmentFormState,
} from "@/lib/lead-actions";
import {
  appointmentFieldError,
  leadWhen,
  noticeForAppointment,
  noticeForAppointmentClose,
} from "@/lib/lead-messages";

/** [VI] Một lịch hẹn để hiển thị. / [EN] One appointment for display. */
export interface AppointmentItem {
  id: string;
  kind: AppointmentKindId;
  at: Date;
  status: AppointmentStatusId;
  note: string | null;
  assigneeName: string | null;
  overdue: boolean;
}

const KIND_ICON: Record<AppointmentKindId, LucideIcon> = {
  CALLBACK: PhoneCall,
  PLACEMENT_TEST: ClipboardList,
  TRIAL_LESSON: GraduationCap,
};

/**
 * [VI] Khối lịch hẹn: danh sách và form đặt lịch (ẩn form khi lead đã đăng ký).
 * [EN] The appointments block: the list and the booking form (no form once the lead is enrolled).
 * @req Q
 */
export function LeadAppointments({
  leadId,
  items,
  assignees,
  selfId,
  slot,
  canBook,
}: {
  leadId: string;
  items: AppointmentItem[];
  assignees: { id: string; name: string }[];
  selfId: string;
  slot: { day: string; time: string };
  canBook: boolean;
}) {
  const [closeState, closeAction, closing] = useActionState<AppointmentCloseState, FormData>(
    closeAppointmentAction,
    { attempt: 0 },
  );
  const onClose = useKeptSubmit(closeAction);
  const closeNotice = closeState.failure
    ? noticeForAppointmentClose(closeState.failure)
    : undefined;

  return (
    <div className="space-y-4">
      {closeNotice ? (
        <NoticeBox tone={closeNotice.tone} title={closeNotice.title} live>
          {closeNotice.body}
        </NoticeBox>
      ) : null}
      {items.length === 0 ? (
        <p className="rounded-ctl border border-dashed border-line px-4 py-3 text-sm text-muted">
          Chưa có lịch hẹn nào. Đặt lịch gọi lại hoặc học thử để được nhắc đúng giờ.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-ctl border border-line">
          {items.map((item) => {
            const Icon = KIND_ICON[item.kind];
            const label = `${APPOINTMENT_KIND_LABEL[item.kind]} ${leadWhen(item.at)}`;
            return (
              <li key={item.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <span
                  className={cx(
                    "mt-0.5 grid size-9 shrink-0 place-items-center rounded-full",
                    item.status === "PLANNED"
                      ? "bg-brand/10 text-brand"
                      : "bg-surface-2 text-muted",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{APPOINTMENT_KIND_LABEL[item.kind]}</span>
                    <span className="text-sm text-muted tabular-nums">{leadWhen(item.at)}</span>
                    {item.overdue ? (
                      <Badge tone="warning">Quá giờ</Badge>
                    ) : (
                      <Badge
                        tone={
                          item.status === "DONE"
                            ? "success"
                            : item.status === "PLANNED"
                              ? "brand"
                              : "neutral"
                        }
                      >
                        {APPOINTMENT_STATUS_LABEL[item.status]}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    Nhắc: {item.assigneeName ?? "Tài khoản đã xóa"}
                  </p>
                  {item.note ? (
                    <p className="mt-1 text-[15px] whitespace-pre-line">{item.note}</p>
                  ) : null}
                </div>
                {item.status === "PLANNED" ? (
                  <div className="flex w-full gap-2 sm:w-auto">
                    <form onSubmit={onClose} className="flex-1 sm:flex-none">
                      <input type="hidden" name="appointmentId" value={item.id} />
                      <input type="hidden" name="result" value="DONE" />
                      <Button
                        type="submit"
                        variant="secondary"
                        icon={Check}
                        loading={closing}
                        block
                        aria-label={`Xong: ${label}`}
                      >
                        Xong
                      </Button>
                    </form>
                    <form onSubmit={onClose} className="flex-1 sm:flex-none">
                      <input type="hidden" name="appointmentId" value={item.id} />
                      <input type="hidden" name="result" value="CANCELLED" />
                      <Button
                        type="submit"
                        variant="ghost"
                        icon={X}
                        loading={closing}
                        block
                        aria-label={`Hủy hẹn: ${label}`}
                      >
                        Hủy hẹn
                      </Button>
                    </form>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canBook ? (
        <BookingForm leadId={leadId} assignees={assignees} selfId={selfId} slot={slot} />
      ) : null}
    </div>
  );
}

/**
 * [VI] Form đặt lịch hẹn. Ô giữ giá trị khi lỗi, con trỏ nhảy tới ô lỗi đầu tiên.
 * [EN] The booking form. Fields keep values on failure; focus jumps to the first bad field.
 * @req Q, 10
 */
function BookingForm({
  leadId,
  assignees,
  selfId,
  slot,
}: {
  leadId: string;
  assignees: { id: string; name: string }[];
  selfId: string;
  slot: { day: string; time: string };
}) {
  const [state, formAction, pending] = useActionState<AppointmentFormState, FormData>(
    bookAppointmentAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<AppointmentKindId>("CALLBACK");
  const [values, setValues] = useState({
    day: slot.day,
    time: slot.time,
    note: "",
    assigneeId: assignees.some((person) => person.id === selfId) ? selfId : "",
  });
  const errors = state.failure === "invalid" ? (state.errors ?? {}) : {};
  const notice = state.failure ? noticeForAppointment(state.failure) : undefined;
  const errorOf = (key: keyof AppointmentInput) => {
    const issue = errors[key];
    return issue ? appointmentFieldError(key, issue) : undefined;
  };
  const set = (key: keyof typeof values, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    (bad ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-ctl border border-line bg-surface-2 p-4"
    >
      <h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold">
        <CalendarPlus className="size-5 text-brand" aria-hidden />
        Đặt lịch hẹn
      </h3>
      <input type="hidden" name="leadId" value={leadId} />
      <input type="hidden" name="kind" value={kind} />
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox tone={notice.tone} title={notice.title} live>
            {notice.body}
          </NoticeBox>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <Segmented
          label="Loại lịch hẹn"
          value={kind}
          onChange={setKind}
          options={APPOINTMENT_KINDS.map((value) => ({
            value,
            label: APPOINTMENT_KIND_LABEL[value],
            icon: KIND_ICON[value],
          }))}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-day`} label="Ngày hẹn" error={errorOf("day")}>
          <input
            id={`${id}-day`}
            name="day"
            type="date"
            value={values.day}
            min={slot.day}
            onChange={(event) => set("day", event.target.value)}
            aria-invalid={errors.day ? true : undefined}
            aria-describedby={describedBy(`${id}-day`, { error: errors.day })}
            className={FIELD_CLASS}
          />
        </Field>
        <Field id={`${id}-time`} label="Giờ hẹn" error={errorOf("time")}>
          <input
            id={`${id}-time`}
            name="time"
            type="time"
            step={300}
            value={values.time}
            onChange={(event) => set("time", event.target.value)}
            aria-invalid={errors.time ? true : undefined}
            aria-describedby={describedBy(`${id}-time`, { error: errors.time })}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <Field
        id={`${id}-assignee`}
        label="Nhắc ai"
        hint="Người này nhận thông báo trong tài khoản đúng giờ hẹn."
        error={errorOf("assigneeId")}
      >
        <select
          id={`${id}-assignee`}
          name="assigneeId"
          value={values.assigneeId}
          onChange={(event) => set("assigneeId", event.target.value)}
          aria-invalid={errors.assigneeId ? true : undefined}
          aria-describedby={describedBy(`${id}-assignee`, {
            hint: true,
            error: errors.assigneeId,
          })}
          className={FIELD_CLASS}
        >
          <option value="">Chọn người</option>
          {assignees.map((person) => (
            <option key={person.id} value={person.id}>
              {person.id === selfId ? `${person.name} (tôi)` : person.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-note`} label="Ghi chú" optional error={errorOf("note")}>
        <textarea
          id={`${id}-note`}
          name="note"
          rows={2}
          maxLength={APPOINTMENT_LIMITS.noteMax}
          value={values.note}
          onChange={(event) => set("note", event.target.value)}
          placeholder="Ví dụ: gọi báo lịch lớp tối T3"
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={describedBy(`${id}-note`, { error: errors.note })}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" icon={CalendarPlus} loading={pending}>
          Đặt lịch hẹn
        </Button>
      </div>
    </form>
  );
}
