/**
 * [VI] Các nút và form của trang "Học bù" và "Quy định học vụ" (mục R, G2-20): "Xếp vào buổi này" (1 chạm), "Hủy học bù"
 *      (hỏi lại, nói rõ HV được trả quyền bù), "Giữ giờ mới" cho lượt bù có buổi đích vừa bị dời, form quy định học vụ
 *      của Chủ TT. Máy chủ kiểm lại mọi điều kiện.
 * [EN] Buttons and forms of the "Make-ups" and "Academic policy" pages (section R, G2-20): one-tap "Book this session",
 *      "Cancel make-up" (asks again, saying the right returns), "Keep new time" for bookings whose target moved, and the
 *      owner's policy form. The server re-checks everything.
 * @req R, 10
 */
"use client";
import { Button, ConfirmDialog, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { CalendarCheck2, CalendarPlus, Save, Undo2 } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  bookMakeupAction,
  cancelMakeupAction,
  keepMakeupAction,
  saveAcademicPolicyAction,
  type MakeupActionState,
  type PolicyFormState,
} from "@/lib/makeup-actions";
import { EXPIRY_LABEL, noticeForMakeupFailure } from "@/lib/makeup-messages";

/** [VI] Lời báo khi thao tác học bù không được. / [EN] Make-up failure notice. */
function MakeupFailureNotice({ state }: { state: MakeupActionState }) {
  if (!state.failure) return null;
  const notice = noticeForMakeupFailure(state.failure);
  return (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Nút "Xếp vào buổi này" cho một buổi gợi ý. / [EN] "Book this session" for one suggestion.
 * @req R
 */
export function BookMakeupButton({
  studentId,
  absentSessionId,
  targetSessionId,
  label,
}: {
  studentId: string;
  absentSessionId: string;
  targetSessionId: string;
  /** [VI] Mô tả cho trình đọc màn hình. / [EN] Description for screen readers. */
  label: string;
}) {
  const [state, formAction, pending] = useActionState<MakeupActionState, FormData>(
    bookMakeupAction,
    {
      attempt: 0,
    },
  );
  const onSubmit = useKeptSubmit(formAction);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="studentId" value={studentId} />
      <input type="hidden" name="absentSessionId" value={absentSessionId} />
      <input type="hidden" name="targetSessionId" value={targetSessionId} />
      <MakeupFailureNotice state={state} />
      <Button
        type="submit"
        size="sm"
        icon={CalendarPlus}
        loading={pending}
        aria-label={`Xếp học bù: ${label}`}
      >
        Xếp vào buổi này
      </Button>
    </form>
  );
}

/**
 * [VI] Nút "Hủy học bù" kèm hộp hỏi lại. / [EN] "Cancel make-up" with a confirmation dialog.
 * @req R
 */
export function CancelMakeupButton({ bookingId, label }: { bookingId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<MakeupActionState, FormData>(
    cancelMakeupAction,
    {
      attempt: 0,
    },
  );
  const [, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <MakeupFailureNotice state={state} />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Undo2}
        onClick={() => setOpen(true)}
        aria-label={`Hủy học bù: ${label}`}
      >
        Hủy học bù
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Hủy học bù: ${label}?`}
        consequence="Học viên được báo hủy và được trả lại quyền học bù cho buổi vắng này."
        confirmLabel="Hủy học bù"
        danger
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("bookingId", bookingId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Nút "Giữ giờ mới" cho lượt bù có buổi đích vừa bị dời. / [EN] "Keep new time" for a booking whose target moved.
 * @req R
 */
export function KeepMakeupButton({ bookingId, label }: { bookingId: string; label: string }) {
  const [state, formAction, pending] = useActionState<MakeupActionState, FormData>(
    keepMakeupAction,
    {
      attempt: 0,
    },
  );
  const onSubmit = useKeptSubmit(formAction);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="bookingId" value={bookingId} />
      <MakeupFailureNotice state={state} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        icon={CalendarCheck2}
        loading={pending}
        aria-label={`Giữ giờ mới: ${label}`}
      >
        Giữ giờ mới
      </Button>
    </form>
  );
}

/** [VI] Giá trị ban đầu của form quy định. / [EN] Initial policy form values. */
export interface PolicyFormValues {
  makeupMaxPerCourse: number;
  makeupForUnexcused: boolean;
  reservationMaxMonths: number;
  cancellationFeePercent: number;
  reservationExpiry: "KEEP_BALANCE" | "PARTIAL_REFUND" | "CANCEL";
}

/**
 * [VI] Form quy định học vụ (Chủ TT sửa; Giáo vụ thấy chỉ đọc). / [EN] The policy form (owner edits; staff read-only).
 * @req R
 */
export function AcademicPolicyForm({
  initial,
  readOnly,
}: {
  initial: PolicyFormValues;
  readOnly: boolean;
}) {
  const [state, formAction, pending] = useActionState<PolicyFormState, FormData>(
    saveAcademicPolicyAction,
    {
      attempt: 0,
    },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [values, setValues] = useState({
    makeupMaxPerCourse: String(initial.makeupMaxPerCourse),
    makeupForUnexcused: initial.makeupForUnexcused,
    reservationMaxMonths: String(initial.reservationMaxMonths),
    cancellationFeePercent: String(initial.cancellationFeePercent),
    reservationExpiry: initial.reservationExpiry,
  });
  const id = useId();
  const errors = state.errors ?? {};
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((prev) => ({ ...prev, [key]: event.target.value }));
  const numberField = (
    key: "makeupMaxPerCourse" | "reservationMaxMonths" | "cancellationFeePercent",
    label: string,
    hint: string,
    max: number,
    min = 0,
  ) => (
    <Field id={`${id}-${key}`} label={label} hint={hint} error={errors[key]}>
      <input
        id={`${id}-${key}`}
        name={key}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={values[key]}
        onChange={set(key)}
        disabled={readOnly}
        required
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={describedBy(`${id}-${key}`, { hint: true, error: errors[key] })}
        className={FIELD_CLASS}
      />
    </Field>
  );
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate aria-label="Quy định học vụ">
      {state.failure === "forbidden" ? (
        <NoticeBox tone="danger" title="Chỉ Chủ trung tâm sửa được quy định học vụ." live />
      ) : null}
      {state.failure === "unavailable" ? (
        <NoticeBox tone="danger" title="Chưa lưu được." live>
          Hệ thống đang bận. Thử lại sau ít phút.
        </NoticeBox>
      ) : null}
      {state.failure === "invalid" ? (
        <NoticeBox tone="warning" title="Còn ô cần sửa." live />
      ) : null}

      <fieldset className="space-y-4">
        <legend className="font-heading text-lg text-ink">Học bù</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {numberField(
            "makeupMaxPerCourse",
            "Số buổi học bù tối đa mỗi lớp",
            "Mỗi học viên, tính trên một lớp đang học. 0 = không cho học bù.",
            10,
          )}
          <div className="flex items-start gap-3 rounded-card border border-line p-4">
            <input
              id={`${id}-unexcused`}
              name="makeupForUnexcused"
              type="checkbox"
              value="1"
              checked={values.makeupForUnexcused}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, makeupForUnexcused: event.target.checked }))
              }
              disabled={readOnly}
              className="mt-1 size-5 cursor-pointer accent-brand"
            />
            <label htmlFor={`${id}-unexcused`} className="cursor-pointer">
              <span className="block font-semibold text-ink">
                Cho học bù cả buổi vắng không phép
              </span>
              <span className="block text-sm text-muted">
                Mặc định chỉ buổi vắng có phép được học bù.
              </span>
            </label>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-heading text-lg text-ink">Bảo lưu và hoàn phí</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {numberField(
            "reservationMaxMonths",
            "Bảo lưu tối đa (tháng)",
            "Từ 1 đến 24 tháng.",
            24,
            1,
          )}
          {numberField(
            "cancellationFeePercent",
            "Phí hủy khi hoàn học phí (%)",
            "Trừ vào số tiền hoàn khi học viên nghỉ hẳn.",
            100,
          )}
          <Field
            id={`${id}-expiry`}
            label="Hết hạn bảo lưu mà chưa quay lại"
            hint="Áp dụng khi bảo lưu quá hạn."
            error={errors.reservationExpiry}
          >
            <select
              id={`${id}-expiry`}
              name="reservationExpiry"
              value={values.reservationExpiry}
              onChange={set("reservationExpiry")}
              disabled={readOnly}
              aria-describedby={describedBy(`${id}-expiry`, {
                hint: true,
                error: errors.reservationExpiry,
              })}
              className={FIELD_CLASS}
            >
              {Object.entries(EXPIRY_LABEL).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>

      {readOnly ? (
        <p className="text-sm text-muted">Chỉ Chủ trung tâm sửa được quy định này.</p>
      ) : (
        <div className="flex justify-end">
          <Button type="submit" icon={Save} loading={pending}>
            Lưu quy định
          </Button>
        </div>
      )}
    </form>
  );
}
