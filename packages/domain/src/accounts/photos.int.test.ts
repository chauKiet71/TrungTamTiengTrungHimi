/**
 * [VI] Test tích hợp ảnh đại diện (G2-09) với Postgres thật và kho file trong bộ nhớ: HV gửi ảnh thì chờ duyệt, người
 *      khác chưa xem được, chủ ảnh và Giáo vụ xem được; gửi lại thì ảnh chờ cũ bị thay; GV không duyệt được; từ chối phải
 *      có lý do và người gửi thấy lý do; duyệt thì ai cũng xem được và ảnh cũ bị xóa; admin gửi ảnh thì duyệt luôn; PDF
 *      bị từ chối; gỡ ảnh.
 * [EN] Avatar integration tests (G2-09) against a real Postgres and an in-memory file store: a student's photo waits
 *      for review, others cannot see it, the owner and staff can; resubmitting replaces the pending one; teachers
 *      cannot review; rejecting needs a reason the submitter sees; approval makes it visible to all and deletes the old
 *      file; admin photos are approved at once; PDFs are refused; removing a photo.
 * @req 6.1, 7, 9
 */
import { hashPassword } from "@ttt/crypto";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMemoryFileStore, type MemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  createMemoryLoginThrottle,
  myPhotoState,
  pendingPhotoCount,
  pendingPhotoQueue,
  photoLink,
  removeMyPhoto,
  reviewPhoto,
  signIn,
  submitPhoto,
  type AccountsDeps,
  type PhotoDeps,
  type SessionView,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7, 8]);
const PDF = new TextEncoder().encode("%PDF-1.4\n% x\n");

describe.skipIf(!hasInfra)("avatars (integration)", () => {
  let db: DbClient;
  let accounts: AccountsDeps;
  let deps: PhotoDeps;
  let files: MemoryFileStore;
  let staff: SessionView;
  let teacher: SessionView;
  let learner: SessionView;
  let other: SessionView;
  const users: string[] = [];
  let seq = 0;

  async function signInAgain(userId: string): Promise<{ token: string; session: SessionView }> {
    const row = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { username: true },
    });
    const result = await signIn(accounts, { username: row.username, password: PASSWORD });
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    return { token: result.token, session: result.session };
  }

  async function newUser(role: "STAFF" | "TEACHER" | "STUDENT"): Promise<SessionView> {
    seq += 1;
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const user = await db.user.create({
      data: {
        username: `av${run}.${String(seq)}`,
        displayName: `Người thử ảnh ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: branch.id } },
      },
    });
    users.push(user.id);
    return (await signInAgain(user.id)).session;
  }

  beforeAll(async () => {
    db = getDb();
    files = createMemoryFileStore();
    accounts = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: Buffer.alloc(32, 7),
      now: () => new Date(),
    };
    deps = { db, transact: transactionRunner(db), files, now: () => new Date() };
    staff = await newUser("STAFF");
    teacher = await newUser("TEACHER");
    learner = await newUser("STUDENT");
    other = await newUser("STUDENT");
  });

  afterAll(async () => {
    if (!hasInfra) return;
    await db.profilePhoto.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("ảnh HV chờ duyệt: chỉ chủ ảnh và người duyệt xem được; gửi lại thì thay ảnh chờ", async () => {
    expect(await submitPhoto(deps, learner, { file: PDF })).toEqual({
      ok: false,
      reason: "file_type",
    });
    expect(await submitPhoto(deps, learner, { file: null })).toEqual({
      ok: false,
      reason: "file_missing",
    });
    const first = await submitPhoto(deps, learner, { file: PNG });
    if (!first.ok) throw new Error(first.reason);
    expect(first.status).toBe("PENDING");
    expect((await photoLink(deps, learner, first.photoId)).ok).toBe(true);
    expect((await photoLink(deps, staff, first.photoId)).ok).toBe(true);
    expect(await photoLink(deps, other, first.photoId)).toEqual({ ok: false, reason: "not_found" });
    expect(await photoLink(deps, teacher, first.photoId)).toEqual({
      ok: false,
      reason: "not_found",
    });

    const second = await submitPhoto(deps, learner, { file: JPG });
    if (!second.ok) throw new Error(second.reason);
    const replaced = await db.profilePhoto.findUniqueOrThrow({ where: { id: first.photoId } });
    expect(replaced.status).toBe("REPLACED");
    expect(files.objects.has(replaced.fileKey)).toBe(false);
    const state = await myPhotoState(deps, learner);
    expect(state.pending?.id).toBe(second.photoId);
    expect(state.currentPhotoId).toBeNull();
    // [VI] Phiên vẫn chưa có ảnh (ảnh chờ không lên menu). / [EN] The session has no photo yet (pending is not shown).
    const { session } = await signInAgain(learner.user.id);
    expect(session.user.photoId).toBeNull();
  });

  it("GV không duyệt được; từ chối cần lý do và người gửi thấy lý do", async () => {
    const state = await myPhotoState(deps, learner);
    const photoId = state.pending?.id ?? "";
    expect(await pendingPhotoQueue(deps, teacher)).toEqual({ ok: false, reason: "forbidden" });
    expect(await pendingPhotoCount(deps, teacher)).toBeNull();
    expect(await reviewPhoto(deps, teacher, { photoId, decision: "approve" })).toEqual({
      ok: false,
      reason: "forbidden",
    });
    const queue = await pendingPhotoQueue(deps, staff);
    if (!queue.ok) throw new Error(queue.reason);
    expect(queue.items.map((item) => item.id)).toContain(photoId);
    expect(await reviewPhoto(deps, staff, { photoId, decision: "reject", reason: "  " })).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(
      await reviewPhoto(deps, staff, {
        photoId,
        decision: "reject",
        reason: "Ảnh có số điện thoại",
      }),
    ).toEqual({ ok: true, decision: "reject" });
    expect(await reviewPhoto(deps, staff, { photoId, decision: "approve" })).toEqual({
      ok: false,
      reason: "already_reviewed",
    });
    const after = await myPhotoState(deps, learner);
    expect(after.pending).toBeNull();
    expect(after.rejected?.reason).toBe("Ảnh có số điện thoại");
    expect(await photoLink(deps, learner, photoId)).toEqual({ ok: false, reason: "not_found" });
    const audit = await db.auditLog.findFirst({
      where: { action: "avatar.rejected", resourceId: photoId },
    });
    expect(audit).not.toBeNull();
  });

  it("duyệt thì ai cũng xem được, ảnh cũ bị thay và xóa file", async () => {
    const one = await submitPhoto(deps, learner, { file: PNG });
    if (!one.ok) throw new Error(one.reason);
    expect(await reviewPhoto(deps, staff, { photoId: one.photoId, decision: "approve" })).toEqual({
      ok: true,
      decision: "approve",
    });
    expect((await photoLink(deps, other, one.photoId)).ok).toBe(true);
    const state = await myPhotoState(deps, learner);
    expect(state.currentPhotoId).toBe(one.photoId);
    expect(state.rejected).toBeNull();
    const { session } = await signInAgain(learner.user.id);
    expect(session.user.photoId).toBe(one.photoId);

    const two = await submitPhoto(deps, learner, { file: JPG });
    if (!two.ok) throw new Error(two.reason);
    // [VI] Trong lúc chờ, người khác vẫn thấy ảnh đã duyệt. / [EN] While pending, others still see the approved one.
    expect((await photoLink(deps, other, one.photoId)).ok).toBe(true);
    expect((await photoLink(deps, other, two.photoId)).ok).toBe(false);
    await reviewPhoto(deps, staff, { photoId: two.photoId, decision: "approve" });
    const old = await db.profilePhoto.findUniqueOrThrow({ where: { id: one.photoId } });
    expect(old.status).toBe("REPLACED");
    expect(files.objects.has(old.fileKey)).toBe(false);
    expect((await photoLink(deps, other, one.photoId)).ok).toBe(false);
    expect((await photoLink(deps, other, two.photoId)).ok).toBe(true);
  });

  it("admin gửi ảnh thì duyệt luôn; gỡ ảnh", async () => {
    const own = await submitPhoto(deps, staff, { file: PNG });
    if (!own.ok) throw new Error(own.reason);
    expect(own.status).toBe("APPROVED");
    expect((await photoLink(deps, learner, own.photoId)).ok).toBe(true);
    expect(await removeMyPhoto(deps, staff)).toEqual({ ok: true });
    expect((await photoLink(deps, learner, own.photoId)).ok).toBe(false);
    expect(await removeMyPhoto(deps, staff)).toEqual({ ok: false, reason: "not_found" });
  });
});
