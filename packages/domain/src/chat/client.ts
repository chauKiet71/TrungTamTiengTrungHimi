/**
 * [VI] Phần của module chat chạy được trên trình duyệt: giới hạn, câu cảnh báo, câu thu hồi, lý do không gửi được.
 *      Máy chủ vẫn kiểm lại qua `index.ts`.
 * [EN] The slice of the chat module that runs in the browser: limits, warning and recall wording, send blockers.
 *      The server re-checks everything via `index.ts`.
 * @req 4O, 6.5
 */
export {
  CENTER_TITLE,
  CHAT_LIMITS,
  CHAT_WARNING,
  directBlocker,
  mergeFlags,
  ownRecallOpen,
  parseMessageBody,
  parseRecallReason,
  previewOf,
  RECALLED_TEXT,
  SEND_BLOCKER_TEXT,
  wasMasked,
  type BodyParse,
  type ConversationKindId,
  type DirectFacts,
  type MessageFlagId,
  type PreviewSource,
  type SendBlocker,
} from "./rules";
