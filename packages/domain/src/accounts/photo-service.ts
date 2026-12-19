/**
 * [VI] Ảnh đại diện (6.1, G2-09), trước khi có OCR:
 *      - Ai cũng gửi được ảnh của mình (JPG/PNG/WebP, tối đa 5 MB, xét loại theo nội dung). Ảnh của HV/GV chờ Chủ TT
 *        hoặc Giáo vụ duyệt; trong lúc chờ người khác vẫn thấy ảnh cũ (hoặc chữ cái đầu). Ảnh của admin được duyệt luôn.
 *      - Gửi ảnh mới khi còn ảnh chờ thì ảnh chờ cũ bị thay (xóa file). Mỗi người tối đa 1 ảnh chờ (index DB).
 *      - Duyệt: ảnh thành ảnh đang dùng, ảnh cũ bị thay. Từ chối: cần lý do, xóa file, người gửi thấy lý do.
 *      - Xem ảnh chỉ qua link tạm 5 phút: ảnh đã duyệt đang dùng thì ai đăng nhập cũng xem được; ảnh chờ duyệt chỉ chủ
 *        ảnh và người duyệt xem được. Ảnh bị từ chối/bị thay không ai xem được nữa.
 *      Mọi thay đổi ghi audit (không ghi nội dung ảnh, không ghi lý do từ chối vào metadata).
 * [EN] Avatars (6.1, G2-09), before OCR exists:
 *      - Everyone may submit their own photo (JPG/PNG/WebP, up to 5 MB, content-sniffed). Student/teacher photos wait
 *        for owner or staff review; meanwhile others keep seeing the old photo (or initials). Admin photos are
 *        approved at once.
 *      - A new submission replaces a still-pending one (its file is deleted). At most one pending per user (DB index).
 *      - Approve: the photo becomes current and the old one is replaced. Reject: needs a reason, deletes the file, and
 *        the submitter sees the reason.
 *      - Photos are only served through 5-minute links: the approved current photo to any signed-in user; a pending
 *        photo only to its owner and reviewers. Rejected/replaced photos are never served.
 *      Every change is audited (no image data, no reject reason in metadata).
 * @req 6.1, 7, 9
 * @see ADR-0002
 */
import { randomUUID } from "node:crypto";
import { recordAudit } from "@ttt/audit";
import { can } from "@ttt/policy";
import type { Role } from "@ttt/shared";
import { z } from "zod";
import { emitEvent } from "../kernel/events";
import { sniffScanType, SCAN_EXTENSION, type ScanType } from "../kernel/documents";
import type { FileStore } from "../kernel/file-store";
import type { DbClient, Transact } from "../kernel/runtime";
import * as repo from "./repo";
import { toActor, type SessionView } from "./views";

/** [VI] Dung lượng tối đa của ảnh đại diện. / [EN] Maximum avatar size. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** [VI] Độ dài tối đa lý do từ chối. / [EN] Maximum reject reason length. */
export const MAX_REJECT_REASON = 200;
/** [VI] Số ảnh tối đa một trang hàng chờ. / [EN] Maximum photos per review page. */
export const PHOTO_QUEUE_SIZE = 60;

/** [VI] Phụ thuộc của phần ảnh đại diện. / [EN] Avatar dependencies. */
export interface PhotoDeps {
  db: DbClient;
  transact: Transact;
  files: FileStore;
  now: () => Date;
}

/** [VI] Lý do thao tác ảnh không được. / [EN] Why a photo action failed. */
export type PhotoFailureReason =
  | "forbidden"
  | "not_found"
  | "file_missing"
  | "file_too_large"
  | "file_type"
  | "reason_required"
  | "already_reviewed";

/** [VI] Kết quả thất bại. / [EN] A failed outcome. */
export interface PhotoFailure {
  ok: false;
  reason: PhotoFailureReason;
}

const fail = (reason: PhotoFailureReason): PhotoFailure => ({ ok: false, reason });
const Uuid = z.uuid();
const isUuid = (value: string) => Uuid.safeParse(value).success;

/** [VI] Kiểm một ảnh tải lên. / [EN] Checks one uploaded photo. */
export type PhotoCheck =
  | { ok: true; type: Exclude<ScanType, "application/pdf">; extension: string }
  | { ok: false; reason: "file_missing" | "file_too_large" | "file_type" };

/**
 * [VI] Kiểm ảnh đại diện: có nội dung, ≤ 5 MB, là JPG/PNG/WebP theo các byte đầu (PDF không nhận).
 * [EN] Checks an avatar: not empty, ≤ 5 MB, JPG/PNG/WebP by its first bytes (PDF refused).
 * @req 6.1, 9
 */
export function checkPhoto(file: Uint8Array | null): PhotoCheck {
  if (!file || file.byteLength === 0) return { ok: false, reason: "file_missing" };
  if (file.byteLength > MAX_PHOTO_BYTES) return { ok: false, reason: "file_too_large" };
  const type = sniffScanType(file);
  if (!type || type === "application/pdf") return { ok: false, reason: "file_type" };
  return { ok: true, type, extension: SCAN_EXTENSION[type] };
}

const primaryRoleOf = (session: SessionView): Role => {
  const role = session.user.roles[0];
  if (!role) throw new Error("[accounts] phiên không có vai trò / session without a role");
  return role;
};

const isReviewer = (deps: PhotoDeps, session: SessionView) =>
  can(toActor(session, deps.now()), "avatar.approve").allowed;

const auditActor = (session: SessionView) => ({
  kind: "user" as const,
  userId: session.user.id,
  role: primaryRoleOf(session),
});

/** [VI] Xóa file, bỏ qua lỗi (file mồ côi không nguy hiểm). / [EN] Deletes a file, ignoring errors (orphans are harmless). */
async function dropFile(deps: PhotoDeps, key: string): Promise<void> {
  await deps.files.delete(key).catch(() => undefined);
}

// ───────────── Của tôi / Mine ─────────────

/** [VI] Tình trạng ảnh của người đang đăng nhập. / [EN] The signed-in user's photo state. */
export interface MyPhotoState {
  /** [VI] Ảnh đang dùng (người khác thấy). / [EN] The current photo (others see it). */
  currentPhotoId: string | null;
  /** [VI] Ảnh đang chờ duyệt. / [EN] The photo awaiting review. */
  pending: { id: string; createdAt: Date } | null;
  /** [VI] Lần bị từ chối gần nhất, chỉ khi chưa có ảnh nào mới hơn. / [EN] Latest rejection, when nothing newer exists. */
  rejected: { reason: string; at: Date } | null;
  /** [VI] Người này duyệt ảnh được (ảnh tự duyệt luôn). / [EN] This user reviews photos (own photo auto-approved). */
  autoApproved: boolean;
}

/**
 * [VI] Ảnh đang dùng, ảnh chờ duyệt và lần bị từ chối gần nhất của chính mình.
 * [EN] One's own current photo, pending photo and latest rejection.
 * @req 6.1
 */
export async function myPhotoState(deps: PhotoDeps, session: SessionView): Promise<MyPhotoState> {
  const userId = session.user.id;
  const [currentPhotoId, pending, rejected] = await Promise.all([
    repo.avatarPhotoIdOf(deps.db, userId),
    repo.pendingPhotoOf(deps.db, userId),
    repo.lastRejectedOf(deps.db, userId),
  ]);
  const current = currentPhotoId ? await repo.findPhoto(deps.db, currentPhotoId) : null;
  // [VI] Lần từ chối chỉ còn ý nghĩa khi chưa có ảnh chờ hay ảnh duyệt nào sau nó.
  // [EN] A rejection only matters while no later pending or approved photo exists.
  const newer = Math.max(
    pending?.createdAt.getTime() ?? 0,
    current?.reviewedAt?.getTime() ?? current?.createdAt.getTime() ?? 0,
  );
  const rejectedAt = rejected?.reviewedAt ?? null;
  return {
    currentPhotoId,
    pending: pending ? { id: pending.id, createdAt: pending.createdAt } : null,
    rejected:
      rejected && rejectedAt && rejectedAt.getTime() > newer
        ? { reason: rejected.rejectReason ?? "", at: rejectedAt }
        : null,
    autoApproved: isReviewer(deps, session),
  };
}

/** [VI] Kết quả gửi ảnh. / [EN] Submit outcome. */
export type SubmitPhotoResult =
  { ok: true; photoId: string; status: "PENDING" | "APPROVED" } | PhotoFailure;

/**
 * [VI] Gửi ảnh đại diện mới của chính mình. Ảnh chờ cũ (nếu có) bị thay. Người duyệt ảnh gửi thì duyệt luôn.
 * [EN] Submits a new avatar for oneself. A still-pending photo is replaced. Reviewers' own photos are approved at once.
 * @req 6.1, 9
 */
export async function submitPhoto(
  deps: PhotoDeps,
  session: SessionView,
  input: { file: Uint8Array | null; ipAddress?: string },
): Promise<SubmitPhotoResult> {
  const checked = checkPhoto(input.file);
  if (!checked.ok) return fail(checked.reason);
  const file = input.file as Uint8Array;
  const userId = session.user.id;
  const autoApprove = isReviewer(deps, session);
  const now = deps.now();
  const key = `avatars/${userId}/${randomUUID()}.${checked.extension}`;
  await deps.files.put(key, file, checked.type);
  const dropped: string[] = [];
  try {
    const photoId = await deps.transact(async (tx) => {
      const pending = await repo.pendingPhotoOf(tx, userId);
      if (pending) {
        await repo.setPhotoStatus(tx, { id: pending.id, from: "PENDING", to: "REPLACED" });
        dropped.push(pending.fileKey);
      }
      const row = await repo.insertPhoto(tx, {
        userId,
        fileKey: key,
        contentType: checked.type,
        sizeBytes: file.byteLength,
        status: autoApprove ? "APPROVED" : "PENDING",
        ...(autoApprove ? { reviewedAt: now, reviewedById: userId } : {}),
      });
      if (autoApprove) {
        const old = await replaceCurrent(tx, userId, row.id);
        if (old) dropped.push(old);
      }
      await recordAudit(tx, {
        actor: auditActor(session),
        action: autoApprove ? "avatar.approved" : "avatar.submitted",
        resource: { type: "ProfilePhoto", id: row.id },
        ip: input.ipAddress,
        metadata: { userId, sizeBytes: file.byteLength, self: true },
      });
      return row.id;
    });
    for (const old of dropped) await dropFile(deps, old);
    return { ok: true, photoId, status: autoApprove ? "APPROVED" : "PENDING" };
  } catch (error) {
    await dropFile(deps, key);
    throw error;
  }
}

/**
 * [VI] Đặt ảnh đang dùng mới và đánh dấu ảnh cũ là bị thay; trả khóa file ảnh cũ để xóa sau khi commit.
 * [EN] Sets the new current photo and marks the old one replaced; returns the old file key to delete after commit.
 */
async function replaceCurrent(
  tx: repo.AccountsDb,
  userId: string,
  photoId: string | null,
): Promise<string | null> {
  const currentId = await repo.avatarPhotoIdOf(tx, userId);
  await repo.setAvatarPhoto(tx, userId, photoId);
  if (!currentId || currentId === photoId) return null;
  const current = await repo.findPhoto(tx, currentId);
  if (!current) return null;
  await repo.setPhotoStatus(tx, { id: current.id, from: "APPROVED", to: "REPLACED" });
  return current.fileKey;
}

/** [VI] Kết quả gỡ ảnh. / [EN] Remove outcome. */
export type RemovePhotoResult = { ok: true } | PhotoFailure;

/**
 * [VI] Gỡ ảnh của chính mình: bỏ ảnh đang dùng và hủy ảnh chờ duyệt (nếu có). / [EN] Removes one's own photo: clears
 *      the current photo and withdraws a pending one.
 * @req 6.1
 */
export async function removeMyPhoto(
  deps: PhotoDeps,
  session: SessionView,
  input: { ipAddress?: string } = {},
): Promise<RemovePhotoResult> {
  const userId = session.user.id;
  const dropped: string[] = [];
  const changed = await deps.transact(async (tx) => {
    const pending = await repo.pendingPhotoOf(tx, userId);
    if (pending) {
      await repo.setPhotoStatus(tx, { id: pending.id, from: "PENDING", to: "REPLACED" });
      dropped.push(pending.fileKey);
    }
    const old = await replaceCurrent(tx, userId, null);
    if (old) dropped.push(old);
    if (dropped.length === 0) return false;
    await recordAudit(tx, {
      actor: auditActor(session),
      action: "avatar.removed",
      resource: { type: "User", id: userId },
      ip: input.ipAddress,
      metadata: { photos: dropped.length },
    });
    return true;
  });
  for (const key of dropped) await dropFile(deps, key);
  return changed ? { ok: true } : fail("not_found");
}

// ───────────── Duyệt / Review ─────────────

/** [VI] Một ảnh trong hàng chờ duyệt. / [EN] One photo in the review queue. */
export interface PendingPhotoView {
  id: string;
  createdAt: Date;
  sizeBytes: number;
  user: {
    id: string;
    displayName: string;
    username: string;
    roles: Role[];
    /** [VI] Ảnh đang dùng để so sánh. / [EN] The current photo, for comparison. */
    currentPhotoId: string | null;
  };
}

/** [VI] Hàng chờ duyệt. / [EN] The review queue. */
export type PendingPhotosResult =
  { ok: true; items: PendingPhotoView[]; total: number } | PhotoFailure;

/**
 * [VI] Hàng chờ duyệt ảnh (cũ trước), chỉ Chủ TT/Giáo vụ. / [EN] The photo review queue (oldest first), admins only.
 * @req 6.1, 7
 */
export async function pendingPhotoQueue(
  deps: PhotoDeps,
  session: SessionView,
): Promise<PendingPhotosResult> {
  if (!isReviewer(deps, session)) return fail("forbidden");
  const [rows, total] = await Promise.all([
    repo.pendingPhotos(deps.db, PHOTO_QUEUE_SIZE),
    repo.countPendingPhotos(deps.db),
  ]);
  return {
    ok: true,
    total,
    items: rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      sizeBytes: row.sizeBytes,
      user: {
        id: row.user.id,
        displayName: row.user.displayName,
        username: row.user.username,
        roles: row.user.roleGrants.map((grant) => grant.role),
        currentPhotoId: row.user.avatarPhotoId,
      },
    })),
  };
}

/**
 * [VI] Số ảnh chờ duyệt cho ô việc trên trang chủ admin; null với người không duyệt ảnh.
 * [EN] Pending photo count for the admin home tile; null for non-reviewers.
 * @req 6.1
 */
export async function pendingPhotoCount(
  deps: PhotoDeps,
  session: SessionView,
): Promise<number | null> {
  if (!isReviewer(deps, session)) return null;
  return repo.countPendingPhotos(deps.db);
}

/** [VI] Kết quả duyệt. / [EN] Review outcome. */
export type ReviewPhotoResult = { ok: true; decision: "approve" | "reject" } | PhotoFailure;

/**
 * [VI] Duyệt hoặc từ chối một ảnh chờ. Từ chối cần lý do (người gửi thấy lý do). Hai người duyệt cùng lúc thì người sau
 *      nhận "already_reviewed".
 * [EN] Approves or rejects a pending photo. Rejecting needs a reason (shown to the submitter). When two reviewers act
 *      at once, the later one gets "already_reviewed".
 * @req 6.1, 7
 */
export async function reviewPhoto(
  deps: PhotoDeps,
  session: SessionView,
  input: { photoId: string; decision: "approve" | "reject"; reason?: string; ipAddress?: string },
): Promise<ReviewPhotoResult> {
  if (!isReviewer(deps, session)) return fail("forbidden");
  if (!isUuid(input.photoId)) return fail("not_found");
  const reason = (input.reason ?? "").trim().slice(0, MAX_REJECT_REASON);
  if (input.decision === "reject" && !reason) return fail("reason_required");
  const photo = await repo.findPhoto(deps.db, input.photoId);
  if (!photo) return fail("not_found");
  if (photo.status !== "PENDING") return fail("already_reviewed");
  const now = deps.now();
  const dropped: string[] = [];
  const done = await deps.transact(async (tx) => {
    const changed = await repo.setPhotoStatus(tx, {
      id: photo.id,
      from: "PENDING",
      to: input.decision === "approve" ? "APPROVED" : "REJECTED",
      reviewedAt: now,
      reviewedById: session.user.id,
      ...(input.decision === "reject" ? { rejectReason: reason } : {}),
    });
    if (changed === 0) return false;
    if (input.decision === "approve") {
      const old = await replaceCurrent(tx, photo.userId, photo.id);
      if (old) dropped.push(old);
    } else {
      dropped.push(photo.fileKey);
    }
    await recordAudit(tx, {
      actor: auditActor(session),
      action: input.decision === "approve" ? "avatar.approved" : "avatar.rejected",
      resource: { type: "ProfilePhoto", id: photo.id },
      ip: input.ipAddress,
      metadata: { userId: photo.userId },
    });
    // [VI] G2-13: báo người gửi ảnh qua notifications (lý do từ chối không đi theo sự kiện).
    // [EN] G2-13: tells the submitter via notifications (the reject reason stays out of the event).
    await emitEvent(tx, {
      type: "profilePhoto.reviewed",
      aggregateId: photo.id,
      payload: {
        photoId: photo.id,
        userId: photo.userId,
        decision: input.decision === "approve" ? "approved" : "rejected",
      },
      actor: { kind: "user", id: session.user.id },
      occurredAt: now,
    });
    return true;
  });
  if (!done) return fail("already_reviewed");
  for (const key of dropped) await dropFile(deps, key);
  return { ok: true, decision: input.decision };
}

// ───────────── Xem ảnh / Serving ─────────────

/** [VI] Kết quả xin link ảnh. / [EN] Photo link outcome. */
export type PhotoLinkResult = { ok: true; url: string } | PhotoFailure;

/**
 * [VI] Link tạm 5 phút tới một ảnh: ảnh đang dùng (đã duyệt) thì ai đăng nhập cũng xem; ảnh chờ chỉ chủ ảnh và người
 *      duyệt. Ảnh khác như không có.
 * [EN] A 5-minute link to a photo: the current approved photo for any signed-in user; a pending photo only for its
 *      owner and reviewers. Anything else looks missing.
 * @req 6.1, 9
 */
export async function photoLink(
  deps: PhotoDeps,
  session: SessionView,
  photoId: string,
): Promise<PhotoLinkResult> {
  if (!isUuid(photoId)) return fail("not_found");
  const photo = await repo.findPhoto(deps.db, photoId);
  if (!photo) return fail("not_found");
  let visible = false;
  if (photo.status === "APPROVED") {
    visible = (await repo.avatarPhotoIdOf(deps.db, photo.userId)) === photo.id;
  } else if (photo.status === "PENDING") {
    visible = photo.userId === session.user.id || isReviewer(deps, session);
  }
  if (!visible) return fail("not_found");
  const url = await deps.files.signedUrl(photo.fileKey, {
    downloadName: `anh-dai-dien.${SCAN_EXTENSION[photo.contentType as ScanType]}`,
  });
  return { ok: true, url };
}
