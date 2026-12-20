/**
 * [VI] Form thêm/sửa lead (mục Q, G2B-01), dùng chung cho `/quan-tri/tuyen-sinh/moi` và trang chi tiết lead. Ba khối:
 *      "Liên hệ" (họ tên, SĐT hoặc email, năm sinh), "Nhu cầu" (nguồn, nhu cầu, khung giờ, người phụ trách, ghi chú),
 *      "Đồng ý lưu thông tin" (bắt buộc chọn cách lead đã đồng ý; giờ đồng ý ghi lúc lưu). Ô giữ giá trị khi lưu lỗi,
 *      lỗi hiện dưới ô, con trỏ nhảy tới ô lỗi đầu tiên. Trùng SĐT/email thì hiện lead trùng, mở lead đó hoặc "Vẫn lưu".
 * [EN] The create/edit lead form (section Q, G2B-01), shared by `/quan-tri/tuyen-sinh/moi` and the lead page. Three
 *      blocks: "Contact" (name, phone or email, birth year), "Needs" (source, goal, time, assignee, notes), "Consent"
 *      (how the lead agreed is required; the time is stamped on save). Fields keep values on failure, errors show under
 *      each field, focus jumps to the first. A duplicate phone/email shows the twin: open it or "Save anyway".
 * @req Q, 10
 */
"use client";
import {
  LEAD_CONSENT_LABEL,
  LEAD_CONSENT_METHODS,
  LEAD_LIMITS,
  LEAD_NEED_LABEL,
  LEAD_NEEDS,
  LEAD_SOURCE_LABEL,
  LEAD_SOURCES,
  type LeadInput,
} from "@ttt/domain/leads/client";
import { Button, cx, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { Save, ShieldCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import { saveLeadAction, type LeadFormState } from "@/lib/lead-actions";
import { leadFieldError, leadHref, noticeForLeadSave } from "@/lib/lead-messages";

/** [VI] Giá trị các ô. / [EN] Field values. */
export type LeadFormValues = LeadInput;

/** [VI] Giá trị trống cho lead mới. / [EN] Empty values for a new lead. */
export const EMPTY_LEAD: LeadFormValues = {
  fullName: "",
  phone: "",
  email: "",
  birthYear: "",
  source: "",
  need: "",
  preferredTime: "",
  note: "",
  assigneeId: "",
  consentMethod: "",
};

/**
 * [VI] Form lead. Có `leadId` là sửa, không có là thêm mới.
 * [EN] The lead form. With `leadId` it edits, without it creates.
 * @req Q
 */
export function LeadForm({
  leadId,
  initial,
  assignees,
  cancelHref,
}: {
  leadId?: string;
  initial: LeadFormValues;
  assignees: { id: string; name: string }[];
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState<LeadFormState, FormData>(saveLeadAction, {
    attempt: 0,
  });
  const [values, setValues] = useState<LeadFormValues>(initial);
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const onSubmit = useKeptSubmit(formAction);
  const errors = state.failure === "invalid" ? (state.errors ?? {}) : {};
  const notice = state.failure ? noticeForLeadSave(state.failure, state.duplicate) : undefined;
  const errorOf = (key: keyof LeadFormValues) => {
    const issue = errors[key];
    return issue ? leadFieldError(key, issue) : undefined;
  };

  useEffect(() => {
    if (state.attempt === 0) return;
    const bad = formRef.current?.querySelector<HTMLElement>(
      "[aria-invalid='true'], [data-invalid='true']",
    );
    (bad ?? document.getElementById(`${id}-notice`))?.focus();
  }, [state.attempt, id]);

  const set = (key: keyof LeadFormValues, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const input = (
    name: keyof LeadFormValues,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <input
      id={`${id}-${name}`}
      name={name}
      value={values[name]}
      onChange={(event) => set(name, event.target.value)}
      aria-invalid={errors[name] ? true : undefined}
      aria-describedby={describedBy(`${id}-${name}`, { error: errors[name] })}
      className={FIELD_CLASS}
      {...props}
    />
  );

  const select = (
    name: keyof LeadFormValues,
    placeholder: string,
    options: { value: string; label: string }[],
    hint = false,
  ) => (
    <select
      id={`${id}-${name}`}
      name={name}
      value={values[name]}
      onChange={(event) => set(name, event.target.value)}
      aria-invalid={errors[name] ? true : undefined}
      aria-describedby={describedBy(`${id}-${name}`, { hint, error: errors[name] })}
      className={FIELD_CLASS}
    >
      <option value="">{placeholder}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );

  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-8 space-y-6" noValidate>
      {leadId ? <input type="hidden" name="leadId" value={leadId} /> : null}
      {notice ? (
        <div id={`${id}-notice`} tabIndex={-1} className="outline-none">
          <NoticeBox
            tone={notice.tone}
            title={notice.title}
            live
            action={
              state.failure === "duplicate" && state.duplicate ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    href={leadHref(state.duplicate.id)}
                    className="inline-flex min-h-11 items-center rounded-ctl border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2"
                  >
                    Mở {state.duplicate.code}
                  </Link>
                  <Button
                    type="submit"
                    name="allowDuplicate"
                    value="1"
                    variant="secondary"
                    loading={pending}
                  >
                    Vẫn lưu
                  </Button>
                </div>
              ) : undefined
            }
          >
            {notice.body}
          </NoticeBox>
        </div>
      ) : null}

      <Block id={`${id}-contact`} title="Liên hệ" description="Cần ít nhất SĐT hoặc email.">
        <Field id={`${id}-fullName`} label="Họ và tên" error={errorOf("fullName")}>
          {input("fullName", {
            maxLength: LEAD_LIMITS.nameMax,
            required: true,
            autoComplete: "off",
            placeholder: "Ví dụ: Trần Thị Mai",
          })}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id={`${id}-phone`} label="Số điện thoại" error={errorOf("phone")}>
            {input("phone", {
              inputMode: "tel",
              autoComplete: "off",
              maxLength: 16,
              placeholder: "0912345678",
            })}
          </Field>
          <Field id={`${id}-email`} label="Email" optional error={errorOf("email")}>
            {input("email", {
              type: "email",
              inputMode: "email",
              autoComplete: "off",
              maxLength: LEAD_LIMITS.emailMax,
            })}
          </Field>
        </div>
        <Field id={`${id}-birthYear`} label="Năm sinh" optional error={errorOf("birthYear")}>
          {input("birthYear", {
            inputMode: "numeric",
            maxLength: 4,
            placeholder: "1998",
            className: cx(FIELD_CLASS, "max-w-40"),
          })}
        </Field>
      </Block>

      <Block id={`${id}-needs`} title="Nhu cầu">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id={`${id}-source`} label="Biết trung tâm qua" error={errorOf("source")}>
            {select(
              "source",
              "Chọn nguồn",
              LEAD_SOURCES.map((value) => ({ value, label: LEAD_SOURCE_LABEL[value] })),
            )}
          </Field>
          <Field id={`${id}-need`} label="Muốn học để" error={errorOf("need")}>
            {select(
              "need",
              "Chọn nhu cầu",
              LEAD_NEEDS.map((value) => ({ value, label: LEAD_NEED_LABEL[value] })),
            )}
          </Field>
        </div>
        <Field
          id={`${id}-preferredTime`}
          label="Khung giờ mong muốn"
          optional
          error={errorOf("preferredTime")}
        >
          {input("preferredTime", {
            maxLength: LEAD_LIMITS.timeMax,
            autoComplete: "off",
            placeholder: "Ví dụ: tối T3, T5 sau 19h",
          })}
        </Field>
        <Field
          id={`${id}-assigneeId`}
          label="Người phụ trách"
          optional
          hint="Người được giao sẽ nhận thông báo trong tài khoản."
          error={errorOf("assigneeId")}
        >
          {select(
            "assigneeId",
            "Chưa giao",
            assignees.map((option) => ({ value: option.id, label: option.name })),
            true,
          )}
        </Field>
        <Field id={`${id}-note`} label="Ghi chú" optional error={errorOf("note")}>
          <textarea
            id={`${id}-note`}
            name="note"
            rows={3}
            maxLength={LEAD_LIMITS.noteMax}
            value={values.note}
            onChange={(event) => set("note", event.target.value)}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={describedBy(`${id}-note`, { error: errors.note })}
            placeholder="Ví dụ: đã học HSK 2 ở nơi khác, muốn lớp cuối tuần"
            className={cx(FIELD_CLASS, "min-h-24 py-2.5")}
          />
        </Field>
      </Block>

      <Block
        id={`${id}-consent`}
        title="Đồng ý lưu thông tin"
        description="Chỉ lưu khi lead đã đồng ý. Lead không đăng ký học sẽ tự xóa sau 12 tháng kể từ lần liên hệ cuối."
        icon={<ShieldCheck className="size-5 text-brand" aria-hidden />}
      >
        <fieldset
          aria-describedby={errors.consentMethod ? `${id}-consent-error` : undefined}
          className="space-y-2"
        >
          <legend className="sr-only">Lead đã đồng ý bằng cách nào</legend>
          {LEAD_CONSENT_METHODS.map((value) => (
            <label
              key={value}
              className={cx(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-ctl border px-4 py-2.5 transition-colors duration-150",
                values.consentMethod === value
                  ? "border-brand bg-brand/5"
                  : "border-line hover:bg-surface-2",
              )}
            >
              <input
                type="radio"
                name="consentMethod"
                value={value}
                checked={values.consentMethod === value}
                onChange={() => set("consentMethod", value)}
                data-invalid={errors.consentMethod ? "true" : undefined}
                className="size-4 accent-(--color-brand)"
              />
              <span className="text-[15px]">{LEAD_CONSENT_LABEL[value]}</span>
            </label>
          ))}
        </fieldset>
        {errors.consentMethod ? (
          <p id={`${id}-consent-error`} className="text-sm font-medium text-danger">
            {errorOf("consentMethod")}
          </p>
        ) : null}
      </Block>

      <div className="sticky bottom-[calc(var(--nav-height)+env(safe-area-inset-bottom))] z-(--z-sticky) -mx-4 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-card sm:border lg:bottom-4">
        <div className="flex items-center justify-end gap-2">
          <Link
            href={cancelHref}
            className="inline-flex min-h-11 items-center rounded-ctl px-4 text-[15px] font-semibold hover:bg-surface-2"
          >
            Hủy
          </Link>
          <Button type="submit" icon={leadId ? Save : UserPlus} loading={pending}>
            {leadId ? "Lưu thay đổi" : "Thêm lead"}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** [VI] Một khối của form. / [EN] One form block. */
function Block({
  id,
  title,
  description,
  icon,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-5 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div>
        <h2 id={id} className="flex items-center gap-2 font-heading text-xl">
          {icon}
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
