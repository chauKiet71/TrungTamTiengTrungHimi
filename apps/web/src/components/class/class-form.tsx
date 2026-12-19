/**
 * [VI] Form tạo/sửa lớp (3D, Q, G2-03), dùng chung cho `/quan-tri/lop-hoc/tao-moi` và `/quan-tri/lop-hoc/[id]/sua`.
 *      Chọn khóa thì điền sẵn thời lượng buổi và học phí; lịch học thêm/bớt từng buổi; gợi ý ngày kết thúc theo số buổi
 *      của khóa và số buổi mỗi tuần (chưa trừ ngày nghỉ lễ). Ô bị khóa (lớp đang học) hiện mờ kèm lý do và vẫn gửi giá
 *      trị cũ. Ô giữ giá trị khi lưu lỗi, lỗi hiện dưới ô, con trỏ nhảy tới ô lỗi đầu tiên; thanh "Lưu" dính đáy màn hình.
 * [EN] The create/edit class form (3D, Q, G2-03), shared by `/quan-tri/lop-hoc/tao-moi` and
 *      `/quan-tri/lop-hoc/[id]/sua`. Picking a course pre-fills the session length and fee; slots are added/removed one
 *      by one; the end date is suggested from the course's session count and sessions per week (holidays not
 *      subtracted). Locked fields (active class) are dimmed with the reason and still submit the old value. Fields keep
 *      their values on a failed save, errors show under each field, focus jumps to the first; the "Save" bar sticks to
 *      the bottom.
 * @req 3D, Q, 10
 */
"use client";
import { CLASS_LIMITS } from "@ttt/domain/classes/client";
import { formatCalendarDate } from "@ttt/shared";
import { Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox, Segmented } from "@ttt/ui";
import { Building2, CalendarPlus, Lock, MonitorSmartphone, Plus, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { AcceptClashesButton, ClashList } from "@/components/schedule/clash-list";
import { createClassAction, updateClassAction, type ClassFormState } from "@/lib/class-actions";
import {
  CLASS_MODE,
  classFieldError,
  noticeForClassFailure,
  WEEKDAYS,
  type ClassModeKey,
} from "@/lib/class-messages";

/** [VI] Một buổi trong form. / [EN] One slot in the form. */
export interface SlotValue {
  key: number;
  weekday: string;
  start: string;
  duration: string;
}

/** [VI] Giá trị các ô. / [EN] Field values. */
export interface ClassFormValues {
  courseId: string;
  name: string;
  branchId: string;
  mode: ClassModeKey;
  room: string;
  startsOn: string;
  endsOn: string;
  minStudents: string;
  maxStudents: string;
  tuition: string;
  note: string;
  teacherId: string;
  slots: SlotValue[];
}

/** [VI] Khóa học cho ô chọn. / [EN] A course for the picker. */
export interface FormCourse {
  id: string;
  code: string;
  name: string;
  sessionCount: number;
  sessionMinutes: number;
  /** [VI] Học phí gợi ý theo bảng giá (G2-12). / [EN] Suggested fee from the price table (G2-12). */
  suggestedFeeVnd: number | null;
}

const VND = new Intl.NumberFormat("vi-VN");
const DAY_MS = 24 * 60 * 60 * 1000;

/** [VI] Viết lại số tiền có dấu chấm. / [EN] Re-formats an amount with dot separators. */
function prettyAmount(text: string): string {
  const digits = text.replace(/\D/g, "");
  return digits ? VND.format(Number(digits)) : text;
}

/**
 * [VI] Ngày buổi cuối nếu học đủ `sessions` buổi theo các thứ đã chọn, bắt đầu từ `startsOn` (chưa trừ ngày lễ).
 * [EN] The date of the last session when attending `sessions` sessions on the chosen weekdays from `startsOn`
 *      (holidays not subtracted).
 */
function suggestEnd(startsOn: string, sessions: number, weekdays: number[]): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || weekdays.length === 0 || sessions < 1) return null;
  const start = Date.parse(`${startsOn}T00:00:00Z`);
  if (Number.isNaN(start)) return null;
  const days = new Set(weekdays);
  let count = 0;
  for (let offset = 0; offset < 3 * 366; offset += 1) {
    const date = new Date(start + offset * DAY_MS);
    const weekday = ((date.getUTCDay() + 6) % 7) + 1;
    if (days.has(weekday)) count += 1;
    if (count >= sessions) return date.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * [VI] Form lớp. Có `classId` là sửa, không có là tạo mới.
 * [EN] The class form. With `classId` it edits, without it creates.
 * @req 3D, Q
 */
export function ClassForm({
  classId,
  courses,
  teachers,
  branches,
  initial,
  locked,
  cancelHref,
}: {
  classId?: string;
  courses: FormCourse[];
  teachers: { id: string; fullName: string }[];
  branches: { id: string; name: string }[];
  initial: ClassFormValues;
  locked: readonly string[];
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState<ClassFormState, FormData>(
    classId ? updateClassAction : createClassAction,
    { attempt: 0 },
  );
  const [values, setValues] = useState<ClassFormValues>(initial);
  const nextKey = useRef(initial.slots.reduce((max, slot) => Math.max(max, slot.key), 0) + 1);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // [VI] Gửi không để React tự xóa form (ô chọn giữ giá trị khi lưu lỗi). / [EN] Submit without React resetting the form.
  const onSubmit = useKeptSubmit(formAction);
  const errors = state.failure?.reason === "invalid" ? state.failure.errors : {};
  const notice = state.failure ? noticeForClassFailure(state.failure) : undefined;
  const clashes = state.failure?.reason === "clashes" ? state.failure.clashes : [];
  const errorOf = (key: string) => (errors[key] ? classFieldError(key, errors[key]) : undefined);
  const isLocked = (key: string) => locked.includes(key);
  const course = courses.find((item) => item.id === values.courseId);

  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    (bad ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  const set = <K extends keyof ClassFormValues>(key: K, value: ClassFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  /** [VI] Chọn khóa: điền thời lượng buổi và học phí còn trống. / [EN] Picking a course fills empty length and fee. */
  const pickCourse = (courseId: string) => {
    const picked = courses.find((item) => item.id === courseId);
    setValues((current) => ({
      ...current,
      courseId,
      tuition:
        current.tuition.trim() === "" && picked?.suggestedFeeVnd != null
          ? VND.format(picked.suggestedFeeVnd)
          : current.tuition,
      slots: current.slots.map((slot) =>
        slot.duration.trim() === "" && picked
          ? { ...slot, duration: String(picked.sessionMinutes) }
          : slot,
      ),
    }));
  };

  const addSlot = () => {
    const last = values.slots.at(-1);
    const usedDays = new Set(values.slots.map((slot) => slot.weekday));
    // [VI] Buổi mới cách buổi trước 2 ngày, cùng giờ: lịch "2-4-6" chỉ cần bấm thêm. / [EN] Next slot: +2 days, same time.
    const guess = last ? ((Number(last.weekday) + 1) % 7) + 1 : 1;
    const weekday = usedDays.has(String(guess))
      ? (WEEKDAYS.find((day) => !usedDays.has(String(day.value)))?.value ?? guess)
      : guess;
    const slot: SlotValue = {
      key: nextKey.current,
      weekday: String(weekday),
      start: last?.start ?? "18:00",
      duration: last?.duration ?? String(course?.sessionMinutes ?? 90),
    };
    nextKey.current += 1;
    set("slots", [...values.slots, slot]);
  };

  const updateSlot = (key: number, change: Partial<SlotValue>) => {
    set(
      "slots",
      values.slots.map((slot) => (slot.key === key ? { ...slot, ...change } : slot)),
    );
  };

  const weekdays = values.slots.map((slot) => Number(slot.weekday)).filter((day) => day >= 1);
  const suggestion = course
    ? suggestEnd(values.startsOn, course.sessionCount, [...new Set(weekdays)])
    : null;
  const perWeek = new Set(weekdays).size;

  const input = (
    name: Exclude<keyof ClassFormValues, "slots" | "mode">,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    hint = false,
  ) => (
    <input
      id={`${id}-${name}`}
      name={name}
      value={values[name]}
      onChange={(event) => set(name, event.target.value)}
      readOnly={isLocked(name)}
      aria-invalid={errors[name] ? true : undefined}
      aria-describedby={describedBy(`${id}-${name}`, { hint, error: errors[name] })}
      className={cx(FIELD_CLASS, isLocked(name) && "cursor-not-allowed opacity-60")}
      {...props}
    />
  );

  const lockedHint = (key: string, text?: ReactNode) =>
    isLocked(key) ? (
      <span className="inline-flex items-center gap-1">
        <Lock className="size-3.5" aria-hidden />
        Không đổi được khi lớp đang học.
      </span>
    ) : (
      text
    );

  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-8 space-y-6" noValidate>
      {classId ? <input type="hidden" name="classId" value={classId} /> : null}
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox tone={notice.tone} title={notice.title} live>
            {notice.body}
          </NoticeBox>
          {clashes.length > 0 ? (
            <div className="mt-3">
              <ClashList clashes={clashes} />
            </div>
          ) : null}
        </div>
      ) : null}

      <Section id={`${id}-general`} title="Thông tin lớp">
        <Field
          id={`${id}-courseId`}
          label="Khóa học"
          hint={lockedHint(
            "courseId",
            course
              ? `${String(course.sessionCount)} buổi × ${String(course.sessionMinutes)} phút`
              : undefined,
          )}
          error={errorOf("courseId")}
        >
          {isLocked("courseId") ? (
            <input type="hidden" name="courseId" value={values.courseId} />
          ) : null}
          <select
            id={`${id}-courseId`}
            name={isLocked("courseId") ? undefined : "courseId"}
            value={values.courseId}
            disabled={isLocked("courseId")}
            onChange={(event) => pickCourse(event.target.value)}
            aria-invalid={errors.courseId ? true : undefined}
            aria-describedby={describedBy(`${id}-courseId`, {
              hint: Boolean(course) || isLocked("courseId"),
              error: errors.courseId,
            })}
            className={FIELD_CLASS}
          >
            <option value="">Chọn khóa học</option>
            {courses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id={`${id}-name`}
          label="Tên lớp"
          hint="Ngắn gọn để GV và HV nhận ra, ví dụ “HSK3 Tối 2-4”."
          error={errorOf("name")}
        >
          {input(
            "name",
            { maxLength: CLASS_LIMITS.name, required: true, autoComplete: "off" },
            true,
          )}
        </Field>
        {branches.length > 1 && !classId ? (
          <Field id={`${id}-branchId`} label="Cơ sở" error={errorOf("branchId")}>
            <select
              id={`${id}-branchId`}
              name="branchId"
              value={values.branchId}
              onChange={(event) => set("branchId", event.target.value)}
              aria-invalid={errors.branchId ? true : undefined}
              aria-describedby={describedBy(`${id}-branchId`, { error: errors.branchId })}
              className={FIELD_CLASS}
            >
              <option value="">Chọn cơ sở</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <div className="space-y-1.5">
          <span id={`${id}-mode-label`} className="block text-[15px] font-semibold text-ink">
            Hình thức học
          </span>
          <input type="hidden" name="mode" value={values.mode} />
          <Segmented<ClassModeKey>
            label="Hình thức học"
            value={values.mode}
            onChange={(mode) => set("mode", mode)}
            options={[
              { value: "OFFLINE", label: CLASS_MODE.OFFLINE, icon: Building2 },
              { value: "ONLINE", label: CLASS_MODE.ONLINE, icon: MonitorSmartphone },
            ]}
          />
        </div>
        {values.mode === "OFFLINE" ? (
          <Field id={`${id}-room`} label="Phòng học" error={errorOf("room")}>
            {input("room", {
              maxLength: CLASS_LIMITS.room,
              placeholder: "Ví dụ: P.201",
              autoComplete: "off",
            })}
          </Field>
        ) : null}
      </Section>

      <Section
        id={`${id}-schedule`}
        title="Lịch học"
        description="Các buổi lặp lại mỗi tuần. Buổi học cụ thể và dời buổi làm ở phần Lịch (sau)."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id={`${id}-startsOn`}
            label="Ngày bắt đầu"
            hint={lockedHint("startsOn")}
            error={errorOf("startsOn")}
          >
            {input("startsOn", { type: "date" }, isLocked("startsOn"))}
          </Field>
          <Field
            id={`${id}-endsOn`}
            label="Ngày kết thúc (dự kiến)"
            hint={
              suggestion && suggestion !== values.endsOn ? (
                <span>
                  Đủ {course?.sessionCount} buổi, {perWeek} buổi/tuần: khoảng{" "}
                  {formatCalendarDate(new Date(`${suggestion}T00:00:00Z`))}.{" "}
                  <button
                    type="button"
                    onClick={() => set("endsOn", suggestion)}
                    className="cursor-pointer font-semibold text-brand underline-offset-4 hover:underline"
                  >
                    Dùng ngày này
                  </button>
                </span>
              ) : undefined
            }
            error={errorOf("endsOn")}
          >
            {input(
              "endsOn",
              { type: "date", min: values.startsOn || undefined },
              Boolean(suggestion && suggestion !== values.endsOn),
            )}
          </Field>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-[15px] font-semibold text-ink">Buổi trong tuần</legend>
          {errors.slots ? (
            <p id={`${id}-slots-error`} className="text-sm font-medium text-danger">
              {classFieldError("slots", errors.slots)}
            </p>
          ) : null}
          {values.slots.length === 0 ? (
            <p className="rounded-ctl border border-dashed border-line px-4 py-4 text-sm text-muted">
              Chưa có buổi nào. Bấm “Thêm buổi” để chọn thứ và giờ học.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {values.slots.map((slot, index) => {
                const slotError = errors[`slots.${String(index)}`];
                const base = `${id}-slot-${String(slot.key)}`;
                return (
                  <li
                    key={slot.key}
                    className={cx(
                      "rounded-ctl border bg-surface-2/50 p-3",
                      slotError ? "border-danger" : "border-line",
                    )}
                  >
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                      <div className="space-y-1">
                        <label htmlFor={`${base}-day`} className="text-sm text-muted">
                          Thứ
                        </label>
                        <select
                          id={`${base}-day`}
                          name="slotWeekday"
                          value={slot.weekday}
                          onChange={(event) =>
                            updateSlot(slot.key, { weekday: event.target.value })
                          }
                          aria-invalid={slotError ? true : undefined}
                          aria-describedby={slotError ? `${base}-error` : undefined}
                          className={FIELD_CLASS}
                        >
                          {WEEKDAYS.map((day) => (
                            <option key={day.value} value={day.value}>
                              {day.long}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor={`${base}-start`} className="text-sm text-muted">
                          Giờ bắt đầu
                        </label>
                        <input
                          id={`${base}-start`}
                          name="slotStart"
                          type="time"
                          step={300}
                          value={slot.start}
                          onChange={(event) => updateSlot(slot.key, { start: event.target.value })}
                          className={FIELD_CLASS}
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor={`${base}-duration`} className="text-sm text-muted">
                          Số phút
                        </label>
                        <input
                          id={`${base}-duration`}
                          name="slotDuration"
                          type="number"
                          inputMode="numeric"
                          min={CLASS_LIMITS.slotMinutes.min}
                          max={CLASS_LIMITS.slotMinutes.max}
                          step={5}
                          value={slot.duration}
                          onChange={(event) =>
                            updateSlot(slot.key, { duration: event.target.value })
                          }
                          className={FIELD_CLASS}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        icon={Trash2}
                        onClick={() =>
                          set(
                            "slots",
                            values.slots.filter((item) => item.key !== slot.key),
                          )
                        }
                        aria-label={`Bỏ buổi ${WEEKDAYS.find((day) => String(day.value) === slot.weekday)?.long ?? ""}`}
                        className="justify-self-start"
                      >
                        <span className="sm:sr-only">Bỏ buổi</span>
                      </Button>
                    </div>
                    {slotError ? (
                      <p id={`${base}-error`} className="mt-2 text-sm font-medium text-danger">
                        {classFieldError(`slots.${String(index)}`, slotError)}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {values.slots.length < CLASS_LIMITS.slots ? (
            <Button type="button" variant="secondary" icon={Plus} onClick={addSlot}>
              Thêm buổi
            </Button>
          ) : null}
        </fieldset>
      </Section>

      <Section id={`${id}-size`} title="Sĩ số và học phí">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id={`${id}-minStudents`}
            label="Sĩ số tối thiểu để mở lớp"
            hint={lockedHint("minStudents")}
            error={errorOf("minStudents")}
          >
            {input(
              "minStudents",
              { type: "number", inputMode: "numeric", min: 1, max: CLASS_LIMITS.maxStudents },
              isLocked("minStudents"),
            )}
          </Field>
          <Field id={`${id}-maxStudents`} label="Sĩ số tối đa" error={errorOf("maxStudents")}>
            {input("maxStudents", {
              type: "number",
              inputMode: "numeric",
              min: 1,
              max: CLASS_LIMITS.maxStudents,
            })}
          </Field>
        </div>
        <Field
          id={`${id}-tuition`}
          label="Học phí cả khóa (đồng)"
          hint={lockedHint("tuition", "Học phí của từng HV được tạo khi lớp mở (phần Học phí).")}
          error={errorOf("tuition")}
        >
          {input(
            "tuition",
            {
              inputMode: "numeric",
              autoComplete: "off",
              placeholder: "4.500.000",
              onBlur: (event) => {
                if (!isLocked("tuition")) set("tuition", prettyAmount(event.target.value));
              },
            },
            true,
          )}
        </Field>
      </Section>

      <Section id={`${id}-more`} title="Khác">
        {!classId ? (
          <Field
            id={`${id}-teacherId`}
            label="GV phụ trách"
            optional
            hint="Có thể chọn sau. Lớp cần GV trước khi mở."
            error={errorOf("teacherId")}
          >
            <select
              id={`${id}-teacherId`}
              name="teacherId"
              value={values.teacherId}
              onChange={(event) => set("teacherId", event.target.value)}
              aria-invalid={errors.teacherId ? true : undefined}
              aria-describedby={describedBy(`${id}-teacherId`, {
                hint: true,
                error: errors.teacherId,
              })}
              className={FIELD_CLASS}
            >
              <option value="">Chưa chọn</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.fullName}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field id={`${id}-note`} label="Ghi chú" optional error={errorOf("note")}>
          <textarea
            id={`${id}-note`}
            name="note"
            rows={3}
            maxLength={CLASS_LIMITS.note}
            value={values.note}
            onChange={(event) => set("note", event.target.value)}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={describedBy(`${id}-note`, { error: errors.note })}
            placeholder="Ví dụ: lớp dành cho HV đã học xong HSK 2"
            className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
          />
        </Field>
      </Section>

      <div className="sticky bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom))] z-(--z-sticky) -mx-4 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-card sm:border lg:bottom-4">
        <div className="flex items-center justify-end gap-2">
          <Link
            href={cancelHref}
            className="inline-flex min-h-11 items-center rounded-ctl px-4 text-[15px] font-semibold hover:bg-surface-2"
          >
            Hủy
          </Link>
          {clashes.length > 0 ? <AcceptClashesButton pending={pending} /> : null}
          <Button type="submit" icon={classId ? Save : CalendarPlus} loading={pending}>
            {classId ? "Lưu lớp" : "Tạo lớp"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** [VI] Một khối của form. / [EN] One form section. */
function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div>
        <h2 id={id} className="font-heading text-xl">
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
