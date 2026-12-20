/**
 * [VI] Cổng quét dùng chung (6.3.6, G5-01): mọi ảnh/file cần quét đi qua bảng ScanRequest.
 *      - Module có file gọi `requestScan` trong transaction của mình (qua consumer sự kiện, vì module tầng thấp không
 *        được gọi lên moderation). Mỗi đối tượng chỉ có một yêu cầu.
 *      - Worker gọi `claimScansToQueue` theo chu kỳ để đẩy yêu cầu vào hàng đợi `scan`, đọc `scanJob`, quét, rồi ghi
 *        `recordScanOutcome` hoặc `recordScanFailure`. Ghi kết quả phát `scan.completed` trong cùng transaction, nên
 *        module sở hữu file nhận kết quả qua outbox, không mất khi worker khởi động lại.
 *      - Job treo (worker chết giữa chừng) được đẩy lại sau `STALE_QUEUE_MS`; kết quả chỉ ghi một lần.
 * [EN] The shared scan gate (6.3.6, G5-01): every image/file to scan goes through the ScanRequest table.
 *      - The module owning the file calls `requestScan` in its own transaction (through an event consumer, since
 *        lower-tier modules may not call up into moderation). Each subject has a single request.
 *      - The worker calls `claimScansToQueue` periodically to push requests onto the `scan` queue, reads `scanJob`,
 *        scans, then writes `recordScanOutcome` or `recordScanFailure`. Writing the outcome emits `scan.completed` in
 *        the same transaction, so the owning module hears about it through the outbox, surviving worker restarts.
 *      - A hung job (worker died mid-scan) is re-pushed after `STALE_QUEUE_MS`; the outcome is written once.
 * @req 6.3.6, 11
 * @see ADR-0002, ADR-0003
 */
import type { SCAN_SUBJECTS } from "@ttt/shared/events";
import { applyPhotoScan } from "../accounts";
import { emitEvent } from "../kernel/events";
import type { DbClient, Transact, TxClient } from "../kernel/runtime";
import type { ScanFinding } from "./judge";
import * as repo from "./repo";

/** [VI] Phụ thuộc của cổng quét. / [EN] Scan gate dependencies. */
export interface ModerationDeps {
  db: DbClient;
  transact: Transact;
  now: () => Date;
}

/** [VI] Loại đối tượng được quét. / [EN] A scanned subject kind. */
export type ScanSubject = (typeof SCAN_SUBJECTS)[number];

/**
 * [VI] Job đã đẩy mà quá chừng này chưa có kết quả thì đẩy lại (lâu hơn tổng thời gian thử lại của hàng đợi).
 * [EN] A pushed job without an outcome after this long is pushed again (longer than the queue's whole retry span).
 */
export const STALE_QUEUE_MS = 30 * 60 * 1000;

/** [VI] Số yêu cầu tối đa đẩy mỗi vòng. / [EN] Maximum requests pushed per round. */
export const CLAIM_BATCH = 50;

/** [VI] Ai ghi kết quả quét vào outbox. / [EN] Who writes scan outcomes to the outbox. */
const SCANNER = { kind: "system", id: "moderation.scan" } as const;

/** [VI] Một yêu cầu quét mới. / [EN] A new scan request. */
export interface ScanRequestInput {
  subjectType: ScanSubject;
  subjectId: string;
  fileKey: string;
  contentType: string;
  /** [VI] Tên file người dùng đặt (cũng được quét). / [EN] The user's file name (scanned too). */
  fileName?: string | null;
}

/**
 * [VI] Tạo yêu cầu quét trong transaction của nơi gọi; đối tượng đã có yêu cầu thì giữ nguyên.
 * [EN] Creates a scan request inside the caller's transaction; an existing request for the subject is kept.
 * @req 6.3.6
 */
export function requestScan(
  tx: TxClient,
  input: ScanRequestInput,
): Promise<{ id: string; created: boolean }> {
  return repo.insertScan(tx, {
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    fileKey: input.fileKey,
    contentType: input.contentType,
    fileName: input.fileName?.slice(0, 255) ?? null,
  });
}

/**
 * [VI] Nhận các yêu cầu cần đẩy vào hàng đợi (chưa đẩy hoặc treo quá lâu) và đánh dấu đã đẩy. Hai worker cùng chạy thì
 *      mỗi yêu cầu chỉ một người nhận. Trả về ID để đẩy.
 * [EN] Claims the requests to push (never pushed, or hung too long) and marks them pushed. With two workers each
 *      request is claimed once. Returns the IDs to push.
 * @req 6.3.6
 */
export async function claimScansToQueue(
  deps: ModerationDeps,
  options: { limit?: number; staleMs?: number } = {},
): Promise<string[]> {
  const now = deps.now();
  const staleBefore = new Date(now.getTime() - (options.staleMs ?? STALE_QUEUE_MS));
  const rows = await repo.pendingToQueue(deps.db, staleBefore, options.limit ?? CLAIM_BATCH);
  const claimed: string[] = [];
  for (const row of rows) {
    if (await repo.markQueued(deps.db, row.id, row.queuedAt, now)) claimed.push(row.id);
  }
  return claimed;
}

/** [VI] Những gì worker cần để quét một file. / [EN] What the worker needs to scan one file. */
export interface ScanJobView {
  id: string;
  subjectType: string;
  fileKey: string;
  contentType: string;
  fileName: string | null;
  /** [VI] Đã có kết quả thì worker bỏ qua job. / [EN] Already finished: the worker skips the job. */
  done: boolean;
}

/**
 * [VI] Một yêu cầu quét cho worker; không có thì null. / [EN] One scan request for the worker; null when missing.
 * @req 6.3.6
 */
export async function scanJob(deps: ModerationDeps, id: string): Promise<ScanJobView | null> {
  const row = await repo.findScan(deps.db, id);
  if (!row) return null;
  return {
    id: row.id,
    subjectType: row.subjectType,
    fileKey: row.fileKey,
    contentType: row.contentType,
    fileName: row.fileName,
    done: row.status !== "PENDING",
  };
}

/**
 * [VI] Kết quả ghi một lần quét: `recorded` false khi đã có kết quả từ trước; `releasedFileKeys` là file nơi gọi xóa
 *      sau khi commit (ảnh cũ bị thay khi ảnh mới tự duyệt).
 * [EN] The result of recording a scan: `recorded` is false when an outcome already existed; `releasedFileKeys` are
 *      files the caller deletes after commit (old photos replaced by an auto-approved one).
 */
export interface ScanRecordResult {
  recorded: boolean;
  releasedFileKeys: string[];
}

const NOT_RECORDED: ScanRecordResult = { recorded: false, releasedFileKeys: [] };

/**
 * [VI] Áp kết quả vào đối tượng trong cùng transaction. Ảnh đại diện: gọi xuống accounts (tầng thấp hơn) để tự duyệt
 *      hoặc đưa vào hàng duyệt, để ảnh sạch hiện ngay mà không chờ thêm một vòng outbox.
 * [EN] Applies the outcome to the subject in the same transaction. Avatars: calls down into accounts (a lower tier) to
 *      auto-approve or queue for review, so a clean photo shows at once without another outbox round.
 */
async function applyToSubject(
  tx: TxClient,
  subjectType: string,
  subjectId: string,
  verdict: "clean" | "hit" | "failed",
  findings: ScanFinding[],
  at: Date,
): Promise<string[]> {
  if (subjectType !== "profilePhoto") return [];
  const result = await applyPhotoScan(tx, { photoId: subjectId, verdict, findings, at });
  return result.releasedFileKeys;
}

async function finish(
  deps: ModerationDeps,
  id: string,
  verdict: "clean" | "hit" | "failed",
  data: { findings: ScanFinding[]; attempts: number; durationMs: number | null },
): Promise<ScanRecordResult> {
  const now = deps.now();
  return deps.transact(async (tx) => {
    const row = await repo.findScan(tx, id);
    if (!row) return NOT_RECORDED;
    const changed = await repo.finishScan(tx, id, {
      status: verdict === "clean" ? "CLEAN" : verdict === "hit" ? "HIT" : "FAILED",
      findings: data.findings,
      attempts: data.attempts,
      durationMs: data.durationMs === null ? null : Math.max(0, Math.round(data.durationMs)),
      scannedAt: now,
    });
    if (changed === 0) return NOT_RECORDED;
    const releasedFileKeys = await applyToSubject(
      tx,
      row.subjectType,
      row.subjectId,
      verdict,
      data.findings,
      now,
    );
    await emitEvent(tx, {
      type: "scan.completed",
      aggregateId: id,
      payload: {
        scanId: id,
        subjectType: row.subjectType as ScanSubject,
        subjectId: row.subjectId,
        verdict,
        findings: data.findings,
      },
      actor: SCANNER,
      occurredAt: now,
    });
    return { recorded: true, releasedFileKeys };
  });
}

/**
 * [VI] Ghi kết quả quét (sạch hoặc có phát hiện), áp vào đối tượng và phát `scan.completed`. Đã có kết quả thì không
 *      ghi lại (`recorded` false).
 * [EN] Records a scan outcome (clean or hit), applies it to the subject and emits `scan.completed`. Already finished:
 *      nothing is written (`recorded` false).
 * @req 6.3.6
 */
export function recordScanOutcome(
  deps: ModerationDeps,
  id: string,
  outcome: {
    verdict: "clean" | "hit";
    findings: ScanFinding[];
    attempts: number;
    durationMs: number;
  },
): Promise<ScanRecordResult> {
  return finish(deps, id, outcome.verdict, outcome);
}

/**
 * [VI] Ghi quét thất bại sau mọi lần thử (file hỏng, quá thời gian): file vẫn ẩn và chờ người duyệt.
 * [EN] Records a scan that failed every attempt (corrupt file, timeout): the file stays hidden for a human review.
 * @req 6.3.6
 */
export function recordScanFailure(
  deps: ModerationDeps,
  id: string,
  failure: { attempts: number },
): Promise<ScanRecordResult> {
  return finish(deps, id, "failed", { findings: [], attempts: failure.attempts, durationMs: null });
}

/**
 * [VI] Số yêu cầu chờ quét và yêu cầu cũ nhất, cho ô "Tình trạng hệ thống". / [EN] Waiting requests and the oldest
 *      one, for the system health tile.
 * @req 6.3.6, 9.1
 */
export function scanBacklog(
  deps: ModerationDeps,
): Promise<{ count: number; oldestAt: Date | null }> {
  return repo.pendingStats(deps.db);
}
