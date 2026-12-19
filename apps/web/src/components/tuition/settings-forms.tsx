/**
 * [VI] Form của trang Cài đặt học phí (I.1, G2-12), chỉ Chủ TT dùng:
 *      - Form cài đặt: chia đợt, giảm giá (mức Giáo vụ tự áp + % gợi ý theo loại), nhắc học phí (có câu ví dụ đổi theo
 *        số đang nhập), phương thức thanh toán. Lưu một lần.
 *      - Hộp "Tài khoản nhận tiền": chọn ngân hàng, số tài khoản, tên chủ tài khoản (tự viết hoa không dấu), kèm ô mã xác
 *        thực khi phiên chưa xác nhận 2FA trong 10 phút.
 *      - Hộp "Sửa giá" một khóa: số tiền và đơn vị (theo khóa / tháng / buổi).
 * [EN] Forms of the Tuition settings page (I.1, G2-12), owners only:
 *      - Settings form: installments, discounts (staff limit + suggested % per kind), reminders (an example sentence
 *        follows the typed numbers), payment methods. One save.
 *      - "Receiving account" dialog: bank, account number, holder name (auto upper-case without accents), plus a 2FA
 *        code field when the session has not confirmed in the last 10 minutes.
 *      - "Edit price" dialog for one course: amount and unit (per course / month / session).
 * @req I.1, I.4, 3A, 10
 */
"use client";
import { PRICE_UNITS, type PriceUnitId } from "@ttt/domain/courses/client";
import {
  BANKS,
  normalizeAccountName,
  SETTINGS_RANGES,
  type SettingsNumberField,
} from "@ttt/domain/tuition/client";
import { Button, cx, describedBy, Dialog, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { Banknote, KeyRound, Landmark, Pencil, Save, Tags } from "lucide-react";
import { useActionState, useId, useState, type ReactNode } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  saveBankAccountAction,
  saveTuitionSettingsAction,
  setCoursePriceAction,
  type BankFormState,
  type PriceFormState,
  type SettingsFormState,
} from "@/lib/tuition-settings-actions";
import {
  BANK_FIELD_ERROR,
  hourLabel,
  noticeForBankFailure,
  noticeForSettingsFailure,
  PRICE_UNIT_LABEL,
  SETTINGS_FIELD,
  settingsFieldError,
} from "@/lib/tuition-settings-messages";

const grouped = (amount: number) => new Intl.NumberFormat("vi-VN").format(amount);

// ───────────── Form cài đặt / Settings form ─────────────

/** [VI] Giá trị hiện tại đưa vào form. / [EN] Current values fed to the form. */
export type SettingsValues = Record<SettingsNumberField, number> & {
  cashEnabled: boolean;
  onlineEnabled: boolean;
  shiftDueOnHolidays: boolean;
};

/**
 * [VI] Form cài đặt học phí. / [EN] The tuition settings form.
 * @req I.1, I.4
 */
export function TuitionSettingsForm({
  values,
  hasBank,
}: {
  values: SettingsValues;
  hasBank: boolean;
}) {
  const [state, formAction, pending] = useActionState<SettingsFormState, FormData>(
    saveTuitionSettingsAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [text, setText] = useState(
    () =>
      Object.fromEntries(
        (Object.keys(SETTINGS_RANGES) as SettingsNumberField[]).map((key) => [
          key,
          String(values[key]),
        ]),
      ) as Record<SettingsNumberField, string>,
  );
  const [cash, setCash] = useState(values.cashEnabled);
  const [online, setOnline] = useState(values.onlineEnabled);
  const [shiftDue, setShiftDue] = useState(values.shiftDueOnHolidays);
  const errors = state.errors ?? {};
  const notice = state.failure ? noticeForSettingsFailure(state.failure) : undefined;

  /** [VI] Một ô số có đơn vị phía sau. / [EN] One numeric field with a trailing unit. */
  const numberField = (key: SettingsNumberField) => {
    const meta = SETTINGS_FIELD[key];
    const issue = errors[key];
    const error = issue ? settingsFieldError(key, issue, SETTINGS_RANGES[key]) : undefined;
    const inputId = `${id}-${key}`;
    return (
      <Field key={key} id={inputId} label={meta.label} hint={meta.hint} error={error}>
        <div className="flex items-center gap-2">
          <input
            id={inputId}
            name={key}
            value={text[key]}
            onChange={(event) => setText((current) => ({ ...current, [key]: event.target.value }))}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(inputId, { hint: true, error })}
            className={cx(FIELD_CLASS, "w-24 text-right tabular-nums")}
          />
          <span className="text-sm text-muted">{meta.unit}</span>
        </div>
      </Field>
    );
  };

  const days = Number(text.reminderDaysBefore);
  const hour = Number(text.reminderHour);
  const example =
    Number.isInteger(days) && days >= 0 && days <= 19
      ? `Ví dụ: hạn 20/12 thì HV nhận nhắc lúc ${hourLabel(hour)} ngày ${String(20 - days).padStart(2, "0")}/12.`
      : null;

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}

      <Group title="Chia đợt" note="Áp dụng cho khoản thu tạo sau khi lưu.">
        <div className="grid gap-4 sm:grid-cols-3">
          {numberField("installmentCount")}
          {numberField("firstDueDays")}
          {numberField("installmentGapDays")}
        </div>
      </Group>

      <Group
        title="Giảm giá"
        note="Mức gợi ý hiện thành nút bấm nhanh trong hộp Giảm giá của khoản thu."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {numberField("staffDiscountMaxPercent")}
          {numberField("payOncePercent")}
          {numberField("siblingPercent")}
          {numberField("returningPercent")}
        </div>
      </Group>

      <Group title="Nhắc học phí" note="HV nhận nhắc trong tài khoản, mỗi đợt một lần.">
        <div className="grid gap-4 sm:grid-cols-2">
          {numberField("reminderDaysBefore")}
          <Field
            id={`${id}-reminderHour`}
            label={SETTINGS_FIELD.reminderHour.label}
            hint={SETTINGS_FIELD.reminderHour.hint}
          >
            <select
              id={`${id}-reminderHour`}
              name="reminderHour"
              value={text.reminderHour}
              onChange={(event) =>
                setText((current) => ({ ...current, reminderHour: event.target.value }))
              }
              aria-describedby={describedBy(`${id}-reminderHour`, { hint: true })}
              className={cx(FIELD_CLASS, "w-32")}
            >
              {Array.from({ length: 24 }, (_, value) => (
                <option key={value} value={String(value)}>
                  {hourLabel(value)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {example ? <p className="mt-3 text-sm text-muted">{example}</p> : null}
      </Group>

      <Group title="Phương thức thanh toán" note="Phải bật ít nhất một cách.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Toggle
            name="cashEnabled"
            checked={cash}
            onChange={setCash}
            label="Tiền mặt"
            body="Giáo vụ thu tại quầy, in biên nhận."
          />
          <Toggle
            name="onlineEnabled"
            checked={online}
            onChange={setOnline}
            disabled={!hasBank && !online}
            label="Chuyển khoản VietQR"
            body={
              hasBank
                ? "HV quét mã VietQR, tiền về tự cập nhật."
                : "Thêm tài khoản nhận tiền ở trên để bật."
            }
          />
        </div>
        {errors.methods ? (
          <p className="mt-2 text-sm font-semibold text-danger" role="alert">
            Bật ít nhất một phương thức thanh toán.
          </p>
        ) : null}
      </Group>

      <Group title="Ngày nghỉ" note="Áp dụng cho ngày nghỉ lễ và ngày nghỉ riêng đã xác nhận.">
        <Toggle
          name="shiftDueOnHolidays"
          checked={shiftDue}
          onChange={setShiftDue}
          label="Lùi hạn rơi vào ngày nghỉ"
          body="Hạn đóng rơi vào ngày nghỉ tự lùi sang ngày làm việc kế tiếp; ngày nhắc tính lại theo hạn mới."
        />
      </Group>

      <div className="flex justify-end">
        <Button type="submit" icon={Save} loading={pending}>
          Lưu cài đặt
        </Button>
      </div>
    </form>
  );
}

/** [VI] Một nhóm ô có tiêu đề. / [EN] A titled group of fields. */
function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-card border border-line p-4 sm:p-5">
      <legend className="px-1 font-heading text-lg">{title}</legend>
      <p className="mb-4 text-sm text-muted">{note}</p>
      {children}
    </fieldset>
  );
}

/** [VI] Ô bật/tắt dạng thẻ. / [EN] A card-style toggle. */
function Toggle({
  name,
  checked,
  onChange,
  label,
  body,
  disabled = false,
}: {
  name: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  body: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cx(
        "flex min-h-11 items-start gap-3 rounded-ctl border p-3 transition-colors duration-150",
        checked ? "border-brand bg-brand-soft" : "border-line",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-surface-2",
      )}
    >
      <input
        type="checkbox"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-5 shrink-0 accent-brand"
      />
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{body}</span>
      </span>
    </label>
  );
}

// ───────────── Tài khoản nhận tiền / Receiving account ─────────────

/** [VI] Tài khoản đang lưu (để điền sẵn). / [EN] The saved account (to prefill). */
export interface BankValues {
  bankBin: string;
  accountNumber: string;
  accountName: string;
}

/**
 * [VI] Nút mở hộp thêm/đổi tài khoản nhận tiền. / [EN] Button opening the add/change receiving account dialog.
 * @req I.1, 3A
 */
export function BankAccountButton({
  bank,
  twoFactorFresh,
}: {
  bank: BankValues | null;
  twoFactorFresh: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant={bank ? "secondary" : "primary"}
        icon={bank ? Pencil : Landmark}
        onClick={() => setOpen(true)}
      >
        {bank ? "Đổi tài khoản" : "Thêm tài khoản nhận tiền"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={bank ? "Đổi tài khoản nhận tiền" : "Thêm tài khoản nhận tiền"}
        description="HV chuyển khoản vào tài khoản này. Mọi Chủ trung tâm sẽ nhận thông báo khi tài khoản đổi."
      >
        {open ? (
          <BankAccountForm
            bank={bank}
            twoFactorFresh={twoFactorFresh}
            onCancel={() => setOpen(false)}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function BankAccountForm({
  bank,
  twoFactorFresh,
  onCancel,
}: {
  bank: BankValues | null;
  twoFactorFresh: boolean;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<BankFormState, FormData>(
    saveBankAccountAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [bin, setBin] = useState(bank?.bankBin ?? "");
  const [number, setNumber] = useState(bank?.accountNumber ?? "");
  const [name, setName] = useState(bank?.accountName ?? "");
  const errors = state.errors ?? {};
  const notice = state.failure ? noticeForBankFailure(state.failure) : undefined;
  // [VI] Đã thiếu/sai mã một lần thì luôn hỏi mã. / [EN] After one missing/wrong code, always ask for it.
  const needCode =
    !twoFactorFresh || (state.failure !== undefined && state.failure.reason !== "invalid");
  const errorOf = (key: keyof typeof BANK_FIELD_ERROR) => {
    const issue = errors[key];
    return issue ? BANK_FIELD_ERROR[key][issue] : undefined;
  };
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {notice ? (
        <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
          {notice.body}
        </NoticeBox>
      ) : null}
      <Field id={`${id}-bank`} label="Ngân hàng" error={errorOf("bankBin")}>
        <select
          id={`${id}-bank`}
          name="bankBin"
          value={bin}
          onChange={(event) => setBin(event.target.value)}
          aria-invalid={errorOf("bankBin") ? true : undefined}
          aria-describedby={describedBy(`${id}-bank`, { error: errorOf("bankBin") })}
          className={FIELD_CLASS}
        >
          <option value="">Chọn ngân hàng</option>
          {BANKS.map((option) => (
            <option key={option.bin} value={option.bin}>
              {option.short} · {option.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${id}-number`} label="Số tài khoản" error={errorOf("accountNumber")}>
        <input
          id={`${id}-number`}
          name="accountNumber"
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={errorOf("accountNumber") ? true : undefined}
          aria-describedby={describedBy(`${id}-number`, { error: errorOf("accountNumber") })}
          className={cx(FIELD_CLASS, "font-mono tracking-wide")}
        />
      </Field>
      <Field
        id={`${id}-name`}
        label="Tên chủ tài khoản"
        hint="Viết hoa không dấu đúng như ngân hàng in, ví dụ NGUYEN THI HOA."
        error={errorOf("accountName")}
      >
        <input
          id={`${id}-name`}
          name="accountName"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => setName((current) => normalizeAccountName(current))}
          autoComplete="off"
          aria-invalid={errorOf("accountName") ? true : undefined}
          aria-describedby={describedBy(`${id}-name`, {
            hint: true,
            error: errorOf("accountName"),
          })}
          className={cx(FIELD_CLASS, "uppercase")}
        />
      </Field>
      {needCode ? (
        <Field
          id={`${id}-code`}
          label="Mã xác thực"
          hint="Mã 6 số trong ứng dụng xác thực, hoặc một mã dự phòng."
        >
          <input
            id={`${id}-code`}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={20}
            aria-describedby={describedBy(`${id}-code`, { hint: true })}
            className={cx(FIELD_CLASS, "w-44 font-mono text-lg tracking-widest")}
          />
        </Field>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" icon={needCode ? KeyRound : Save} loading={pending}>
          {needCode ? "Xác nhận và lưu" : "Lưu tài khoản"}
        </Button>
      </div>
    </form>
  );
}

// ───────────── Bảng giá / Price table ─────────────

/** [VI] Một khóa trong bảng giá. / [EN] One course in the price table. */
export interface PriceCourse {
  id: string;
  code: string;
  tuitionVnd: number | null;
  priceUnit: PriceUnitId;
}

/**
 * [VI] Nút "Sửa giá" của một khóa. / [EN] The "Edit price" button of one course.
 * @req I.1
 */
export function CoursePriceButton({ course }: { course: PriceCourse }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        icon={Tags}
        onClick={() => setOpen(true)}
        aria-label={`Sửa giá ${course.code}`}
      >
        <span className="hidden sm:inline">Sửa giá</span>
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Giá khóa ${course.code}`}
        description="Giá mới chỉ áp cho lớp tạo sau. Lớp và khoản thu đã có giữ giá cũ."
      >
        {open ? <CoursePriceForm course={course} onCancel={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}

function CoursePriceForm({ course, onCancel }: { course: PriceCourse; onCancel: () => void }) {
  const [state, formAction, pending] = useActionState<PriceFormState, FormData>(
    setCoursePriceAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const id = useId();
  const [amount, setAmount] = useState(
    course.tuitionVnd !== null ? grouped(course.tuitionVnd) : "",
  );
  const [unit, setUnit] = useState<PriceUnitId>(course.priceUnit);
  const amountError = state.errors?.tuition
    ? "Nhập số tiền, ví dụ 4.500.000 (tối đa 500 triệu)."
    : undefined;
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="courseId" value={course.id} />
      {state.failure && state.failure !== "invalid" ? (
        <NoticeBox key={state.attempt} tone="danger" title="Chưa lưu được giá." live>
          {state.failure === "unavailable" ? "Thử lại sau ít phút." : "Tải lại trang rồi thử lại."}
        </NoticeBox>
      ) : null}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Tính theo</legend>
        <div className="grid grid-cols-3 gap-2">
          {PRICE_UNITS.map((value) => (
            <label
              key={value}
              className={cx(
                "flex min-h-11 cursor-pointer items-center justify-center rounded-ctl border px-2 text-sm font-semibold transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
                unit === value ? "border-brand bg-brand-soft text-ink" : "border-line text-muted",
              )}
            >
              <input
                type="radio"
                name="priceUnit"
                value={value}
                checked={unit === value}
                onChange={() => setUnit(value)}
                className="sr-only"
              />
              {PRICE_UNIT_LABEL[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        id={`${id}-amount`}
        label="Học phí (đồng)"
        optional
        hint="Bỏ trống nếu chưa đặt giá."
        error={amountError}
      >
        <input
          id={`${id}-amount`}
          name="tuition"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          onBlur={() => {
            const digits = amount.replace(/\D/g, "");
            if (digits) setAmount(grouped(Number(digits)));
          }}
          inputMode="numeric"
          autoComplete="off"
          placeholder="4.500.000"
          aria-invalid={amountError ? true : undefined}
          aria-describedby={describedBy(`${id}-amount`, { hint: true, error: amountError })}
          className={cx(FIELD_CLASS, "text-lg font-semibold tabular-nums")}
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" icon={Banknote} loading={pending}>
          Lưu giá
        </Button>
      </div>
    </form>
  );
}
