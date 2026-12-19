/**
 * [VI] Cổng public của module academic (mục R, G2-20): quy định học vụ của Chủ TT, hàng chờ và thao tác học bù, consumer
 *      hủy/đánh dấu lượt bù khi buổi đích bị nghỉ/dời. G2-21 thêm chuyển lớp, bảo lưu, hoàn tiền. `academicRuntime()`
 *      nối sẵn DB cho app.
 * [EN] Public entry of the academic module (section R, G2-20): the owner's academic policy, the make-up queue and
 *      actions, consumers that cancel/flag bookings when the target is cancelled/moved. G2-21 adds transfers,
 *      reservations and refunds. `academicRuntime()` wires the DB for apps.
 * @req R
 * @see ADR-0002, ADR-0003
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { AcademicDeps } from "./service";

export {
  ACADEMIC_LIMITS,
  DEFAULT_ACADEMIC_POLICY,
  EXPIRY_EVENT_OUTCOME,
  RESERVATION_EXPIRY_OUTCOMES,
  RESERVATION_REMIND_DAYS,
  makeupBlocker,
  needsExpiryReminder,
  reservationExpiresOn,
  reserveIssue,
  transferQuote,
  parseAcademicPolicy,
  seatsLeft,
  type AcademicPolicyData,
  type MakeupBlocker,
  type MakeupFacts,
  type PolicyFieldIssue,
  type ReservationExpiryOutcomeId,
  type ReserveIssue,
  type TransferFacts,
  type TransferQuote,
} from "./rules";
export {
  academicPolicyView,
  bookMakeup,
  cancelMakeup,
  keepMakeup,
  loadAcademicPolicy,
  makeupQueue,
  makeupTaskCounts,
  updateAcademicPolicy,
  type AcademicDeps,
  type AcademicPolicyView,
  type MakeupActionResult,
  type MakeupBookingView,
  type MakeupCandidate,
  type MakeupQueueItem,
  type MakeupQueueView,
  type MakeupSessionView,
  type SavePolicyResult,
} from "./service";
export {
  DESK_TAKE,
  academicDesk,
  enrollmentMovePage,
  expiringReservationCount,
  reserveEnrollment,
  resumePage,
  resumeReservation,
  sweepReservations,
  transferStudent,
  withdrawEnrollment,
  type AcademicDeskView,
  type EnrollmentMoveView,
  type MoveFail,
  type MoveFailure,
  type ReservationSweepResult,
  type ReservationView,
  type ReserveResult,
  type ResumePageView,
  type ResumeResult,
  type TargetQuote,
  type TransferResult,
  type TransferView,
  type WithdrawResult,
} from "./transfer-service";
export {
  ACADEMIC_CONSUMERS,
  recheckMakeupsConsumer,
  reviewMovedMakeupsConsumer,
} from "./consumers";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req R
 */
export function academicRuntime(): AcademicDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
