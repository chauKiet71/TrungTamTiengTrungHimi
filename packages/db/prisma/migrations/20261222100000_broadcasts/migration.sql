-- [VI] G6-05 (3K): lưu mỗi lần admin gửi thông báo cho toàn trung tâm, một lớp hoặc một người. Khóa chính do form tạo
--      sẵn nên bấm gửi hai lần chỉ lưu một lần. CHECK giữ phạm vi và đích khớp nhau, chữ không rỗng, có người nhận.
--      Index trên Notification.dedupeKey để đếm số người đã đọc của một lần gửi.
-- [EN] G6-05 (3K): stores each admin broadcast to the whole centre, one class or one person. The form supplies the
--      primary key, so a double click stores one row. CHECKs keep scope and target consistent, text non-blank and at
--      least one recipient. The Notification.dedupeKey index counts the readers of one broadcast.

-- CreateEnum
CREATE TYPE "BroadcastScope" AS ENUM ('CENTER', 'CLASS', 'PERSON');

-- CreateTable
CREATE TABLE "Broadcast" (
    "id" UUID NOT NULL,
    "scope" "BroadcastScope" NOT NULL,
    "classId" UUID,
    "targetUserId" UUID,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "recipients" INTEGER NOT NULL,
    "sentById" UUID NOT NULL,
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Broadcast_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Broadcast_target_check" CHECK (
        ("scope" = 'CENTER' AND "classId" IS NULL AND "targetUserId" IS NULL)
        OR ("scope" = 'CLASS' AND "classId" IS NOT NULL AND "targetUserId" IS NULL)
        OR ("scope" = 'PERSON' AND "classId" IS NULL AND "targetUserId" IS NOT NULL)
    ),
    CONSTRAINT "Broadcast_text_check" CHECK (btrim("title") <> '' AND btrim("body") <> ''),
    CONSTRAINT "Broadcast_recipients_check" CHECK ("recipients" > 0)
);

-- CreateIndex
CREATE INDEX "Broadcast_sentAt_idx" ON "Broadcast"("sentAt");

-- CreateIndex
CREATE INDEX "Notification_dedupeKey_idx" ON "Notification"("dedupeKey");
