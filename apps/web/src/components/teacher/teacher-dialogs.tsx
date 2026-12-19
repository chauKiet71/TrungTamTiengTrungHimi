/**
 * [VI] Các nút và hộp thoại trên hồ sơ GV (3C, G2-02): mở file qua link tạm, thêm/xóa bằng cấp, lưu hợp đồng (bắt buộc
 *      tick điều khoản không lôi kéo HV), đặt mức lương. Ô giữ giá trị khi lưu lỗi, lỗi hiện ngay dưới ô. File được báo
 *      trước nếu quá 10 MB; máy chủ vẫn kiểm lại loại file theo nội dung.
 * [EN] Buttons and dialogs on the teacher profile (3C, G2-02): open files through temporary links, add/remove
 *      qualifications, save contracts (the no-poaching clause must be ticked), set pay. Fields keep their values on a
 *      failed save and errors show under each field. Files over 10 MB are flagged early; the server still checks the
 *      type by content.
 * @req 3C, 1, 9, 10
 */
"use client";
import {
  CONTRACT_KINDS,
  MAX_SCAN_BYTES,
  PAY_UNITS,
  parseVndAmount,
  QUALIFICATION_KINDS,
  TEACHER_LIMITS,
} from "@ttt/domain/teachers/client";
import {
  Button,
  ConfirmDialog,
  cx,
  describedBy,
  Dialog,
  Field,
  FIELD_CLASS,
  NoticeBox,
} from "@ttt/ui";
import { Eye, FilePlus2, FileUp, Plus, Trash2, Wallet } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  addContractAction,
  addQualificationAction,
  openTeacherFileAction,
  removeQualificationAction,
  setPayRateAction,
  type TeacherFormState,
} from "@/lib/teacher-actions";
import {
  CONTRACT_KIND,
  formatVnd,
  noticeForTeacherFailure,
  PAY_UNIT,
  QUALIFICATION_KIND,
  teacherFieldError,
  type ContractKindKey,
  type PayUnitKey,
  type QualificationKindKey,
} from "@/lib/teacher-messages";

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/** [VI] Trạng thái form và lỗi theo ô. / [EN] Form state and per-field errors. */
function useTeacherForm(
  action: (state: TeacherFormState, form: FormData) => Promise<TeacherFormState>,
) {
  const [state, formAction, pending] = useActionState<TeacherFormState, FormData>(action, {
    attempt: 0,
  });
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state.failure?.reason === "invalid" ? state.failure.errors : {};
  const notice = state.failure ? noticeForTeacherFailure(state.failure) : undefined;
  const errorOf = (key: string) => (errors[key] ? teacherFieldError(key, errors[key]) : undefined);
  useEffect(() => {
    if (state.attempt === 0) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state.attempt]);
  const onSubmit = useKeptSubmit(formAction);
  return { onSubmit, pending, notice, errorOf, formRef };
}

/** [VI] Hộp báo lỗi đầu form. / [EN] The error notice at the top of a form. */
function FormNotice({
  notice,
}: {
  notice: ReturnType<typeof noticeForTeacherFailure> | undefined;
}) {
  return notice ? (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  ) : null;
}

/**
 * [VI] Nút mở file (hợp đồng hoặc scan bằng cấp) qua link tạm 5 phút. Mỗi lần bấm máy chủ ghi nhật ký.
 * [EN] Opens a file (contract or qualification scan) through a 5-minute link. Every click is audited by the server.
 * @req 3C, 9
 */
export function OpenFileButton({
  teacherId,
  documentId,
  kind,
  label,
}: {
  teacherId: string;
  documentId: string;
  kind: "contract" | "qualification";
  label: string;
}) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const open = () => {
    // [VI] Mở tab trước khi chờ máy chủ để trình duyệt không chặn cửa sổ bật lên.
    // [EN] Open the tab before awaiting the server so the browser does not block the pop-up.
    const tab = window.open("", "_blank");
    startTransition(async () => {
      const result = await openTeacherFileAction({ teacherId, documentId, kind });
      if (result.ok && tab) {
        tab.opener = null;
        tab.location.href = result.url;
        setFailed(false);
      } else {
        tab?.close();
        setFailed(true);
      }
    });
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={Eye}
        loading={pending}
        onClick={open}
      >
        {label}
      </Button>
      {failed ? (
        <span role="alert" className="text-sm text-danger">
          Không mở được file. Thử lại sau.
        </span>
      ) : null}
    </span>
  );
}

/** [VI] Ô chọn file có báo tên, dung lượng và lỗi quá cỡ. / [EN] File picker showing name, size and oversize errors. */
function FilePicker({
  id,
  label,
  optional = false,
  error,
}: {
  id: string;
  label: string;
  optional?: boolean;
  error?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const tooLarge = file !== null && file.size > MAX_SCAN_BYTES;
  const shownError = tooLarge ? "File quá 10 MB, chọn file nhỏ hơn." : error;
  return (
    <Field
      id={id}
      label={label}
      optional={optional}
      hint="PDF, JPG, PNG hoặc WebP, tối đa 10 MB. Chụp bằng điện thoại cũng được."
      error={shownError}
    >
      <input
        id={id}
        name="file"
        type="file"
        accept={ACCEPT}
        className="peer sr-only"
        aria-invalid={shownError ? true : undefined}
        aria-describedby={describedBy(id, { hint: true, error: shownError })}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <label
        htmlFor={id}
        className={cx(
          "flex min-h-14 cursor-pointer items-center gap-3 rounded-ctl border border-dashed px-3.5 py-2.5 transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-brand hover:bg-surface-2",
          shownError ? "border-danger" : "border-line",
        )}
      >
        <FileUp className="size-5 shrink-0 text-brand" aria-hidden />
        <span className="min-w-0 text-sm">
          {file ? (
            <>
              <span className="block truncate font-semibold">{file.name}</span>
              <span className="text-muted tabular-nums">
                {(file.size / 1024 / 1024).toFixed(1).replace(".", ",")} MB
              </span>
            </>
          ) : (
            <span className="font-semibold text-brand">Chọn file</span>
          )}
        </span>
      </label>
    </Field>
  );
}

/** [VI] Nút gửi và hủy ở cuối hộp thoại. / [EN] Submit and cancel buttons at the end of a dialog. */
function DialogButtons({
  pending,
  label,
  onCancel,
}: {
  pending: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
        Quay lại
      </Button>
      <Button type="submit" loading={pending}>
        {label}
      </Button>
    </div>
  );
}

/**
 * [VI] Nút và hộp "Thêm bằng cấp". / [EN] The "Add qualification" button and dialog.
 * @req 3C
 */
export function AddQualificationDialog({ teacherId, today }: { teacherId: string; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" icon={Plus} onClick={() => setOpen(true)}>
        Thêm bằng cấp
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Thêm bằng cấp, chứng chỉ"
        description="Ví dụ HSK 6, HSKK Cao cấp, bằng cử nhân Ngôn ngữ Trung."
      >
        <QualificationForm teacherId={teacherId} today={today} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** [VI] Form thêm bằng cấp. / [EN] The add-qualification form. */
function QualificationForm({
  teacherId,
  today,
  onCancel,
}: {
  teacherId: string;
  today: string;
  onCancel: () => void;
}) {
  const { onSubmit, pending, notice, errorOf, formRef } = useTeacherForm(addQualificationAction);
  const id = useId();
  const [values, setValues] = useState({
    kind: "HSK",
    title: "",
    level: "",
    issuer: "",
    issuedOn: "",
    expiresOn: "",
  });
  const text = (name: keyof typeof values, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input
      id={`${id}-${name}`}
      name={name}
      value={values[name]}
      onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
      aria-invalid={errorOf(name) ? true : undefined}
      aria-describedby={describedBy(`${id}-${name}`, { error: errorOf(name) })}
      className={FIELD_CLASS}
      {...props}
    />
  );
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="teacherId" value={teacherId} />
      <FormNotice notice={notice} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={`${id}-kind`} label="Loại" error={errorOf("kind")}>
          <select
            id={`${id}-kind`}
            name="kind"
            value={values.kind}
            onChange={(event) => setValues((current) => ({ ...current, kind: event.target.value }))}
            className={FIELD_CLASS}
          >
            {QUALIFICATION_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {QUALIFICATION_KIND[kind as QualificationKindKey]}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${id}-level`} label="Cấp độ / điểm" optional error={errorOf("level")}>
          {text("level", {
            maxLength: TEACHER_LIMITS.qualificationLevel,
            placeholder: "HSK 6 · 268/300",
          })}
        </Field>
      </div>
      <Field id={`${id}-title`} label="Tên bằng cấp" error={errorOf("title")}>
        {text("title", {
          maxLength: TEACHER_LIMITS.qualificationTitle,
          required: true,
          autoComplete: "off",
          placeholder: "Chứng chỉ HSK cấp 6",
        })}
      </Field>
      <Field id={`${id}-issuer`} label="Nơi cấp" optional error={errorOf("issuer")}>
        {text("issuer", { maxLength: TEACHER_LIMITS.issuer, autoComplete: "off" })}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={`${id}-issuedOn`} label="Ngày cấp" optional error={errorOf("issuedOn")}>
          {text("issuedOn", { type: "date", max: today })}
        </Field>
        <Field id={`${id}-expiresOn`} label="Ngày hết hạn" optional error={errorOf("expiresOn")}>
          {text("expiresOn", { type: "date", min: values.issuedOn || undefined })}
        </Field>
      </div>
      <FilePicker id={`${id}-file`} label="Bản scan" optional />
      <DialogButtons pending={pending} label="Thêm bằng cấp" onCancel={onCancel} />
    </form>
  );
}

/**
 * [VI] Nút xóa một bằng cấp nhập nhầm, có hỏi lại. / [EN] Removes a mistyped qualification, after confirming.
 * @req 3C
 */
export function RemoveQualificationButton({
  teacherId,
  qualificationId,
  title,
}: {
  teacherId: string;
  qualificationId: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<TeacherFormState, FormData>(
    removeQualificationAction,
    { attempt: 0 },
  );
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={formAction}>
      <input type="hidden" name="teacherId" value={teacherId} />
      <input type="hidden" name="qualificationId" value={qualificationId} />
      <Button
        type="button"
        size="sm"
        variant="ghost"
        icon={Trash2}
        aria-label={`Xóa ${title}`}
        onClick={() => setOpen(true)}
      >
        <span className="sr-only sm:not-sr-only">Xóa</span>
      </Button>
      {state.failure ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {noticeForTeacherFailure(state.failure).title}
        </p>
      ) : null}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => formRef.current?.requestSubmit()}
        title={`Xóa “${title}”?`}
        consequence="Bằng cấp và bản scan (nếu có) bị xóa khỏi hồ sơ. Việc xóa được ghi vào nhật ký."
        confirmLabel="Xóa bằng cấp"
        danger
        pending={pending}
      />
    </form>
  );
}

/**
 * [VI] Nút và hộp "Lưu hợp đồng" (chỉ Chủ TT). / [EN] The "Save contract" button and dialog (owners only).
 * @req 3C, 1
 */
export function AddContractDialog({ teacherId, today }: { teacherId: string; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" icon={FilePlus2} onClick={() => setOpen(true)}>
        Lưu hợp đồng mới
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Lưu bản hợp đồng"
        description="Hợp đồng cũ vẫn giữ trong lịch sử. Chỉ Chủ TT và GV này mở được file."
      >
        <ContractForm teacherId={teacherId} today={today} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

/** [VI] Form lưu hợp đồng. / [EN] The save-contract form. */
function ContractForm({
  teacherId,
  today,
  onCancel,
}: {
  teacherId: string;
  today: string;
  onCancel: () => void;
}) {
  const { onSubmit, pending, notice, errorOf, formRef } = useTeacherForm(addContractAction);
  const id = useId();
  const [values, setValues] = useState({
    kind: "PART_TIME",
    startsOn: today,
    endsOn: "",
    note: "",
  });
  const [clause, setClause] = useState(false);
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));
  const clauseError = errorOf("nonSolicitation");
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="teacherId" value={teacherId} />
      <FormNotice notice={notice} />
      <Field id={`${id}-kind`} label="Loại hợp đồng" error={errorOf("kind")}>
        <select
          id={`${id}-kind`}
          name="kind"
          value={values.kind}
          onChange={set("kind")}
          className={FIELD_CLASS}
        >
          {CONTRACT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {CONTRACT_KIND[kind as ContractKindKey]}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={`${id}-startsOn`} label="Ngày bắt đầu" error={errorOf("startsOn")}>
          <input
            id={`${id}-startsOn`}
            name="startsOn"
            type="date"
            required
            value={values.startsOn}
            onChange={set("startsOn")}
            aria-invalid={errorOf("startsOn") ? true : undefined}
            className={FIELD_CLASS}
          />
        </Field>
        <Field
          id={`${id}-endsOn`}
          label="Ngày kết thúc"
          optional
          hint="Để trống nếu không thời hạn."
          error={errorOf("endsOn")}
        >
          <input
            id={`${id}-endsOn`}
            name="endsOn"
            type="date"
            min={values.startsOn || undefined}
            value={values.endsOn}
            onChange={set("endsOn")}
            aria-invalid={errorOf("endsOn") ? true : undefined}
            aria-describedby={describedBy(`${id}-endsOn`, { hint: true, error: errorOf("endsOn") })}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <FilePicker id={`${id}-file`} label="Bản scan hợp đồng đã ký" />
      <div
        className={cx(
          "rounded-ctl border px-3.5 py-3",
          clauseError ? "border-danger bg-danger-soft" : "border-line bg-surface-2",
        )}
      >
        <label htmlFor={`${id}-clause`} className="flex cursor-pointer items-start gap-3">
          <input
            id={`${id}-clause`}
            name="nonSolicitation"
            type="checkbox"
            value="1"
            checked={clause}
            onChange={(event) => setClause(event.target.checked)}
            aria-invalid={clauseError ? true : undefined}
            aria-describedby={clauseError ? `${id}-clause-error` : undefined}
            className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
          />
          <span className="text-[15px]">
            <span className="font-semibold">Hợp đồng có điều khoản cam kết</span>
            <span className="block text-sm text-muted">
              GV không lôi kéo học viên và không trao đổi số điện thoại hay kênh liên lạc riêng với
              học viên.
            </span>
          </span>
        </label>
        {clauseError ? (
          <p id={`${id}-clause-error`} className="mt-2 text-sm font-medium text-danger">
            {clauseError}
          </p>
        ) : null}
      </div>
      <Field id={`${id}-note`} label="Ghi chú" optional error={errorOf("note")}>
        <input
          id={`${id}-note`}
          name="note"
          maxLength={TEACHER_LIMITS.contractNote}
          value={values.note}
          onChange={set("note")}
          className={FIELD_CLASS}
        />
      </Field>
      <DialogButtons pending={pending} label="Lưu hợp đồng" onCancel={onCancel} />
    </form>
  );
}

/**
 * [VI] Nút và hộp "Đặt mức lương" (chỉ Chủ TT). Hiện ngay số tiền đã đọc được ("180.000 đ/giờ") để tránh gõ thừa số 0.
 * [EN] The "Set pay" button and dialog (owners only). Shows the amount as understood ("180.000 đ/giờ") right away to
 *      catch an extra zero.
 * @req 3C
 */
export function SetPayDialog({
  teacherId,
  today,
  current,
}: {
  teacherId: string;
  today: string;
  current: { unit: PayUnitKey; amountVnd: number } | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" icon={Wallet} onClick={() => setOpen(true)}>
        {current ? "Đổi mức lương" : "Đặt mức lương"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={current ? "Đổi mức lương" : "Đặt mức lương"}
        description="Mức mới áp dụng từ ngày bạn chọn; các mức cũ vẫn giữ để tính lương những buổi trước đó."
      >
        <PayForm
          teacherId={teacherId}
          today={today}
          current={current}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

/** [VI] Form đặt lương. / [EN] The pay form. */
function PayForm({
  teacherId,
  today,
  current,
  onCancel,
}: {
  teacherId: string;
  today: string;
  current: { unit: PayUnitKey; amountVnd: number } | null;
  onCancel: () => void;
}) {
  const { onSubmit, pending, notice, errorOf, formRef } = useTeacherForm(setPayRateAction);
  const id = useId();
  const [unit, setUnit] = useState<PayUnitKey>(current?.unit ?? "SESSION");
  const [amount, setAmount] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [note, setNote] = useState("");
  const parsed = amount.trim() ? parseVndAmount(amount) : null;
  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="teacherId" value={teacherId} />
      <FormNotice notice={notice} />
      <fieldset>
        <legend className="text-[15px] font-semibold">Tính lương</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {PAY_UNITS.map((option) => (
            <label
              key={option}
              className={cx(
                "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-ctl border px-3.5 transition-colors duration-150",
                unit === option ? "border-primary bg-surface-2" : "border-line hover:bg-surface-2",
              )}
            >
              <input
                type="radio"
                name="unit"
                value={option}
                checked={unit === option}
                onChange={() => setUnit(option as PayUnitKey)}
                className="size-4 accent-[var(--primary)]"
              />
              <span className="font-semibold">{PAY_UNIT[option as PayUnitKey].label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        id={`${id}-amount`}
        label={`Số tiền mỗi ${PAY_UNIT[unit].per}`}
        hint={parsed ? `= ${formatVnd(parsed)}/${PAY_UNIT[unit].per}` : "Ví dụ 180.000"}
        error={errorOf("amount")}
      >
        <input
          id={`${id}-amount`}
          name="amount"
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-invalid={errorOf("amount") ? true : undefined}
          aria-describedby={describedBy(`${id}-amount`, { hint: true, error: errorOf("amount") })}
          className={cx(FIELD_CLASS, "tabular-nums")}
        />
      </Field>
      <Field
        id={`${id}-effectiveFrom`}
        label="Áp dụng từ ngày"
        hint="Chọn đúng ngày đã có mức thì mức đó được thay (dùng khi gõ nhầm)."
        error={errorOf("effectiveFrom")}
      >
        <input
          id={`${id}-effectiveFrom`}
          name="effectiveFrom"
          type="date"
          value={effectiveFrom}
          onChange={(event) => setEffectiveFrom(event.target.value)}
          aria-invalid={errorOf("effectiveFrom") ? true : undefined}
          aria-describedby={describedBy(`${id}-effectiveFrom`, {
            hint: true,
            error: errorOf("effectiveFrom"),
          })}
          className={FIELD_CLASS}
        />
      </Field>
      <Field id={`${id}-note`} label="Ghi chú" optional error={errorOf("note")}>
        <input
          id={`${id}-note`}
          name="note"
          maxLength={TEACHER_LIMITS.payNote}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ví dụ: tăng lương sau 1 năm"
          className={FIELD_CLASS}
        />
      </Field>
      <DialogButtons pending={pending} label="Lưu mức lương" onCancel={onCancel} />
    </form>
  );
}
