/**
 * [VI] Form sửa hồ sơ HV (3B, G2-01): thông tin chung, liên lạc, phụ huynh (sửa, thêm, xóa; tối đa 4). Ô giữ giá trị khi
 *      lưu lỗi, lỗi hiện ngay dưới ô và con trỏ nhảy tới ô lỗi đầu tiên. HV dưới 18 tuổi được nhắc phải còn phụ huynh.
 *      Máy chủ kiểm lại mọi thứ.
 * [EN] The student profile edit form (3B, G2-01): general details, contacts, guardians (edit, add, remove; at most 4).
 *      Fields keep their values on a failed save, errors show under each field and focus jumps to the first one. A
 *      minor is reminded to keep a guardian. The server re-checks everything.
 * @req 3B, 10
 */
"use client";
import {
  ADULT_AGE,
  ageOn,
  CHINESE_LEVELS,
  GUARDIAN_RELATIONSHIPS,
  MAX_GUARDIANS,
  MAX_RELATIONSHIP_LENGTH,
  parseIsoDate,
  PROFILE_LIMITS,
} from "@ttt/domain/students/client";
import { Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { Plus, Save, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { updateStudentAction, type UpdateState } from "@/lib/student-actions";
import {
  fieldErrorText,
  LEVEL_LABEL,
  noticeForUpdateFailure,
  STUDENTS_PAGE,
  type LevelKey,
} from "@/lib/student-messages";

/** [VI] Giá trị các ô hồ sơ. / [EN] Profile field values. */
interface ProfileValues {
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  address: string;
  level: string;
  note: string;
}

/** [VI] Một dòng phụ huynh trên form. / [EN] One guardian row on the form. */
interface GuardianRow {
  key: string;
  id?: string;
  fullName: string;
  relationship: string;
  phone: string;
  remove: boolean;
}

/**
 * [VI] Form sửa hồ sơ. / [EN] The edit form.
 * @req 3B
 */
export function EditStudentForm({
  studentId,
  today,
  initial,
  guardians: initialGuardians,
}: {
  studentId: string;
  today: string;
  initial: ProfileValues;
  guardians: { id: string; fullName: string; relationship: string; phone: string }[];
}) {
  const [state, formAction, pending] = useActionState<UpdateState, FormData>(updateStudentAction, {
    attempt: 0,
  });
  const [values, setValues] = useState<ProfileValues>(initial);
  const [guardians, setGuardians] = useState<GuardianRow[]>(() =>
    initialGuardians.map((guardian) => ({ ...guardian, key: guardian.id, remove: false })),
  );
  const nextKey = useRef(0);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // [VI] Gửi không để React tự xóa form (ô chọn giữ giá trị khi lưu lỗi). / [EN] Submit without React resetting the form.
  const onSubmit = useKeptSubmit(formAction);

  const errors = state.failure?.reason === "invalid" ? state.failure.errors : {};
  const notice = state.failure ? noticeForUpdateFailure(state.failure) : undefined;
  const errorOf = (key: string) => (errors[key] ? fieldErrorText(key, errors[key]) : undefined);

  // [VI] Lưu lỗi thì đưa con trỏ tới ô lỗi đầu tiên. / [EN] On a failed save, focus the first bad field.
  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    (bad ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  const set = (name: keyof ProfileValues) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
  };
  const updateGuardian = (key: string, change: Partial<GuardianRow>) => {
    setGuardians((rows) => rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  };

  const birth = parseIsoDate(values.dateOfBirth);
  const todayDate = parseIsoDate(today);
  const minor = birth && todayDate ? ageOn(birth, todayDate) < ADULT_AGE : false;
  const activeGuardians = guardians.filter((row) => !row.remove).length;

  const input = (
    name: keyof ProfileValues,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <input
      id={`${id}-${name}`}
      name={name}
      value={values[name]}
      onChange={(event) => set(name)(event.target.value)}
      aria-invalid={errors[name] ? true : undefined}
      aria-describedby={describedBy(`${id}-${name}`, { error: errors[name] })}
      className={FIELD_CLASS}
      {...props}
    />
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-8 space-y-6" noValidate>
      <input type="hidden" name="studentId" value={studentId} />
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox tone={notice.tone} title={notice.title} live>
            {notice.body}
          </NoticeBox>
        </div>
      ) : null}

      <section
        aria-labelledby={`${id}-general`}
        className="space-y-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <h2 id={`${id}-general`} className="font-heading text-xl">
          Thông tin chung
        </h2>
        <Field id={`${id}-fullName`} label="Họ tên" error={errorOf("fullName")}>
          {input("fullName", {
            autoComplete: "off",
            maxLength: PROFILE_LIMITS.fullName,
            required: true,
          })}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id={`${id}-dateOfBirth`}
            label="Ngày sinh"
            error={errorOf("dateOfBirth")}
            hint={minor ? "Dưới 18 tuổi: cần ít nhất một phụ huynh." : undefined}
          >
            {input("dateOfBirth", { type: "date", max: today, required: true })}
          </Field>
          <Field id={`${id}-level`} label="Trình độ" optional error={errorOf("level")}>
            <select
              id={`${id}-level`}
              name="level"
              value={values.level}
              onChange={(event) => set("level")(event.target.value)}
              aria-invalid={errors.level ? true : undefined}
              className={FIELD_CLASS}
            >
              <option value="">Chưa xếp</option>
              {CHINESE_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {LEVEL_LABEL[level as LevelKey]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id={`${id}-note`} label="Ghi chú" optional error={errorOf("note")}>
          <textarea
            id={`${id}-note`}
            name="note"
            rows={3}
            maxLength={PROFILE_LIMITS.note}
            value={values.note}
            onChange={(event) => set("note")(event.target.value)}
            aria-invalid={errors.note ? true : undefined}
            className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
          />
        </Field>
      </section>

      <section
        aria-labelledby={`${id}-contact`}
        className="space-y-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <div>
          <h2 id={`${id}-contact`} className="font-heading text-xl">
            Liên lạc
          </h2>
          <p className="mt-1 text-sm text-muted">Chỉ Chủ TT và Giáo vụ xem được. GV không thấy.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id={`${id}-phone`} label="Số điện thoại" optional error={errorOf("phone")}>
            {input("phone", {
              type: "tel",
              inputMode: "tel",
              autoComplete: "off",
              placeholder: "0901 234 567",
            })}
          </Field>
          <Field id={`${id}-email`} label="Email" optional error={errorOf("email")}>
            {input("email", {
              type: "email",
              autoComplete: "off",
              maxLength: PROFILE_LIMITS.email,
            })}
          </Field>
        </div>
        <Field id={`${id}-address`} label="Địa chỉ" optional error={errorOf("address")}>
          {input("address", { autoComplete: "off", maxLength: PROFILE_LIMITS.address })}
        </Field>
      </section>

      <section
        aria-labelledby={`${id}-guardians`}
        className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id={`${id}-guardians`} className="font-heading text-xl">
              Phụ huynh
            </h2>
            <p className="mt-1 text-sm text-muted">
              {minor
                ? "HV dưới 18 tuổi cần ít nhất một phụ huynh."
                : "Không bắt buộc với HV từ 18 tuổi."}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            icon={Plus}
            disabled={activeGuardians >= MAX_GUARDIANS}
            onClick={() => {
              nextKey.current += 1;
              setGuardians((rows) => [
                ...rows,
                {
                  key: `new-${String(nextKey.current)}`,
                  fullName: "",
                  relationship: "",
                  phone: "",
                  remove: false,
                },
              ]);
            }}
          >
            Thêm phụ huynh
          </Button>
        </div>
        {errors.guardians ? (
          <p className="text-sm font-medium text-danger">
            {fieldErrorText("guardians", errors.guardians)}
          </p>
        ) : null}
        {guardians.length === 0 ? (
          <p className="rounded-ctl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
            Chưa có phụ huynh.
          </p>
        ) : (
          <ul className="space-y-3">
            {guardians.map((row, index) => (
              <GuardianFields
                key={row.key}
                row={row}
                index={index}
                baseId={id}
                errorOf={errorOf}
                onChange={(change) => updateGuardian(row.key, change)}
                onDrop={() => setGuardians((rows) => rows.filter((item) => item.key !== row.key))}
              />
            ))}
          </ul>
        )}
        <datalist id={`${id}-relationships`}>
          {GUARDIAN_RELATIONSHIPS.map((relation) => (
            <option key={relation} value={relation} />
          ))}
        </datalist>
      </section>

      {/* [VI] Thanh nút dính đáy, nằm trên thanh điều hướng dưới đáy. / [EN] Sticky action bar above the bottom nav. */}
      <div className="sticky bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom))] z-(--z-sticky) -mx-4 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-card sm:border lg:bottom-4">
        <div className="flex items-center justify-end gap-2">
          <Link
            href={`${STUDENTS_PAGE}/${studentId}`}
            className="inline-flex min-h-11 items-center rounded-ctl px-4 text-[15px] font-semibold hover:bg-surface-2"
          >
            Hủy
          </Link>
          <Button type="submit" icon={Save} loading={pending}>
            Lưu hồ sơ
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * [VI] Các ô của một phụ huynh. Phụ huynh cũ bấm "Xóa" thì đánh dấu (hoàn tác được) và chỉ xóa khi lưu; dòng mới thì
 *      bỏ luôn.
 * [EN] One guardian's fields. An existing guardian's "Remove" only marks the row (undoable) until saving; a new row is
 *      dropped at once.
 */
function GuardianFields({
  row,
  index,
  baseId,
  errorOf,
  onChange,
  onDrop,
}: {
  row: GuardianRow;
  index: number;
  baseId: string;
  errorOf: (key: string) => string | undefined;
  onChange: (change: Partial<GuardianRow>) => void;
  onDrop: () => void;
}) {
  const prefix = `guardians.${String(index)}`;
  const fieldId = (name: string) => `${baseId}-g${String(index)}-${name}`;
  const hidden = (
    <>
      {row.id ? <input type="hidden" name={`${prefix}.id`} value={row.id} /> : null}
      {row.remove ? <input type="hidden" name={`${prefix}.remove`} value="1" /> : null}
    </>
  );

  if (row.remove) {
    return (
      <li className="flex items-center justify-between gap-3 rounded-ctl border border-dashed border-line bg-surface-2 px-4 py-3">
        {hidden}
        <input type="hidden" name={`${prefix}.fullName`} value={row.fullName} />
        <input type="hidden" name={`${prefix}.relationship`} value={row.relationship} />
        <input type="hidden" name={`${prefix}.phone`} value={row.phone} />
        <p className="text-sm">
          <span className="font-semibold line-through">{row.fullName || "Phụ huynh"}</span>
          <span className="text-muted"> sẽ bị xóa khi lưu.</span>
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={Undo2}
          onClick={() => onChange({ remove: false })}
        >
          Hoàn tác
        </Button>
      </li>
    );
  }

  return (
    <li className="space-y-4 rounded-ctl border border-line p-4">
      {hidden}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted">
          {row.id ? `Phụ huynh ${String(index + 1)}` : "Phụ huynh mới"}
        </p>
        <Button
          type="button"
          variant="danger-soft"
          size="sm"
          icon={Trash2}
          onClick={() => (row.id ? onChange({ remove: true }) : onDrop())}
        >
          Xóa
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <Field id={fieldId("name")} label="Họ tên phụ huynh" error={errorOf(`${prefix}.fullName`)}>
          <input
            id={fieldId("name")}
            name={`${prefix}.fullName`}
            value={row.fullName}
            onChange={(event) => onChange({ fullName: event.target.value })}
            maxLength={PROFILE_LIMITS.fullName}
            autoComplete="off"
            aria-invalid={errorOf(`${prefix}.fullName`) ? true : undefined}
            aria-describedby={describedBy(fieldId("name"), {
              error: errorOf(`${prefix}.fullName`),
            })}
            className={FIELD_CLASS}
          />
        </Field>
        <Field id={fieldId("relation")} label="Quan hệ" error={errorOf(`${prefix}.relationship`)}>
          <input
            id={fieldId("relation")}
            name={`${prefix}.relationship`}
            value={row.relationship}
            onChange={(event) => onChange({ relationship: event.target.value })}
            list={`${baseId}-relationships`}
            maxLength={MAX_RELATIONSHIP_LENGTH}
            autoComplete="off"
            aria-invalid={errorOf(`${prefix}.relationship`) ? true : undefined}
            aria-describedby={describedBy(fieldId("relation"), {
              error: errorOf(`${prefix}.relationship`),
            })}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <Field
        id={fieldId("phone")}
        label="Số điện thoại phụ huynh"
        error={errorOf(`${prefix}.phone`)}
      >
        <input
          id={fieldId("phone")}
          name={`${prefix}.phone`}
          type="tel"
          inputMode="tel"
          value={row.phone}
          onChange={(event) => onChange({ phone: event.target.value })}
          autoComplete="off"
          placeholder="0901 234 567"
          aria-invalid={errorOf(`${prefix}.phone`) ? true : undefined}
          aria-describedby={describedBy(fieldId("phone"), { error: errorOf(`${prefix}.phone`) })}
          className={FIELD_CLASS}
        />
      </Field>
    </li>
  );
}
