/**
 * [VI] Form và nút của phần học vụ (mục R, G2-21): chọn lớp để chuyển (mỗi lớp kèm số tiền đóng thêm hoặc dư), bảo lưu
 *      N tháng, nghỉ học kèm số tiền hoàn (bỏ trống = số gợi ý), chọn lớp để quay lại, Chủ TT duyệt/từ chối hoàn, Giáo vụ
 *      ghi nhận đã chi. Việc đổi tiền đều hỏi lại một lần, nói rõ hệ quả. Máy chủ kiểm lại mọi điều kiện.
 * [EN] Forms and buttons for academic moves (section R, G2-21): pick a class to transfer into (each with its top-up or
 *      surplus), reserve for N months, withdraw with a refund amount (blank = suggestion), pick a class to resume, owners
 *      approve/reject refunds, staff record payouts. Every money change asks once, stating the consequence. The server
 *      re-checks everything.
 * @req R, 10
 */
"use client";
import { Badge, Button, ConfirmDialog, describedBy, Field, FIELD_CLASS, NoticeBox } from "@ttt/ui";
import { ArrowLeftRight, BadgeCheck, PauseCircle, Check, LogOut, Undo2, X } from "lucide-react";
import { useActionState, useId, useState, useTransition } from "react";
import {
  decideRefundAction,
  payRefundAction,
  reserveAction,
  resumeAction,
  transferAction,
  withdrawAction,
  type MoveFormState,
  type RefundActionState,
} from "@/lib/academic-actions";
import {
  noticeForMoveFailure,
  noticeForRefundFailure,
  quoteSummary,
  type QuoteLike,
} from "@/lib/academic-messages";
import { formatVnd } from "@/lib/tuition-messages";

/** [VI] Lời báo khi thao tác học vụ không được. / [EN] Move failure notice. */
function MoveFailureNotice({ state }: { state: MoveFormState }) {
  if (!state.failure) return null;
  const notice = noticeForMoveFailure(state.failure);
  return (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/** [VI] Lời báo khi thao tác hoàn phí không được. / [EN] Refund failure notice. */
function RefundFailureNotice({ state }: { state: RefundActionState }) {
  if (!state.failure) return null;
  const notice = noticeForRefundFailure(state.failure);
  return (
    <NoticeBox tone={notice.tone} title={notice.title} live>
      {notice.body}
    </NoticeBox>
  );
}

/** [VI] Một lớp có thể chọn, kèm báo giá. / [EN] A selectable class with its quote. */
export interface ClassChoice {
  classId: string;
  name: string;
  courseName: string;
  statusLabel: string;
  seatsLeft: number;
  remainingSessions: number;
  quote: QuoteLike;
}

/** [VI] Danh sách lớp dạng nút chọn, mỗi lớp một thẻ. / [EN] A radio list of classes, one card each. */
function ClassPicker({
  name,
  choices,
  value,
  onChange,
  legend,
}: {
  name: string;
  choices: readonly ClassChoice[];
  value: string;
  onChange: (classId: string) => void;
  legend: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold text-ink">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {choices.map((choice) => {
          const checked = value === choice.classId;
          const extra = choice.quote.topUpVnd > 0;
          return (
            <label
              key={choice.classId}
              className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-card border p-3 transition-colors duration-150 ${
                checked
                  ? "border-brand bg-brand-soft"
                  : "border-line bg-surface hover:border-ink/30"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={choice.classId}
                checked={checked}
                onChange={() => onChange(choice.classId)}
                className="mt-1 size-5 cursor-pointer accent-brand"
              />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block font-semibold text-ink">{choice.name}</span>
                <span className="block text-sm text-muted">
                  {choice.courseName} · {choice.statusLabel} · còn {choice.seatsLeft} chỗ
                </span>
                <span className="block text-sm text-muted tabular-nums">
                  {choice.remainingSessions} buổi còn lại · {formatVnd(choice.quote.newCostVnd)}
                </span>
                <Badge tone={extra ? "warning" : "success"}>{quoteSummary(choice.quote)}</Badge>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * [VI] Form chuyển lớp: chọn lớp, hỏi lại, chuyển. / [EN] The transfer form: pick, confirm, move.
 * @req R
 */
export function TransferForm({
  enrollmentId,
  studentName,
  choices,
}: {
  enrollmentId: string;
  studentName: string;
  choices: readonly ClassChoice[];
}) {
  const [state, formAction, pending] = useActionState<MoveFormState, FormData>(transferAction, {
    attempt: 0,
  });
  const [, startTransition] = useTransition();
  const [target, setTarget] = useState("");
  const [open, setOpen] = useState(false);
  const chosen = choices.find((choice) => choice.classId === target);
  if (choices.length === 0) {
    return (
      <p className="text-sm text-muted">Chưa có lớp nào khác đang tuyển hoặc đang học còn chỗ.</p>
    );
  }
  return (
    <div className="space-y-4">
      <MoveFailureNotice state={state} />
      <ClassPicker
        name="toClassId"
        legend="Chọn lớp mới"
        choices={choices}
        value={target}
        onChange={setTarget}
      />
      <Button
        type="button"
        icon={ArrowLeftRight}
        disabled={!chosen}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        Chuyển lớp
      </Button>
      <ConfirmDialog
        open={open && chosen !== undefined}
        onClose={() => setOpen(false)}
        title={`Chuyển ${studentName} sang ${chosen?.name ?? ""}?`}
        consequence={
          chosen
            ? `${quoteSummary(chosen.quote)}. Học viên rời lớp hiện tại ngay, được báo và thấy lịch lớp mới.`
            : ""
        }
        confirmLabel="Chuyển lớp"
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("enrollmentId", enrollmentId);
          data.set("toClassId", target);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Form bảo lưu: số tháng (tối đa theo quy định), hỏi lại. / [EN] The reservation form: months, confirm.
 * @req R
 */
export function ReserveForm({
  enrollmentId,
  studentName,
  maxMonths,
  creditVnd,
}: {
  enrollmentId: string;
  studentName: string;
  maxMonths: number;
  creditVnd: number;
}) {
  const [state, formAction, pending] = useActionState<MoveFormState, FormData>(reserveAction, {
    attempt: 0,
  });
  const [, startTransition] = useTransition();
  const [months, setMonths] = useState("1");
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="space-y-4">
      <MoveFailureNotice state={state} />
      <div className="max-w-xs">
        <Field
          id={`${id}-months`}
          label="Bảo lưu bao lâu (tháng)"
          hint={`Tối đa ${String(maxMonths)} tháng theo quy định học vụ.`}
        >
          <input
            id={`${id}-months`}
            name="months"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxMonths}
            value={months}
            onChange={(event) => setMonths(event.target.value)}
            aria-describedby={describedBy(`${id}-months`, { hint: true })}
            className={FIELD_CLASS}
          />
        </Field>
      </div>
      <Button
        type="button"
        variant="secondary"
        icon={PauseCircle}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        Bảo lưu
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Bảo lưu cho ${studentName} ${months} tháng?`}
        consequence={`Học viên rời lớp ngay và thôi nhận nhắc học phí. ${
          creditVnd > 0 ? `${formatVnd(creditVnd)} chưa học được giữ trong số dư.` : ""
        } Trung tâm được nhắc 14 ngày trước khi hết hạn.`}
        confirmLabel="Bảo lưu"
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("enrollmentId", enrollmentId);
          data.set("months", months);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Form nghỉ học: số tiền hoàn (bỏ trống = gợi ý), hỏi lại. / [EN] The withdrawal form: refund amount, confirm.
 * @req R
 */
export function WithdrawForm({
  enrollmentId,
  studentName,
  baseVnd,
  suggestedVnd,
}: {
  enrollmentId: string;
  studentName: string;
  baseVnd: number;
  suggestedVnd: number;
}) {
  const [state, formAction, pending] = useActionState<MoveFormState, FormData>(withdrawAction, {
    attempt: 0,
  });
  const [, startTransition] = useTransition();
  const [amount, setAmount] = useState("");
  const [open, setOpen] = useState(false);
  const id = useId();
  const refund = amount.trim() === "" ? formatVnd(suggestedVnd) : `${amount.trim()} đ`;
  return (
    <div className="space-y-4">
      <MoveFailureNotice state={state} />
      {baseVnd > 0 ? (
        <div className="max-w-xs">
          <Field
            id={`${id}-amount`}
            label="Số tiền đề xuất hoàn"
            hint={`Bỏ trống để dùng số gợi ý ${formatVnd(suggestedVnd)}. Tối đa ${formatVnd(baseVnd)}. Nhập 0 để giữ trong số dư.`}
            optional
          >
            <input
              id={`${id}-amount`}
              name="amount"
              inputMode="numeric"
              placeholder={String(suggestedVnd)}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-describedby={describedBy(`${id}-amount`, { hint: true })}
              className={FIELD_CLASS}
            />
          </Field>
        </div>
      ) : (
        <p className="text-sm text-muted">Không có tiền chưa học để hoàn.</p>
      )}
      <Button
        type="button"
        variant="danger"
        icon={LogOut}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        Cho nghỉ học
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Cho ${studentName} nghỉ học?`}
        consequence={
          baseVnd > 0 && amount.trim() !== "0"
            ? `Học viên rời lớp ngay. Đề xuất hoàn ${refund} được gửi Chủ trung tâm duyệt; tiền chỉ trừ khi đã chi.`
            : "Học viên rời lớp ngay. Không có khoản hoàn nào được đề xuất."
        }
        confirmLabel="Cho nghỉ học"
        danger
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("enrollmentId", enrollmentId);
          data.set("amount", amount);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Form cho HV quay lại sau bảo lưu: chọn lớp, hỏi lại. / [EN] The resume form: pick a class, confirm.
 * @req R
 */
export function ResumeForm({
  reservationId,
  studentName,
  choices,
}: {
  reservationId: string;
  studentName: string;
  choices: readonly ClassChoice[];
}) {
  const [state, formAction, pending] = useActionState<MoveFormState, FormData>(resumeAction, {
    attempt: 0,
  });
  const [, startTransition] = useTransition();
  const [target, setTarget] = useState("");
  const [open, setOpen] = useState(false);
  const chosen = choices.find((choice) => choice.classId === target);
  if (choices.length === 0) {
    return <p className="text-sm text-muted">Chưa có lớp nào đang tuyển hoặc đang học còn chỗ.</p>;
  }
  return (
    <div className="space-y-4">
      <MoveFailureNotice state={state} />
      <ClassPicker
        name="classId"
        legend="Chọn lớp để học tiếp"
        choices={choices}
        value={target}
        onChange={setTarget}
      />
      <Button
        type="button"
        icon={Undo2}
        disabled={!chosen}
        loading={pending}
        onClick={() => setOpen(true)}
      >
        Cho quay lại học
      </Button>
      <ConfirmDialog
        open={open && chosen !== undefined}
        onClose={() => setOpen(false)}
        title={`${studentName} học tiếp lớp ${chosen?.name ?? ""}?`}
        consequence={
          chosen
            ? `${quoteSummary(chosen.quote)}. Số dư được trừ vào học phí lớp mới; học viên về trạng thái “Đang học”.`
            : ""
        }
        confirmLabel="Cho quay lại học"
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("reservationId", reservationId);
          data.set("classId", target);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}

/**
 * [VI] Hai nút của Chủ TT: duyệt (1 chạm) hoặc từ chối (hỏi lại). / [EN] Owner buttons: approve or reject.
 * @req R
 */
export function RefundDecision({ refundId, label }: { refundId: string; label: string }) {
  const [state, formAction, pending] = useActionState<RefundActionState, FormData>(
    decideRefundAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const send = (decision: "approve" | "reject") => {
    const data = new FormData();
    data.set("refundId", refundId);
    data.set("decision", decision);
    startTransition(() => formAction(data));
  };
  return (
    <div className="space-y-2">
      <RefundFailureNotice state={state} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          icon={Check}
          loading={pending}
          onClick={() => send("approve")}
          aria-label={`Duyệt hoàn: ${label}`}
        >
          Duyệt
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          icon={X}
          onClick={() => setOpen(true)}
          aria-label={`Không duyệt: ${label}`}
        >
          Không duyệt
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Không duyệt ${label}?`}
        consequence="Tiền vẫn nằm trong số dư của học viên để học lớp khác sau này."
        confirmLabel="Không duyệt"
        danger
        pending={pending}
        onConfirm={() => {
          setOpen(false);
          send("reject");
        }}
      />
    </div>
  );
}

/**
 * [VI] Nút "Đã chi" của Giáo vụ kèm hỏi lại. / [EN] Staff "Paid out" button with a confirmation.
 * @req R
 */
export function PayRefundButton({
  refundId,
  label,
  amountVnd,
}: {
  refundId: string;
  label: string;
  amountVnd: number;
}) {
  const [state, formAction, pending] = useActionState<RefundActionState, FormData>(
    payRefundAction,
    { attempt: 0 },
  );
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <RefundFailureNotice state={state} />
      <Button
        type="button"
        size="sm"
        icon={BadgeCheck}
        loading={pending}
        onClick={() => setOpen(true)}
        aria-label={`Đã chi: ${label}`}
      >
        Đã chi
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Đã chi ${formatVnd(amountVnd)} cho học viên?`}
        consequence="Số dư của học viên bị trừ, học viên được báo và có phiếu hoàn để in. Không hoàn tác được."
        confirmLabel="Đã chi"
        pending={pending}
        onConfirm={() => {
          const data = new FormData();
          data.set("refundId", refundId);
          setOpen(false);
          startTransition(() => formAction(data));
        }}
      />
    </div>
  );
}
