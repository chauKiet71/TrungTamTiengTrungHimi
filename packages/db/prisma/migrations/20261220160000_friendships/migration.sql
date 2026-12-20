-- [VI] G3-05: kết bạn. Chỉ thêm, không sửa dữ liệu cũ. Cài đặt một dòng (id = 1, ngưỡng tuổi 10–25), lời mời kết bạn,
--      quan hệ bạn bè theo cặp (giữ lại khi kết thúc để lịch sử chat 1-1 còn đọc được), chặn.
--      CHECK: cài đặt chỉ có dòng 1; không tự mời, tự chặn chính mình; cặp bạn bè lưu theo thứ tự id thấp trước; đã kết
--      thúc thì có lý do và ngược lại; lời mời đang chờ thì chưa có thời điểm trả lời, đã trả lời thì có.
--      Index một phần: mỗi cặp một lời mời đang chờ, một quan hệ đang có.
-- [EN] G3-05: friendships. Additive only. A single settings row (id = 1, age threshold 10–25), friend requests,
--      per-pair friendships (kept when ended so the 1-1 history stays readable), blocks.
--      CHECK: settings only row 1; no self request or self block; pairs stored low id first; ended iff a reason is
--      set; pending requests have no response time, answered ones do.
--      Partial indexes: one pending request and one live friendship per pair.

-- CreateEnum
CREATE TYPE "FriendRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FriendshipEndReason" AS ENUM ('UNFRIENDED', 'BLOCKED', 'REVOKED');

-- CreateTable
CREATE TABLE "FriendshipSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "minorAgeThreshold" INTEGER NOT NULL DEFAULT 16,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FriendshipSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FriendshipSettings_single_row" CHECK ("id" = 1),
    CONSTRAINT "FriendshipSettings_age_range" CHECK ("minorAgeThreshold" BETWEEN 10 AND 25)
);

-- CreateTable
CREATE TABLE "FriendRequest" (
    "id" UUID NOT NULL,
    "fromUserId" UUID NOT NULL,
    "toUserId" UUID NOT NULL,
    "status" "FriendRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMPTZ(3),

    CONSTRAINT "FriendRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FriendRequest_not_self" CHECK ("fromUserId" <> "toUserId"),
    CONSTRAINT "FriendRequest_responded" CHECK (("status" = 'PENDING') = ("respondedAt" IS NULL))
);

-- CreateTable
CREATE TABLE "Friendship" (
    "id" UUID NOT NULL,
    "userLowId" UUID NOT NULL,
    "userHighId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),
    "endedById" UUID,
    "endReason" "FriendshipEndReason",

    CONSTRAINT "Friendship_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Friendship_ordered_pair" CHECK ("userLowId" < "userHighId"),
    CONSTRAINT "Friendship_end_reason" CHECK (("endedAt" IS NULL) = ("endReason" IS NULL))
);

-- CreateTable
CREATE TABLE "UserBlock" (
    "id" UUID NOT NULL,
    "blockerId" UUID NOT NULL,
    "blockedId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "UserBlock_not_self" CHECK ("blockerId" <> "blockedId")
);

-- CreateIndex
CREATE INDEX "FriendRequest_toUserId_status_idx" ON "FriendRequest"("toUserId", "status");

-- CreateIndex
CREATE INDEX "FriendRequest_fromUserId_status_idx" ON "FriendRequest"("fromUserId", "status");

-- [VI] Mỗi cặp (không phân chiều) một lời mời đang chờ. / [EN] One pending request per unordered pair.
CREATE UNIQUE INDEX "FriendRequest_one_pending_per_pair" ON "FriendRequest"(LEAST("fromUserId", "toUserId"), GREATEST("fromUserId", "toUserId")) WHERE "status" = 'PENDING';

-- CreateIndex
CREATE INDEX "Friendship_userLowId_endedAt_idx" ON "Friendship"("userLowId", "endedAt");

-- CreateIndex
CREATE INDEX "Friendship_userHighId_endedAt_idx" ON "Friendship"("userHighId", "endedAt");

-- [VI] Mỗi cặp một quan hệ đang có. / [EN] One live friendship per pair.
CREATE UNIQUE INDEX "Friendship_one_live_per_pair" ON "Friendship"("userLowId", "userHighId") WHERE "endedAt" IS NULL;

-- CreateIndex
CREATE INDEX "UserBlock_blockedId_idx" ON "UserBlock"("blockedId");

-- CreateIndex
CREATE UNIQUE INDEX "UserBlock_blockerId_blockedId_key" ON "UserBlock"("blockerId", "blockedId");

-- AddForeignKey
ALTER TABLE "FriendRequest" ADD CONSTRAINT "FriendRequest_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FriendRequest" ADD CONSTRAINT "FriendRequest_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_userLowId_fkey" FOREIGN KEY ("userLowId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_userHighId_fkey" FOREIGN KEY ("userHighId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
