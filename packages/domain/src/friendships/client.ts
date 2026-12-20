/**
 * [VI] Phần của module friendships chạy được trên trình duyệt: giới hạn ngưỡng tuổi, câu giải thích, kiểm số nhập.
 *      Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the friendships module that runs in the browser: age threshold limits, wording, input checks.
 *      The server re-checks everything via `index.ts`.
 * @req 4N
 */
export {
  ageOn,
  FRIEND_BLOCKER_TEXT,
  FRIEND_LIMITS,
  isAgeRestricted,
  orderedPair,
  parseAgeThreshold,
  requestBlocker,
  type FriendBlocker,
  type OrderedPair,
  type PersonFacts,
  type PersonKind,
  type RequestFacts,
} from "./rules";
