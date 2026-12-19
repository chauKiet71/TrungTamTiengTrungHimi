/**
 * [VI] Form sửa hồ sơ GV (3C, G2-02). Ô giữ giá trị khi lưu lỗi, lỗi hiện dưới ô và con trỏ nhảy tới ô lỗi đầu tiên.
 *      Thanh "Lưu" dính đáy màn hình để luôn bấm được trên điện thoại. Máy chủ kiểm lại mọi thứ.
 * [EN] The teacher profile edit form (3C, G2-02). Fields keep their values on a failed save, errors show under each
 *      field and focus jumps to the first one. The "Save" bar sticks to the bottom so it is always reachable on phones.
 *      The server re-checks everything.
 * @req 3C, 10
 */
"use client";
import { TEACHER_LIMITS } from "@ttt/domain/teachers/client";
import { Button, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { Save } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { updateTeacherAction, type TeacherFormState } from "@/lib/teacher-actions";
import { noticeForTeacherFailure, teacherFieldError, TEACHERS_PAGE } from "@/lib/teacher-messages";

/** [VI] Giá trị các ô. / [EN] Field values. */
interface Values {
  fullName: string;
  phone: string;
  email: string;
  specialization: string;
  startedOn: string;
}

/**
 * [VI] Form sửa hồ sơ GV. / [EN] The teacher edit form.
 * @req 3C
 */
export function EditTeacherForm({
  teacherId,
  today,
  initial,
}: {
  teacherId: string;
  today: string;
  initial: Values;
}) {
  const [state, formAction, pending] = useActionState<TeacherFormState, FormData>(
    updateTeacherAction,
    { attempt: 0 },
  );
  const [values, setValues] = useState<Values>(initial);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state.failure?.reason === "invalid" ? state.failure.errors : {};
  const notice = state.failure ? noticeForTeacherFailure(state.failure) : undefined;
  const errorOf = (key: string) => (errors[key] ? teacherFieldError(key, errors[key]) : undefined);

  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']");
    (bad ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  const input = (name: keyof Values, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input
      id={`${id}-${name}`}
      name={name}
      value={values[name]}
      onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
      aria-invalid={errors[name] ? true : undefined}
      aria-describedby={describedBy(`${id}-${name}`, { error: errors[name] })}
      className={FIELD_CLASS}
      {...props}
    />
  );

  return (
    <form ref={formRef} action={formAction} className="mt-8 space-y-6" noValidate>
      <input type="hidden" name="teacherId" value={teacherId} />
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
        <Field
          id={`${id}-fullName`}
          label="Họ tên"
          hint="Đổi họ tên thì tên hiển thị của tài khoản cũng đổi theo."
          error={errorOf("fullName")}
        >
          {input("fullName", {
            maxLength: TEACHER_LIMITS.fullName,
            required: true,
            autoComplete: "off",
            "aria-describedby": describedBy(`${id}-fullName`, {
              hint: true,
              error: errors.fullName,
            }),
          })}
        </Field>
        <Field
          id={`${id}-specialization`}
          label="Chuyên môn"
          optional
          error={errorOf("specialization")}
        >
          {input("specialization", {
            maxLength: TEACHER_LIMITS.specialization,
            placeholder: "Ví dụ: HSK 3–6, luyện nói, thiếu nhi",
          })}
        </Field>
        <Field id={`${id}-startedOn`} label="Ngày vào làm" optional error={errorOf("startedOn")}>
          {input("startedOn", { type: "date", max: today })}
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
          <p className="mt-1 text-sm text-muted">Chỉ Chủ TT và Giáo vụ thấy. HV không thấy.</p>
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
              inputMode: "email",
              autoComplete: "off",
              maxLength: TEACHER_LIMITS.email,
            })}
          </Field>
        </div>
      </section>
      <div className="sticky bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom))] z-(--z-sticky) -mx-4 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-card sm:border lg:bottom-4">
        <div className="flex items-center justify-end gap-2">
          <Link
            href={`${TEACHERS_PAGE}/${teacherId}`}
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
