/**
 * [VI] Test tích hợp quét ảnh đại diện (G5-04) với Postgres thật: HV gửi ảnh phát `profilePhoto.submitted`; consumer
 *      `moderation.scanProfilePhoto` tạo đúng một yêu cầu quét (chạy lại không thêm); ghi kết quả sạch thì ảnh tự duyệt
 *      trong cùng transaction, trả file ảnh cũ để worker xóa; ảnh có phát hiện vẫn ẩn và vào hàng duyệt; ảnh bị thay
 *      trước khi consumer chạy thì không tạo yêu cầu.
 * [EN] Avatar scan integration tests (G5-04) against a real Postgres: a student's photo emits `profilePhoto.submitted`;
 *      the `moderation.scanProfilePhoto` consumer creates exactly one scan request (a rerun adds none); a clean outcome
 *      auto-approves the photo in the same transaction and hands back the old file for the worker to delete; a hit
 *      stays hidden and joins the review queue; a photo replaced before the consumer runs gets no request.
 * @req 6.1, 6.3.6
 */
import { hashPassword } from "@ttt/crypto";
import type { EventEnvelope } from "@ttt/shared/events";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createMemoryLoginThrottle,
  myPhotoState,
  pendingPhotoQueue,
  signIn,
  submitPhoto,
  type AccountsDeps,
  type PhotoDeps,
  type SessionView,
} from "../accounts";
import { createMemoryFileStore } from "../kernel/file-store";
import { getDb, transactionRunner, type DbClient } from "../kernel/runtime";
import {
  recordScanFailure,
  recordScanOutcome,
  scanJob,
  scanProfilePhotoConsumer,
  type ModerationDeps,
} from "./index";

const envFile = fileURLToPath(new URL("../../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const hasInfra = Boolean(process.env.DATABASE_URL);

const PASSWORD = "Mật-khẩu-thử-2026";
const run = randomBytes(4).toString("hex");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

describe.skipIf(!hasInfra)("avatar scanning (integration)", () => {
  let db: DbClient;
  let photos: PhotoDeps;
  let moderation: ModerationDeps;
  let staff: SessionView;
  let learner: SessionView;
  const users: string[] = [];
  let seq = 0;

  async function newUser(role: "STAFF" | "STUDENT"): Promise<SessionView> {
    seq += 1;
    const branch = await db.branch.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
    const user = await db.user.create({
      data: {
        username: `scan${run}.${String(seq)}`,
        displayName: `Người thử quét ${String(seq)}`,
        passwordHash: await hashPassword(PASSWORD),
        roleGrants: { create: { role, branchId: branch.id } },
      },
    });
    users.push(user.id);
    const accounts: AccountsDeps = {
      db,
      transact: transactionRunner(db),
      throttle: createMemoryLoginThrottle(() => new Date()),
      twoFactorKey: Buffer.alloc(32, 7),
      now: () => new Date(),
    };
    const result = await signIn(accounts, { username: user.username, password: PASSWORD });
    if (!result.ok) throw new Error(result.reason);
    return result.session;
  }

  /** [VI] Sự kiện `profilePhoto.submitted` mà dispatcher sẽ giao. / [EN] The event the dispatcher would deliver. */
  async function submittedEvent(photoId: string): Promise<EventEnvelope<"profilePhoto.submitted">> {
    const row = await db.outbox.findFirstOrThrow({
      where: { type: "profilePhoto.submitted", aggregateId: photoId },
    });
    return {
      eventId: row.eventId,
      type: "profilePhoto.submitted",
      version: 1,
      aggregateId: photoId,
      occurredAt: row.occurredAt.toISOString(),
      actor: { kind: "user", id: learner.user.id },
      correlationId: randomUUID(),
      payload: row.payload as EventEnvelope<"profilePhoto.submitted">["payload"],
    };
  }

  async function deliver(photoId: string): Promise<void> {
    const event = await submittedEvent(photoId);
    await db.$transaction((tx) => scanProfilePhotoConsumer.handle(tx, event));
  }

  const requestOf = (photoId: string) =>
    db.scanRequest.findMany({ where: { subjectType: "profilePhoto", subjectId: photoId } });

  async function submit(): Promise<string> {
    const result = await submitPhoto(photos, learner, { file: PNG });
    if (!result.ok) throw new Error(result.reason);
    return result.photoId;
  }

  beforeAll(async () => {
    db = getDb();
    photos = {
      db,
      transact: transactionRunner(db),
      files: createMemoryFileStore(),
      now: () => new Date(),
    };
    moderation = { db, transact: transactionRunner(db), now: () => new Date() };
    staff = await newUser("STAFF");
    learner = await newUser("STUDENT");
  });

  afterAll(async () => {
    if (!hasInfra) return;
    const photoIds = (
      await db.profilePhoto.findMany({ where: { userId: { in: users } }, select: { id: true } })
    ).map((row) => row.id);
    const scans = await db.scanRequest.findMany({
      where: { subjectId: { in: photoIds } },
      select: { id: true },
    });
    await db.outbox.deleteMany({
      where: { aggregateId: { in: [...photoIds, ...scans.map((scan) => scan.id)] } },
    });
    await db.scanRequest.deleteMany({ where: { subjectId: { in: photoIds } } });
    await db.user.updateMany({ where: { id: { in: users } }, data: { avatarPhotoId: null } });
    await db.profilePhoto.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("ảnh sạch tự duyệt; ảnh mới sạch thay ảnh cũ và trả file cũ để xóa", async () => {
    const first = await submit();
    await deliver(first);
    await deliver(first);
    const [request] = await requestOf(first);
    expect(await requestOf(first)).toHaveLength(1);
    if (!request) throw new Error("no request");
    expect(request).toMatchObject({ status: "PENDING", contentType: "image/png" });
    expect((await scanJob(moderation, request.id))?.fileKey).toBe(request.fileKey);

    const clean = { verdict: "clean" as const, findings: [], attempts: 1, durationMs: 900 };
    expect(await recordScanOutcome(moderation, request.id, clean)).toEqual({
      recorded: true,
      releasedFileKeys: [],
    });
    expect((await myPhotoState(photos, learner)).currentPhotoId).toBe(first);

    const second = await submit();
    await deliver(second);
    const [next] = await requestOf(second);
    if (!next) throw new Error("no request");
    const firstKey = (await db.profilePhoto.findUniqueOrThrow({ where: { id: first } })).fileKey;
    expect(await recordScanOutcome(moderation, next.id, clean)).toEqual({
      recorded: true,
      releasedFileKeys: [firstKey],
    });
    expect((await myPhotoState(photos, learner)).currentPhotoId).toBe(second);
    expect((await db.profilePhoto.findUniqueOrThrow({ where: { id: first } })).status).toBe(
      "REPLACED",
    );
  });

  it("có phát hiện hoặc quét lỗi thì vẫn ẩn và vào hàng duyệt", async () => {
    const current = (await myPhotoState(photos, learner)).currentPhotoId;
    const hit = await submit();
    await deliver(hit);
    const [request] = await requestOf(hit);
    if (!request) throw new Error("no request");
    expect(
      (
        await recordScanOutcome(moderation, request.id, {
          verdict: "hit",
          findings: ["qr"],
          attempts: 1,
          durationMs: 500,
        })
      ).releasedFileKeys,
    ).toEqual([]);
    const state = await myPhotoState(photos, learner);
    expect(state.currentPhotoId).toBe(current);
    expect(state.pending).toMatchObject({ id: hit, checking: false });
    const queue = await pendingPhotoQueue(photos, staff);
    if (!queue.ok) throw new Error(queue.reason);
    expect(queue.items.find((item) => item.id === hit)?.scan).toEqual({
      outcome: "hit",
      findings: ["qr"],
    });

    const broken = await submit();
    await deliver(broken);
    const [failing] = await requestOf(broken);
    if (!failing) throw new Error("no request");
    expect((await recordScanFailure(moderation, failing.id, { attempts: 3 })).recorded).toBe(true);
    const after = await pendingPhotoQueue(photos, staff);
    if (!after.ok) throw new Error(after.reason);
    expect(after.items.find((item) => item.id === broken)?.scan.outcome).toBe("failed");
  });

  it("ảnh bị thay trước khi consumer chạy thì không tạo yêu cầu quét", async () => {
    const stale = await submit();
    await submit();
    await deliver(stale);
    expect(await requestOf(stale)).toHaveLength(0);
  });
});
