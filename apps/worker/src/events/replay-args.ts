/**
 * [VI] Phần thuần của lệnh `pnpm events:replay`: đọc tham số và viết câu báo kết quả. Tách riêng để test không cần DB.
 * [EN] Pure parts of `pnpm events:replay`: argument parsing and the result line. Split out so tests need no DB.
 * @req 11
 * @see ADR-0003
 */
import { parseArgs } from "node:util";
import type { ReplayResult } from "@ttt/domain/events";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** [VI] Câu hướng dẫn cách dùng lệnh. / [EN] Usage line. */
export const REPLAY_USAGE =
  "Cách dùng / usage: pnpm events:replay --event <eventId> --consumer <tên consumer / consumer name>";

export type ReplayArgs =
  { ok: true; value: { eventId: string; consumer: string } } | { ok: false; message: string };

/**
 * [VI] Đọc `--event <uuid> --consumer <tên>`; sai hoặc thiếu thì trả câu báo lỗi kèm cách dùng.
 * [EN] Parses `--event <uuid> --consumer <name>`; returns an error line with usage when wrong or missing.
 * @req 11
 */
export function parseReplayArgs(argv: readonly string[]): ReplayArgs {
  let event: string | undefined;
  let consumer: string | undefined;
  try {
    ({
      values: { event, consumer },
    } = parseArgs({
      args: [...argv],
      options: { event: { type: "string" }, consumer: { type: "string" } },
      allowPositionals: false,
    }));
  } catch {
    return { ok: false, message: REPLAY_USAGE };
  }
  if (!event || !consumer) return { ok: false, message: REPLAY_USAGE };
  if (!UUID_RE.test(event)) {
    return {
      ok: false,
      message: `Mã sự kiện phải là UUID. / The event id must be a UUID.\n${REPLAY_USAGE}`,
    };
  }
  return { ok: true, value: { eventId: event.toLowerCase(), consumer } };
}

/**
 * [VI] Câu báo kết quả cho người chạy lệnh (tiếng Việt / tiếng Anh). / [EN] Result line for the operator.
 * @req 11
 */
export function describeReplay(result: ReplayResult, consumer: string): string {
  if (result.ok) {
    if (result.outcome === "duplicate") {
      return `"${consumer}" đã xử lý sự kiện này từ trước, không làm lại. / Already consumed, nothing to do.`;
    }
    return result.resolved
      ? "Đã phát lại xong và đóng mục dead-letter. / Replayed; dead-letter resolved."
      : "Đã phát lại xong. / Replayed.";
  }
  switch (result.reason) {
    case "unknown_consumer":
      return `Không có consumer "${consumer}". / Unknown consumer.`;
    case "event_not_found":
      return "Không tìm thấy sự kiện (có thể đã bị dọn sau 30 ngày). / Event not found (it may have been purged).";
    case "not_subscribed":
      return `"${consumer}" không nhận loại sự kiện này. / The consumer does not handle this event type.`;
    case "failed":
      return `Phát lại vẫn lỗi (${result.errorCode}); đã ghi thêm vào dead-letter. / Replay failed again.`;
  }
}
