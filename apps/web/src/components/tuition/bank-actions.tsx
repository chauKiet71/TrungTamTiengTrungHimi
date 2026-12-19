/**
 * [VI] Nút và hộp thoại trên trang một giao dịch ngân hàng (I.5, I.2, G2-18), chỉ cho Chủ TT và Giáo vụ: "Gán vào đợt
 *      này" / "Trừ vào đợt này" (hỏi lại trước khi ghi tiền), "Không phải học phí" và "Đề xuất hoàn tiền" (bắt ghi lý
 *      do), "Xác nhận đã hoàn" / "Từ chối" của Chủ TT. Máy chủ kiểm lại mọi điều kiện.
 * [EN] Buttons and dialogs on one bank transaction page (I.5, I.2, G2-18), owners and staff only: "Assign here" /
 *      "Apply here" (confirm before recording money), "Not tuition" and "Propose refund" (reason required), and the
 *      owner's "Confirm refunded" / "Reject". The server re-checks everything.
 * @req I.5, I.2, 10
 */
"use client";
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
import { Ban, Check, CornerDownRight, Link2, Undo2, X } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import { useKeptSubmit } from "@/components/kept-form";
import {
  applyExcessAction,
  assignBankAction,
  decideRefundAction,
  dismissBankAction,
  proposeRefundAction,
  type BankFormState,
} from "@/lib/bank-transaction-actions";
import { noticeForBankFailure } from "@/lib/bank-transaction-messages";

/** [VI] Lời báo lỗi chung. / [EN] Shared failure notice. */
function Failure({ state }: { state: BankFormState }) {
  if (!state.failure) return null;
  const notice = noticeForBankFailure(state.failure);
  return (
    <NoticeBox key={state.attempt} tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/**
 * [VI] Nút chọn một đợt: gán giao dịch chưa khớp hoặc trừ tiền thừa vào đợt đó. Hỏi lại trước khi ghi.
 * [EN] Picks an installment: assigns an unmatched transaction or applies the excess there. Confirms first.
 * @req I.5, I.2
 */
export function PickInstallmentButton({
  bankTransactionId,
  installmentId,
  mode,
  summary,
}: {
  bankTransactionId: string;
  installmentId: string;
  mode: "assign" | "apply";
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<BankFormState, FormData>(
    mode === "assign" ? assignBankAction : applyExcessAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  const label = mode === "assign" ? "Gán vào đợt này" : "Trừ vào đợt này";
  return (
    <div className="space-y-2">
      <Failure state={state} />
      <Button
        type="button"
        size="sm"
        icon={mode === "assign" ? Link2 : CornerDownRight}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={mode === "assign" ? "Gán giao dịch vào đợt này?" : "Trừ tiền thừa vào đợt này?"}
        consequence={summary}
        confirmLabel={label}
        pending={pending}
        onConfirm={() => {
          setOpen(false);
          const data = new FormData();
          data.set("bankTransactionId", bankTransactionId);
          data.set("installmentId", installmentId);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Nút cần ghi lý do: "Không phải học phí" (giao dịch chưa khớp) hoặc "Đề xuất hoàn tiền" (tiền thừa).
 * [EN] A reason-required button: "Not tuition" (unmatched) or "Propose refund" (excess).
 * @req I.5, I.2
 */
export function NoteActionButton({
  bankTransactionId,
  kind,
  summary,
}: {
  bankTransactionId: string;
  kind: "dismiss" | "propose";
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  const dismiss = kind === "dismiss";
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={dismiss ? Ban : Undo2}
        onClick={() => setOpen(true)}
      >
        {dismiss ? "Không phải học phí" : "Đề xuất hoàn tiền"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={dismiss ? "Đánh dấu không phải tiền học phí" : "Đề xuất hoàn tiền thừa"}
        description={summary}
      >
        <NoteForm
          bankTransactionId={bankTransactionId}
          kind={kind}
          onCancel={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}

function NoteForm({
  bankTransactionId,
  kind,
  onCancel,
}: {
  bankTransactionId: string;
  kind: "dismiss" | "propose";
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<BankFormState, FormData>(
    kind === "dismiss" ? dismissBankAction : proposeRefundAction,
    { attempt: 0 },
  );
  const onSubmit = useKeptSubmit(formAction);
  const [note, setNote] = useState("");
  const id = useId();
  const dismiss = kind === "dismiss";
  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="bankTransactionId" value={bankTransactionId} />
      <Failure state={state} />
      <Field
        id={`${id}-note`}
        label="Lý do"
        hint={
          dismiss
            ? "Ví dụ: tiền ăn trưa, người ngoài chuyển nhầm. Ít nhất 5 ký tự."
            : "Ví dụ: phụ huynh chuyển trùng hai lần. Chủ trung tâm sẽ đọc lý do này."
        }
      >
        <textarea
          id={`${id}-note`}
          name="note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={300}
          required
          aria-describedby={describedBy(`${id}-note`, { hint: true })}
          className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
        />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Quay lại
        </Button>
        <Button type="submit" icon={dismiss ? Ban : Undo2} loading={pending}>
          {dismiss ? "Đánh dấu" : "Gửi Chủ TT duyệt"}
        </Button>
      </div>
    </form>
  );
}

/**
 * [VI] Chủ TT xác nhận đã chuyển hoàn tiền hoặc từ chối đề xuất. / [EN] The owner confirms the refund or rejects it.
 * @req I.5, I.1
 */
export function RefundDecision({
  bankTransactionId,
  summary,
  from = "transaction",
}: {
  bankTransactionId: string;
  summary: string;
  /** [VI] Bấm từ đâu, để quay về đúng trang. / [EN] Where it was pressed, to return there. */
  from?: "transaction" | "home";
}) {
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [state, formAction, pending] = useActionState<BankFormState, FormData>(decideRefundAction, {
    attempt: 0,
  });
  const [, startTransition] = useTransition();
  const id = useId();
  const send = (decision: "approve" | "reject", text: string) => {
    const data = new FormData();
    data.set("bankTransactionId", bankTransactionId);
    data.set("decision", decision);
    data.set("note", text);
    data.set("from", from);
    startTransition(() => formAction(data));
  };
  return (
    <div className="space-y-2">
      <Failure state={state} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" icon={Check} onClick={() => setApproving(true)}>
          Xác nhận đã hoàn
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
        title="Bạn đã chuyển hoàn số tiền này?"
        consequence={`${summary} Bấm xác nhận sau khi đã chuyển khoản hoàn cho phụ huynh/HV.`}
        confirmLabel="Xác nhận đã hoàn"
        pending={pending}
        onConfirm={() => {
          setApproving(false);
          send("approve", "");
        }}
      />
      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Từ chối đề xuất hoàn tiền"
        description="Giao dịch sẽ quay lại mục Cần xử lý để Giáo vụ chọn cách khác."
      >
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            setRejecting(false);
            send("reject", note);
          }}
        >
          <Field id={`${id}-note`} label="Lời nhắn cho Giáo vụ" optional>
            <textarea
              id={`${id}-note`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={300}
              className={cx(FIELD_CLASS, "min-h-20 py-2.5")}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRejecting(false)}
              disabled={pending}
            >
              Quay lại
            </Button>
            <Button type="submit" variant="danger" icon={X} loading={pending}>
              Từ chối
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
