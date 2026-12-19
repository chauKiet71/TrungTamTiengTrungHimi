/**
 * [VI] Ghi nhận tiền chuyển khoản vào một đợt (I.5, G2-16). `payments` gọi hàm này trong cùng transaction lưu giao dịch
 *      SePay (đúng chiều tầng: payments → tuition), nên khớp mã và ghi nhận tiền không bao giờ lệch nhau:
 *      - Ghi tối đa số còn thiếu của đợt; phần thừa trả lại để `payments` đưa vào "Cần xử lý".
 *      - Đợt đã đóng đủ hay khoản thu đã hủy thì không ghi gì, trả lý do.
 *      - Có biên nhận, phát `tuitionPayment.recorded` (method `bankTransfer`), ghi audit (người làm là hệ thống) và báo
 *        HV "Đã nhận học phí" kèm link biên nhận. Mỗi giao dịch ngân hàng chỉ thành một khoản đóng (unique
 *        `bankTransactionId`).
 * [EN] Records transferred money into an installment (I.5, G2-16). `payments` calls this inside the transaction that
 *      stores the SePay transaction (the right tier direction: payments → tuition), so matching and recording never
 *      drift apart:
 *      - Applies at most what the installment still owes; the excess is returned for "Needs review".
 *      - A fully paid installment or a cancelled charge records nothing and says why.
 *      - Issues a receipt, emits `tuitionPayment.recorded` (method `bankTransfer`), audits (actor: system) and tells
 *        the student "Tuition received" with a receipt link. Each bank transaction becomes at most one payment
 *        (unique `bankTransactionId`).
 *      G2-18: Giáo vụ gán tay giao dịch chưa khớp hay trừ tiền thừa vào đợt khác cũng đi qua hàm này, với `by` là người
 *      bấm (audit và sự kiện mang tên người đó); tiền thừa trừ vào đợt khác không gắn `bankTransactionId` (giao dịch gốc
 *      đã có khoản đóng của nó) mà ghi chú mã tham chiếu.
 *      `openInstallmentChoices` liệt kê các đợt còn nợ để Giáo vụ chọn.
 * [EN] G2-18: staff assigning an unmatched transaction or applying excess to another installment also go through here,
 *      with `by` as the person (audit and event carry them); excess applied elsewhere has no `bankTransactionId` (the
 *      source transaction already owns its payment) but notes the reference.
 *      `openInstallmentChoices` lists installments still owing for staff to pick.
 * @req I.5, I.3, I.2, U
 * @see ADR-0003
 */
import { recordAudit } from "@ttt/audit";
import type { Role } from "@ttt/shared";
import { classNamesById } from "../classes";
import { emitEvent } from "../kernel/events";
import type { DbClient, TxClient } from "../kernel/runtime";
import { notify } from "../notifications";
import { searchStudentBriefs, studentBriefs } from "../students";
import * as repo from "./repo";

/** [VI] Kết quả ghi tiền chuyển khoản. / [EN] Bank payment outcome. */
export type BankPaymentOutcome =
  | {
      status: "recorded";
      studentId: string;
      paymentId: string;
      receiptId: string;
      appliedVnd: number;
      excessVnd: number;
      installmentStatus: "paid" | "partial";
    }
  | { status: "closed"; reason: "paid" | "void"; studentId: string }
  | { status: "missing" };

/**
 * [VI] Đợt hay khoản thu vừa bị người khác đổi (thu tiền mặt cùng lúc): bên gọi chạy lại cả transaction.
 * [EN] The installment or charge changed underneath (cash recorded at the same moment): the caller reruns the
 *      whole transaction.
 */
export class BankPaymentConflict extends Error {
  override name = "BankPaymentConflict";
}

const VND = new Intl.NumberFormat("vi-VN");

/**
 * [VI] Chữ thông báo "Đã nhận học phí". / [EN] The "Tuition received" notification copy.
 * @req I.5, 3K
 */
export function paymentReceivedText(input: {
  className: string;
  seq: number;
  count: number;
  appliedVnd: number;
  remainingVnd: number;
}): { title: string; body: string } {
  const part = input.count > 1 ? ` đợt ${String(input.seq)}/${String(input.count)}` : "";
  const after =
    input.remainingVnd > 0
      ? `Đợt này còn thiếu ${VND.format(input.remainingVnd)}đ.`
      : "Đợt này đã đóng đủ.";
  return {
    title: `Đã nhận ${VND.format(input.appliedVnd)}đ học phí`,
    body: `Trung tâm đã nhận tiền chuyển khoản cho lớp ${input.className}${part}. ${after} Bấm để xem biên nhận.`,
  };
}

/**
 * [VI] Ghi tiền chuyển khoản vào đợt, trong transaction của bên gọi. / [EN] Records a transfer into an installment,
 *      inside the caller's transaction.
 * @req I.5, I.3, U
 */
export async function recordBankPayment(
  tx: TxClient,
  input: {
    installmentId: string;
    amountVnd: number;
    /** [VI] Null khi trừ tiền thừa vào đợt khác. / [EN] Null when applying excess elsewhere. */
    bankTransactionId: string | null;
    receivedAt: Date;
    /** [VI] Giáo vụ/Chủ TT làm tay (G2-18); bỏ trống = hệ thống SePay. / [EN] Staff by hand; absent = SePay. */
    by?: { userId: string; role: Role };
    note?: string | null;
    /** [VI] Chỉ nhận đợt của HV này (trừ tiền thừa). / [EN] Only this student's installments (excess). */
    studentId?: string;
  },
): Promise<BankPaymentOutcome> {
  const row = await repo.findInstallment(tx, input.installmentId);
  if (!row) return { status: "missing" };
  const studentId = row.charge.studentId;
  if (input.studentId !== undefined && input.studentId !== studentId) return { status: "missing" };
  if (row.charge.status === "VOID") return { status: "closed", reason: "void", studentId };
  const remaining = row.amountVnd - row.paidVnd;
  if (row.charge.status !== "OPEN" || remaining <= 0) {
    return { status: "closed", reason: "paid", studentId };
  }
  const appliedVnd = Math.min(input.amountVnd, remaining);
  const excessVnd = input.amountVnd - appliedVnd;
  const userId = (await studentBriefs(tx, [studentId])).get(studentId)?.userId;
  if (!userId) throw new Error("[tuition] HV không có tài khoản / student has no account");

  if ((await repo.addInstallmentPayment(tx, row, appliedVnd, input.receivedAt)) === 0) {
    throw new BankPaymentConflict();
  }
  if ((await repo.addChargePayment(tx, row.charge, appliedVnd)) === 0) {
    throw new BankPaymentConflict();
  }
  const payment = await repo.insertPayment(tx, {
    chargeId: row.chargeId,
    installmentId: row.id,
    studentId,
    amountVnd: appliedVnd,
    method: "BANK_TRANSFER",
    receivedAt: input.receivedAt,
    recordedById: input.by?.userId ?? null,
    note: input.note ?? null,
    ...(input.bankTransactionId === null ? {} : { bankTransactionId: input.bankTransactionId }),
  });
  if (!payment.receipt) throw new Error("[tuition] thiếu biên nhận / receipt missing");
  const installmentStatus: "paid" | "partial" = appliedVnd >= remaining ? "paid" : "partial";

  await emitEvent(tx, {
    type: "tuitionPayment.recorded",
    aggregateId: payment.id,
    payload: {
      tuitionPaymentId: payment.id,
      receiptId: payment.receipt.id,
      chargeId: row.chargeId,
      installmentId: row.id,
      studentId,
      userId,
      amountVnd: appliedVnd,
      method: "bankTransfer",
      installmentStatus,
    },
    actor: input.by
      ? { kind: "user", id: input.by.userId }
      : { kind: "system", id: "payments.sepay" },
    occurredAt: input.receivedAt,
  });
  await recordAudit(tx, {
    actor: input.by
      ? { kind: "user", userId: input.by.userId, role: input.by.role }
      : { kind: "system", job: "payments.sepay" },
    action: "tuition.bankRecorded",
    resource: { type: "TuitionPayment", id: payment.id },
    metadata: {
      chargeId: row.chargeId,
      installmentId: row.id,
      ...(input.bankTransactionId === null ? {} : { bankTransactionId: input.bankTransactionId }),
      amountVnd: appliedVnd,
      manual: input.by !== undefined,
    },
  });
  const className = (await classNamesById(tx, [row.charge.classId])).get(row.charge.classId) ?? "";
  await notify(tx, {
    userIds: [userId],
    kind: "PAYMENT_RECEIVED",
    ...paymentReceivedText({
      className,
      seq: row.seq,
      count: row.charge.installments.length,
      appliedVnd,
      remainingVnd: remaining - appliedVnd,
    }),
    href: `/hoc-phi/bien-nhan/${payment.receipt.id}`,
    dedupeKey: `nhan:${payment.id}`,
  });
  return {
    status: "recorded",
    studentId,
    paymentId: payment.id,
    receiptId: payment.receipt.id,
    appliedVnd,
    excessVnd,
    installmentStatus,
  };
}

/** [VI] Một đợt còn nợ để Giáo vụ chọn. / [EN] One owing installment staff can pick. */
export interface InstallmentChoice {
  installmentId: string;
  chargeId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  className: string;
  seq: number;
  count: number;
  remainingVnd: number;
  dueOn: Date;
}

/**
 * [VI] Các đợt còn nợ của HV khớp từ khóa (tên, mã HV; tối thiểu 2 ký tự) hoặc của một HV cho trước, hạn gần trước,
 *      tối đa 30 dòng. Hàm nhận db: bên gọi (payments) tự kiểm quyền.
 * [EN] Owing installments of students matching a search (name or code; at least 2 characters) or of one given student,
 *      nearest due first, at most 30 rows. Takes the db: the caller (payments) checks permissions.
 * @req I.2, I.5
 */
export async function openInstallmentChoices(
  db: TxClient | DbClient,
  input: { search?: string; studentId?: string },
): Promise<InstallmentChoice[]> {
  const search = (input.search ?? "").trim().slice(0, 64);
  const studentIds = input.studentId
    ? [input.studentId]
    : search.length >= 2
      ? (await searchStudentBriefs(db, search, 20)).map((student) => student.id)
      : [];
  if (studentIds.length === 0) return [];
  const charges = await repo.openCharges(db, studentIds, 60);
  const [students, classes] = await Promise.all([
    studentBriefs(
      db,
      charges.map((charge) => charge.studentId),
    ),
    classNamesById(
      db,
      charges.map((charge) => charge.classId),
    ),
  ]);
  return charges
    .flatMap((charge) =>
      charge.installments
        .filter((row) => row.amountVnd > row.paidVnd)
        .map((row) => ({
          installmentId: row.id,
          chargeId: charge.id,
          studentId: charge.studentId,
          studentName: students.get(charge.studentId)?.fullName ?? "—",
          studentCode: students.get(charge.studentId)?.code ?? "",
          className: classes.get(charge.classId) ?? "",
          seq: row.seq,
          count: charge.installments.length,
          remainingVnd: row.amountVnd - row.paidVnd,
          dueOn: row.dueOn,
        })),
    )
    .sort((a, b) => a.dueOn.getTime() - b.dueOn.getTime())
    .slice(0, 30);
}
