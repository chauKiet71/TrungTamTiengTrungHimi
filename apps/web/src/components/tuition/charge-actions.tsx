/**
 * [VI] Nút và hộp thoại trên trang khoản thu (I.1, I.2, G2-07), chỉ cho Chủ TT và Giáo vụ: "Thu tiền mặt" (điền sẵn số
 *      còn thiếu, ghi nhận xong có biên nhận), "Gia hạn" (ngày mới + lý do), "Giảm giá" (loại, số tiền, ghi chú; báo
 *      ngay khi vượt mức Giáo vụ được tự áp và đổi nút thành "Gửi Chủ TT duyệt"), "Hủy khoản thu"/"Đề nghị hủy", và nút
 *      "Duyệt"/"Từ chối" của Chủ TT. Máy chủ kiểm lại mọi điều kiện.
 * [EN] Buttons and dialogs on the charge page (I.1, I.2, G2-07), owners and staff only: "Record cash" (prefilled with
 *      what is owed; a receipt follows), "Extend" (new date + reason), "Discount" (kind, amount, note; warns at once
 *      when over the staff limit and turns into "Send for approval"), "Void"/"Propose void", and the owner's
 *      "Approve"/"Reject". The server re-checks everything.
 * @req I.1, I.2, 10
 */
"use client";
import type { DiscountKindId } from "@ttt/domain/tuition/client";
import { DISCOUNT_KINDS } from "@ttt/domain/tuition/client";
import {
  Button,
  ConfirmDialog,
  describedBy,
  Dialog,
  Field,
  FIELD_CLASS,
  NoticeBox,
  cx,
} from "@ttt/ui";
import { BadgePercent, Ban, Banknote, CalendarClock, Check, Send, X } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  decideAction,
  discountAction,
  extendAction,
  recordCashAction,
  voidAction,
  type TuitionFormState,
} from "@/lib/tuition-actions";
import {
  DISCOUNT_KIND,
  formatVnd,
  noticeForTuitionFailure,
  percentText,
} from "@/lib/tuition-messages";

/** [VI] Lời báo lỗi chung. / [EN] Shared failure notice. */
function Failure({ state }: { state: TuitionFormState }) {
  if (!state.failure) return null;
  const notice = noticeForTuitionFailure(state.failure);
  return (
    <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/** [VI] Viết số tiền kiểu "1.500.000" để điền sẵn. / [EN] Writes "1.500.000" for prefilling. */
const grouped = (amount: number) => new Intl.NumberFormat("vi-VN").format(amount);

/** [VI] Đọc tạm số tiền đang gõ (chỉ để gợi ý). / [EN] Loosely reads a typed amount (hints only). */
const typedAmount = (text: string) => {
  const digits = text.replace(/\D/g, "");
  return digits ? Number(digits) : 0;
};

/** [VI] Hai nút cuối form. / [EN] The form's footer buttons. */
function FormButtons({
  onCancel,
  pending,
  label,
  icon,
  danger = false,
}: {
  onCancel: () => void;
  pending: boolean;
  label: string;
  icon: typeof Check;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
        Quay lại
      </Button>
      <Button type="submit" variant={danger ? "danger" : "primary"} icon={icon} loading={pending}>
        {label}
      </Button>
    </div>
  );
}

// ───────────── Thu tiền mặt / Cash ─────────────

/**
 * [VI] Nút "Thu tiền mặt" của một đợt. / [EN] The "Record cash" button of one installment.
 * @req I.2
 */
export function CashButton({
  chargeId,
  installmentId,
  label,
  remainingVnd,
}: {
  chargeId: string;
  installmentId: string;
  label: string;
  remainingVnd: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" icon={Banknote} onClick={() => setOpen(true)}>
        Thu tiền mặt
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Thu tiền mặt"
        description={`${label} · còn thiếu ${formatVnd(remainingVnd)}`}
      >
        <CashForm
          chargeId={chargeId}
          installmentId={installmentId}
          remainingVnd={remainingVnd}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

function CashForm({
  chargeId,
  installmentId,
  remainingVnd,
  onCancel,
}: {
  chargeId: string;
  installmentId: string;
  remainingVnd: number;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<TuitionFormState, FormData>(
    recordCashAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [amount, setAmount] = useState(grouped(remainingVnd));
  const [note, setNote] = useState("");
  const id = useId();
  const typed = typedAmount(amount);
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="chargeId" value={chargeId} />
      <input type="hidden" name="installmentId" value={installmentId} />
      <Failure state={state} />
      <Field
        id={`${id}-amount`}
        label="Số tiền nhận (đồng)"
        hint={
          typed > 0 && typed < remainingVnd
            ? `Đóng một phần: còn thiếu ${formatVnd(remainingVnd - typed)} sau lần này.`
            : "Mặc định là đủ số còn thiếu của đợt."
        }
      >
        <input
          id={`${id}-amount`}
          name="amount"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          required
          aria-describedby={describedBy(`${id}-amount`, { hint: true })}
          className={cx(FIELD_CLASS, "text-lg font-semibold tabular-nums")}
        />
      </Field>
      <Field id={`${id}-note`} label="Ghi chú" optional hint="Chỉ Chủ TT và Giáo vụ thấy.">
        <input
          id={`${id}-note`}
          name="note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={200}
          placeholder="Ví dụ: mẹ đóng hộ"
          aria-describedby={describedBy(`${id}-note`, { hint: true })}
          className={FIELD_CLASS}
        />
      </Field>
      <FormButtons onCancel={onCancel} pending={pending} label="Ghi nhận" icon={Check} />
    </form>
  );
}

// ───────────── Gia hạn / Extend ─────────────

/**
 * [VI] Nút "Gia hạn" của một đợt. / [EN] The "Extend" button of one installment.
 * @req I.2, I.4
 */
export function ExtendButton({
  chargeId,
  installmentId,
  label,
  dueOn,
  minDate,
}: {
  chargeId: string;
  installmentId: string;
  label: string;
  /** [VI] Hạn hiện tại "YYYY-MM-DD". / [EN] Current due date. */
  dueOn: string;
  /** [VI] Ngày sớm nhất chọn được. / [EN] Earliest pickable day. */
  minDate: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={CalendarClock}
        onClick={() => setOpen(true)}
      >
        Gia hạn
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Gia hạn đợt đóng"
        description={label}
      >
        <ExtendForm
          chargeId={chargeId}
          installmentId={installmentId}
          dueOn={dueOn}
          minDate={minDate}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

function ExtendForm({
  chargeId,
  installmentId,
  dueOn,
  minDate,
  onCancel,
}: {
  chargeId: string;
  installmentId: string;
  dueOn: string;
  minDate: string;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<TuitionFormState, FormData>(extendAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(formAction);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const id = useId();
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="chargeId" value={chargeId} />
      <input type="hidden" name="installmentId" value={installmentId} />
      <Failure state={state} />
      <Field
        id={`${id}-date`}
        label="Hạn mới"
        hint={`Hạn hiện tại ${dueOn.split("-").reverse().join("/")}. Tối đa 180 ngày tính từ hôm nay.`}
      >
        <input
          id={`${id}-date`}
          type="date"
          name="dueOn"
          value={date}
          min={minDate}
          onChange={(event) => setDate(event.target.value)}
          required
          aria-describedby={describedBy(`${id}-date`, { hint: true })}
          className={FIELD_CLASS}
        />
      </Field>
      <Field id={`${id}-reason`} label="Lý do" hint="Ví dụ: phụ huynh xin lùi tới cuối tháng.">
        <textarea
          id={`${id}-reason`}
          name="reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          required
          aria-describedby={describedBy(`${id}-reason`, { hint: true })}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <FormButtons onCancel={onCancel} pending={pending} label="Gia hạn" icon={CalendarClock} />
    </form>
  );
}

// ───────────── Giảm giá / Discount ─────────────

/**
 * [VI] Nút "Giảm giá" của khoản thu, báo ngay khi vượt mức Giáo vụ được tự áp.
 * [EN] The charge's "Discount" button, warning at once when over the staff limit.
 * @req I.1, I.2
 */
export function DiscountButton(props: {
  chargeId: string;
  listPriceVnd: number;
  discountVnd: number;
  remainingVnd: number;
  staffLimitLeftVnd: number;
  staffLimitPercent: number;
  /** [VI] % giảm gợi ý theo loại (G2-12). / [EN] Suggested % per kind (G2-12). */
  presets: Partial<Record<DiscountKindId, number>>;
  isOwner: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" icon={BadgePercent} onClick={() => setOpen(true)}>
        Giảm giá
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Giảm giá"
        description={`Giá gốc ${formatVnd(props.listPriceVnd)} · còn phải đóng ${formatVnd(props.remainingVnd)}`}
      >
        <DiscountForm {...props} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function DiscountForm({
  chargeId,
  listPriceVnd,
  discountVnd,
  remainingVnd,
  staffLimitLeftVnd,
  staffLimitPercent,
  presets,
  isOwner,
  onCancel,
}: {
  chargeId: string;
  listPriceVnd: number;
  discountVnd: number;
  remainingVnd: number;
  staffLimitLeftVnd: number;
  staffLimitPercent: number;
  presets: Partial<Record<DiscountKindId, number>>;
  isOwner: boolean;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<TuitionFormState, FormData>(discountAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(formAction);
  const [kind, setKind] = useState<DiscountKindId>("PAY_ONCE");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const id = useId();
  const typed = typedAmount(amount);
  const overLimit = !isOwner && typed > staffLimitLeftVnd;
  // [VI] Mức gợi ý của loại đang chọn, tròn nghìn, không quá số còn phải đóng.
  // [EN] The suggestion for the chosen kind, rounded to thousands, capped at what is owed.
  const presetPercent = presets[kind] ?? 0;
  const presetVnd =
    presetPercent > 0
      ? Math.min(remainingVnd, Math.round((listPriceVnd * presetPercent) / 100 / 1000) * 1000)
      : 0;
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="chargeId" value={chargeId} />
      <Failure state={state} />
      <Field id={`${id}-kind`} label="Loại giảm giá">
        <select
          id={`${id}-kind`}
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as DiscountKindId)}
          className={FIELD_CLASS}
        >
          {DISCOUNT_KINDS.map((value) => (
            <option key={value} value={value}>
              {DISCOUNT_KIND[value]}
            </option>
          ))}
        </select>
      </Field>
      {presetVnd > 0 ? (
        <button
          type="button"
          onClick={() => setAmount(grouped(presetVnd))}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold transition-colors duration-150 hover:bg-surface-2"
        >
          <BadgePercent className="size-4 text-brand" aria-hidden />
          {`Theo cài đặt: ${String(presetPercent)}% = ${formatVnd(presetVnd)}`}
        </button>
      ) : null}
      <Field
        id={`${id}-amount`}
        label="Số tiền giảm (đồng)"
        hint={
          typed > 0
            ? `Tổng giảm sau lần này: ${formatVnd(discountVnd + typed)} (${percentText(discountVnd + typed, listPriceVnd)} giá gốc).`
            : isOwner
              ? "Chủ trung tâm áp được mọi mức."
              : `Bạn tự áp được thêm tối đa ${formatVnd(staffLimitLeftVnd)} (mức ${String(staffLimitPercent)}% giá gốc).`
        }
      >
        <input
          id={`${id}-amount`}
          name="amount"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          required
          aria-describedby={describedBy(`${id}-amount`, { hint: true })}
          className={cx(FIELD_CLASS, "text-lg font-semibold tabular-nums")}
        />
      </Field>
      {typed > remainingVnd ? (
        <NoticeBox tone="warning" title="Lớn hơn số còn phải đóng.">
          Chỉ giảm được tối đa {formatVnd(remainingVnd)}.
        </NoticeBox>
      ) : overLimit ? (
        <NoticeBox tone="info" title="Vượt mức bạn được tự áp.">
          Yêu cầu sẽ gửi Chủ trung tâm duyệt. Ghi lý do bên dưới.
        </NoticeBox>
      ) : null}
      <Field
        id={`${id}-note`}
        label={overLimit ? "Lý do" : "Ghi chú"}
        optional={!overLimit}
        hint={overLimit ? "Bắt buộc, ít nhất 5 ký tự." : "Ví dụ: em ruột của HV Lê An."}
      >
        <textarea
          id={`${id}-note`}
          name="note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={200}
          required={overLimit}
          aria-describedby={describedBy(`${id}-note`, { hint: true })}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <FormButtons
        onCancel={onCancel}
        pending={pending}
        label={overLimit ? "Gửi Chủ TT duyệt" : "Áp giảm giá"}
        icon={overLimit ? Send : BadgePercent}
      />
    </form>
  );
}

// ───────────── Hủy khoản thu / Void ─────────────

/**
 * [VI] Nút "Hủy khoản thu" (Chủ TT) hoặc "Đề nghị hủy" (Giáo vụ). / [EN] "Void" (owner) or "Propose void" (staff).
 * @req I.1, I.2
 */
export function VoidButton({ chargeId, direct }: { chargeId: string; direct: boolean }) {
  const [open, setOpen] = useState(false);
  const label = direct ? "Hủy khoản thu" : "Đề nghị hủy";
  return (
    <>
      <Button type="button" variant="danger-soft" icon={Ban} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={direct ? "Hủy khoản thu này?" : "Đề nghị hủy khoản thu"}
        description={
          direct
            ? "HV sẽ không còn thấy khoản này. Không hoàn tác được."
            : "Chủ trung tâm duyệt thì khoản thu mới bị hủy."
        }
      >
        <VoidForm chargeId={chargeId} label={label} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function VoidForm({
  chargeId,
  label,
  onCancel,
}: {
  chargeId: string;
  label: string;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<TuitionFormState, FormData>(voidAction, {
    attempt: 0,
  });
  const onSubmit = useKeptSubmit(formAction);
  const [reason, setReason] = useState("");
  const id = useId();
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="chargeId" value={chargeId} />
      <Failure state={state} />
      <Field id={`${id}-reason`} label="Lý do" hint="Ví dụ: xếp nhầm lớp, HV không học nữa.">
        <textarea
          id={`${id}-reason`}
          name="reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          required
          aria-describedby={describedBy(`${id}-reason`, { hint: true })}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <FormButtons onCancel={onCancel} pending={pending} label={label} icon={Ban} danger />
    </form>
  );
}

// ───────────── Duyệt / Decide ─────────────

/**
 * [VI] Nút "Duyệt" và "Từ chối" của Chủ TT cho một yêu cầu. / [EN] The owner's "Approve" and "Reject" for a request.
 * @req I.1
 */
export function DecideButtons({
  approvalId,
  chargeId,
  from,
  summary,
}: {
  approvalId: string;
  chargeId: string;
  from: "queue" | "charge" | "home";
  summary: string;
}) {
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [state, formAction, pending] = useActionState<TuitionFormState, FormData>(decideAction, {
    attempt: 0,
  });
  const [, startTransition] = useTransition();
  const send = (decision: "approve" | "reject", note = "") => {
    const data = new FormData();
    data.set("approvalId", approvalId);
    data.set("chargeId", chargeId);
    data.set("from", from);
    data.set("decision", decision);
    data.set("note", note);
    startTransition(() => formAction(data));
  };
  return (
    <div className="space-y-2">
      <Failure state={state} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" icon={Check} onClick={() => setApproving(true)}>
          Duyệt
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={X}
          onClick={() => setRejecting(true)}
        >
          Từ chối
        </Button>
      </div>
      <ConfirmDialog
        open={approving}
        onClose={() => setApproving(false)}
        title="Duyệt yêu cầu này?"
        consequence={summary}
        confirmLabel="Duyệt"
        pending={pending}
        onConfirm={() => {
          setApproving(false);
          send("approve");
        }}
      />
      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Từ chối yêu cầu"
        description={summary}
      >
        <RejectForm
          pending={pending}
          onCancel={() => setRejecting(false)}
          onReject={(note) => {
            setRejecting(false);
            send("reject", note);
          }}
        />
      </Dialog>
    </div>
  );
}

function RejectForm({
  pending,
  onCancel,
  onReject,
}: {
  pending: boolean;
  onCancel: () => void;
  onReject: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const id = useId();
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        onReject(note);
      }}
    >
      <Field id={`${id}-note`} label="Lời nhắn cho Giáo vụ" optional>
        <textarea
          id={`${id}-note`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={200}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <FormButtons onCancel={onCancel} pending={pending} label="Từ chối" icon={X} danger />
    </form>
  );
}
