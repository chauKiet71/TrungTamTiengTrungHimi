/**
 * [VI] Chuyển khoản học phí cho HV (I.5, G2-15):
 *      - HV mở hướng dẫn chuyển khoản cho một đợt của chính mình: tài khoản nhận (chỉ khi Chủ TT bật chuyển khoản), số
 *        tiền còn thiếu, mã chuyển khoản và chuỗi VietQR. Mã sinh lần đầu khi mở, giữ nguyên cho các lần sau.
 *      - HV hỏi trạng thái đợt (trang thanh toán hỏi lại mỗi 3 giây) để thấy ngay khi tiền về (G2-16 ghi nhận).
 *      - KHÔNG có hàm nào cho HV tự đánh dấu đã trả: tiền chỉ được ghi nhận từ Giáo vụ (tiền mặt) hoặc SePay.
 *      Đợt của người khác, khoản đã hủy hay mã sai đều như không có.
 * [EN] Tuition transfers for students (I.5, G2-15):
 *      - A student opens transfer instructions for one of their own installments: the receiving account (only when
 *        the owner enabled transfers), the amount still owed, the transfer code and the VietQR string. The code is
 *        created on first open and kept afterwards.
 *      - The student polls the installment status (every 3 seconds on the payment page) to see money arrive (G2-16).
 *      - There is NO function letting a student mark something paid: money is only recorded by staff (cash) or SePay.
 *      Someone else's installment, a void charge or a bad id all look missing.
 * @req I.5, 9
 * @see ADR-0002
 */
import { can } from "@ttt/policy";
import { toActor, type SessionView } from "../accounts";
import { isUniqueViolation, type DbClient, type Transact } from "../kernel/runtime";
import { studentIdOfUser } from "../students";
import { installmentBrief, paymentOptions, type InstallmentBrief } from "../tuition";
import * as repo from "./repo";
import { generatePaymentCode, vietQrPayload } from "./rules";

/** [VI] Phụ thuộc của module. / [EN] Module dependencies. */
export interface PaymentsDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Lý do không mở được hướng dẫn. / [EN] Why instructions are unavailable. */
export type TransferFailureReason = "not_found" | "unavailable" | "paid";

/** [VI] Hướng dẫn chuyển khoản một đợt. / [EN] Transfer instructions for one installment. */
export interface TransferView {
  installment: InstallmentBrief;
  bank: { bankShort: string; bankName: string; accountNumber: string; accountName: string };
  code: string;
  /** [VI] Số cần chuyển (số còn thiếu của đợt). / [EN] Amount to send (what the installment still owes). */
  amountVnd: number;
  qrPayload: string;
}

/** [VI] Kết quả mở hướng dẫn. / [EN] Instructions outcome. */
export type TransferResult =
  { ok: true; view: TransferView } | { ok: false; reason: TransferFailureReason };

/** [VI] Trạng thái đợt khi hỏi lại. / [EN] Installment status for polling. */
export type TransferStatus =
  | { ok: true; amountVnd: number; paidVnd: number; remainingVnd: number; paid: boolean }
  | { ok: false; reason: "not_found" };

/**
 * [VI] Đợt của chính HV đang đăng nhập (khoản chưa hủy); còn lại null.
 * [EN] The signed-in student's own installment (charge not void); null otherwise.
 */
async function ownInstallment(
  deps: PaymentsDeps,
  session: SessionView,
  installmentId: string,
): Promise<InstallmentBrief | null> {
  const studentId = await studentIdOfUser(deps.db, session.user.id);
  if (!studentId) return null;
  const brief = await installmentBrief(deps.db, installmentId);
  if (!brief || brief.chargeStatus === "VOID") return null;
  // [VI] G2-11: ma trận mục 7 "tuition.payOnline": chỉ HV chủ của đợt. / [EN] G2-11: matrix rule, own installment only.
  const ownerUserId = brief.studentId === studentId ? session.user.id : undefined;
  if (!can(toActor(session, deps.now()), "tuition.payOnline", { ownerUserId }).allowed) return null;
  return brief;
}

/**
 * [VI] Lấy mã của đợt, chưa có thì sinh mới (thử lại khi trùng mã; hai lần mở cùng lúc thì dùng mã đã lưu trước).
 * [EN] Gets the installment's code, creating one if missing (retries on a code clash; concurrent opens reuse the
 *      stored one).
 * @req I.5
 */
export async function codeForInstallment(db: DbClient, installmentId: string): Promise<string> {
  const existing = await repo.findCodeByInstallment(db, installmentId);
  if (existing) return existing.code;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return (await repo.insertCode(db, { installmentId, code: generatePaymentCode() })).code;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const stored = await repo.findCodeByInstallment(db, installmentId);
      if (stored) return stored.code;
    }
  }
  throw new Error("[payments] không sinh được mã chuyển khoản / could not create a transfer code");
}

/**
 * [VI] Hướng dẫn chuyển khoản một đợt của chính HV. / [EN] Transfer instructions for the student's own installment.
 * @req I.5, 9
 */
export async function transferInstructions(
  deps: PaymentsDeps,
  session: SessionView,
  installmentId: string,
): Promise<TransferResult> {
  const brief = await ownInstallment(deps, session, installmentId);
  if (!brief) return { ok: false, reason: "not_found" };
  if (brief.remainingVnd === 0) return { ok: false, reason: "paid" };
  const options = await paymentOptions(deps);
  if (!options.bank) return { ok: false, reason: "unavailable" };
  const code = await codeForInstallment(deps.db, brief.id);
  const { bankBin, bankShort, bankName, accountNumber, accountName } = options.bank;
  return {
    ok: true,
    view: {
      installment: brief,
      bank: { bankShort, bankName, accountNumber, accountName },
      code,
      amountVnd: brief.remainingVnd,
      qrPayload: vietQrPayload({
        bankBin,
        accountNumber,
        amountVnd: brief.remainingVnd,
        note: code,
      }),
    },
  };
}

/**
 * [VI] Trạng thái một đợt của chính HV (trang thanh toán hỏi lại). Chỉ đọc, không đổi gì.
 * [EN] The status of the student's own installment (polled by the payment page). Read-only.
 * @req I.5, 9
 */
export async function transferStatus(
  deps: PaymentsDeps,
  session: SessionView,
  installmentId: string,
): Promise<TransferStatus> {
  const brief = await ownInstallment(deps, session, installmentId);
  if (!brief) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    amountVnd: brief.amountVnd,
    paidVnd: brief.paidVnd,
    remainingVnd: brief.remainingVnd,
    paid: brief.remainingVnd === 0,
  };
}

/**
 * [VI] Đợt của một mã chuyển khoản (G2-16 đối chiếu tiền về); không có thì null.
 * [EN] The installment of a transfer code (G2-16 matches incoming money); null if unknown.
 * @req I.5
 */
export async function installmentOfCode(db: DbClient, code: string): Promise<string | null> {
  return (await repo.findInstallmentByCode(db, code))?.installmentId ?? null;
}
