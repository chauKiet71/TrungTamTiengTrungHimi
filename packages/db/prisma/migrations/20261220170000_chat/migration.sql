-- [VI] G3-06: chat. Chỉ thêm, không sửa dữ liệu cũ. Cuộc trò chuyện (1-1 giữa bạn bè, nhóm lớp, hộp thư Trung tâm),
--      thành viên (rời nhóm thì đặt leftAt), tin nhắn (bản đã che + bản gốc mã hóa, cờ, tệp đính kèm, thu hồi).
--      CHECK: mỗi loại chỉ có đúng cột của mình (1-1: cặp người id thấp trước; nhóm lớp: lớp; Trung tâm: chủ hộp thư);
--      rời nhóm sau khi vào; cờ không rỗng (mảng có thể trống); tin văn bản không có tệp, ảnh/file có đủ khóa, tên, loại,
--      cỡ dương; đã thu hồi thì có người thu hồi và ngược lại.
--      Index một phần: mỗi người một dòng thành viên đang ở trong một cuộc trò chuyện.
-- [EN] G3-06: chat. Additive only. Conversations (1-1 between friends, class group, centre inbox), members (leaving
--      sets leftAt), messages (masked text + sealed original, flags, attachment, recall).
--      CHECK: each kind carries exactly its own columns (1-1: the pair, low id first; class: the class; centre: the
--      inbox owner); leaving after joining; flags never null (the array may be empty); text messages have no file,
--      images/files have key, name, type and a positive size; recalled iff a recaller is set.
--      Partial index: one live membership per person per conversation.

-- CreateEnum
CREATE TYPE "ConversationKind" AS ENUM ('DIRECT', 'CLASS', 'CENTER');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'IMAGE', 'FILE');

-- CreateEnum
CREATE TYPE "MessageFlag" AS ENUM ('PHONE_MASKED', 'CONTACT_MASKED', 'SUSPICIOUS', 'OCR_HIT', 'RECALLED');

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "kind" "ConversationKind" NOT NULL,
    "userLowId" UUID,
    "userHighId" UUID,
    "classId" UUID,
    "ownerUserId" UUID,
    "title" VARCHAR(120),
    "readOnlyAt" TIMESTAMPTZ(3),
    "lastMessageAt" TIMESTAMPTZ(3),
    "staffReadAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Conversation_kind_columns" CHECK (
        ("kind" = 'DIRECT' AND "userLowId" IS NOT NULL AND "userHighId" IS NOT NULL AND "userLowId" < "userHighId"
            AND "classId" IS NULL AND "ownerUserId" IS NULL)
        OR ("kind" = 'CLASS' AND "classId" IS NOT NULL
            AND "userLowId" IS NULL AND "userHighId" IS NULL AND "ownerUserId" IS NULL)
        OR ("kind" = 'CENTER' AND "ownerUserId" IS NOT NULL
            AND "userLowId" IS NULL AND "userHighId" IS NULL AND "classId" IS NULL)
    )
);

-- CreateTable
CREATE TABLE "ConversationMember" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMPTZ(3),
    "lastReadAt" TIMESTAMPTZ(3),

    CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConversationMember_left_after_join" CHECK ("leftAt" IS NULL OR "leftAt" >= "joinedAt")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "kind" "MessageKind" NOT NULL DEFAULT 'TEXT',
    "body" VARCHAR(4000) NOT NULL,
    "originalBox" TEXT,
    "flags" "MessageFlag"[] DEFAULT ARRAY[]::"MessageFlag"[],
    "fileKey" VARCHAR(200),
    "fileName" VARCHAR(200),
    "fileMime" VARCHAR(100),
    "fileSize" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remaskedAt" TIMESTAMPTZ(3),
    "recalledAt" TIMESTAMPTZ(3),
    "recalledById" UUID,
    "recallReason" VARCHAR(300),

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Message_flags_not_null" CHECK ("flags" IS NOT NULL),
    CONSTRAINT "Message_file_columns" CHECK (
        ("kind" = 'TEXT' AND "fileKey" IS NULL AND "fileName" IS NULL AND "fileMime" IS NULL AND "fileSize" IS NULL)
        OR ("kind" IN ('IMAGE', 'FILE') AND "fileKey" IS NOT NULL AND "fileName" IS NOT NULL
            AND "fileMime" IS NOT NULL AND "fileSize" > 0)
    ),
    CONSTRAINT "Message_recall" CHECK (("recalledAt" IS NULL) = ("recalledById" IS NULL))
);

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_classId_key" ON "Conversation"("classId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_ownerUserId_key" ON "Conversation"("ownerUserId");

-- CreateIndex
CREATE INDEX "Conversation_kind_lastMessageAt_idx" ON "Conversation"("kind", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_userLowId_userHighId_key" ON "Conversation"("userLowId", "userHighId");

-- CreateIndex
CREATE INDEX "ConversationMember_userId_leftAt_idx" ON "ConversationMember"("userId", "leftAt");

-- CreateIndex
CREATE INDEX "ConversationMember_conversationId_leftAt_idx" ON "ConversationMember"("conversationId", "leftAt");

-- [VI] Mỗi người một dòng thành viên đang ở trong một cuộc trò chuyện. / [EN] One live membership per person.
CREATE UNIQUE INDEX "ConversationMember_one_live" ON "ConversationMember"("conversationId", "userId") WHERE "leftAt" IS NULL;

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_senderId_createdAt_idx" ON "Message"("senderId", "createdAt");

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userLowId_fkey" FOREIGN KEY ("userLowId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userHighId_fkey" FOREIGN KEY ("userHighId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
