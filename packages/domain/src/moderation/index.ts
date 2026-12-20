/**
 * [VI] Cổng công khai của module moderation (mục 6.5, G3-12): ghi vi phạm từ `message.flagged`, báo Chủ TT khi đủ 3 lần
 *      trong 7 ngày, tạm khóa / mở khóa chat, hỏi trạng thái khóa. `moderationRuntime()` nối sẵn DB.
 * [EN] Public port of the moderation module (section 6.5, G3-12): records violations from `message.flagged`, alerts the
 *      owner at 3 within 7 days, suspends / lifts chat, answers suspension state. `moderationRuntime()` wires the DB.
 * @req 6.5, 7
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { ModerationDeps } from "./service";

export {
  MODERATION_LIMITS,
  SUSPEND_DAYS,
  countsAsViolation,
  parseSuspension,
  reachesThreshold,
  suspensionEnd,
  suspensionInForce,
  suspensionNotice,
  type FlagFacts,
  type SuspendDays,
  type SuspensionInput,
} from "./rules";
export {
  FLAGGED_PAGE,
  MODERATION_CONSUMERS,
  chatSuspensionOf,
  liftChatSuspension,
  moderationFacts,
  recordFlag,
  recordFlagConsumer,
  suspendChat,
  type ModerationDeps,
  type ModerationFacts,
  type SuspendResult,
  type SuspensionView,
} from "./service";

/**
 * [VI] Phụ thuộc thật của module (DB dùng chung, giờ hệ thống). / [EN] Real module dependencies (shared DB, clock).
 * @req 6.5
 */
export function moderationRuntime(): ModerationDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
