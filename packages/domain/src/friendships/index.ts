/**
 * [VI] Cổng public của module friendships (mục 4N, G3-05): lời mời kết bạn, bạn bè, chặn, Chủ TT hủy quan hệ và đổi
 *      ngưỡng tuổi GV ↔ HV. `directPairState` và `friendIdsOf` là cổng cho module chat. `friendshipsRuntime()` nối sẵn DB.
 * [EN] Public entry of the friendships module (section 4N, G3-05): friend requests, friends, blocks, the owner revoking
 *      friendships and setting the teacher ↔ minor age threshold. `directPairState` and `friendIdsOf` are the ports for
 *      the chat module. `friendshipsRuntime()` wires the DB.
 * @req 4N, 5
 */
import { getDb, transactionRunner } from "../kernel/runtime";
import type { FriendshipsDeps } from "./service";

export * from "./client";
export {
  adminFriendships,
  answerFriendRequest,
  blockUser,
  cancelFriendRequest,
  directPairState,
  friendIdsOf,
  friendsOverview,
  minorAgeThreshold,
  revokeFriendship,
  sendFriendRequest,
  unblockUser,
  unfriend,
  updateAgeThreshold,
  type AdminFriendshipRow,
  type AdminFriendshipsView,
  type AnswerRequestResult,
  type ClassmateState,
  type ClassmateView,
  type DirectPairState,
  type FriendsOverview,
  type FriendshipsDeps,
  type FriendView,
  type RelationResult,
  type RequestView,
  type SendRequestResult,
  type UpdateThresholdResult,
} from "./service";

/**
 * [VI] Phụ thuộc thật cho app. / [EN] Real dependencies for apps.
 * @req 4N
 */
export function friendshipsRuntime(): FriendshipsDeps {
  const db = getDb();
  return { db, transact: transactionRunner(db), now: () => new Date() };
}
