-- [VI] G4-02: phòng gọi video của buổi học và nhật ký vào/ra (module calls). Không khóa ngoại sang ClassSession/Class
--      để calls không đụng bảng của module khác (ADR-0002).
-- [EN] G4-02: per-session video call rooms and the join/leave log (calls module). No foreign key to ClassSession/Class,
--      so calls never touches another module's tables (ADR-0002).


-- CreateEnum
CREATE TYPE "CallRoomStatus" AS ENUM ('OPEN', 'ENDED');

-- CreateEnum
CREATE TYPE "CallEndCause" AS ENUM ('MANUAL', 'EXPIRED', 'EMPTY');

-- CreateEnum
CREATE TYPE "CallLogEvent" AS ENUM ('JOINED', 'LEFT');

-- CreateTable
CREATE TABLE "CallRoom" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "roomName" VARCHAR(64) NOT NULL,
    "status" "CallRoomStatus" NOT NULL DEFAULT 'OPEN',
    "opensAt" TIMESTAMPTZ(3) NOT NULL,
    "closesAt" TIMESTAMPTZ(3) NOT NULL,
    "openedById" UUID NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),
    "endedById" UUID,
    "endCause" "CallEndCause",
    "screenShareUserIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CallRoom_pkey" PRIMARY KEY ("id"),
    -- [VI] Khung giờ hợp lệ; đã đóng thì phải có lúc đóng và lý do. / [EN] A sane window; a closed room records when and why.
    CONSTRAINT "CallRoom_window" CHECK ("closesAt" > "opensAt"),
    CONSTRAINT "CallRoom_ended" CHECK (("status" = 'ENDED') = ("endedAt" IS NOT NULL AND "endCause" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "CallParticipantLog" (
    "id" UUID NOT NULL,
    "roomId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "event" "CallLogEvent" NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "webhookId" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallParticipantLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallRoom_sessionId_key" ON "CallRoom"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "CallRoom_roomName_key" ON "CallRoom"("roomName");

-- CreateIndex
CREATE INDEX "CallRoom_status_closesAt_idx" ON "CallRoom"("status", "closesAt");

-- CreateIndex
CREATE INDEX "CallRoom_classId_idx" ON "CallRoom"("classId");

-- CreateIndex
CREATE UNIQUE INDEX "CallParticipantLog_webhookId_key" ON "CallParticipantLog"("webhookId");

-- CreateIndex
CREATE INDEX "CallParticipantLog_roomId_at_idx" ON "CallParticipantLog"("roomId", "at");

-- AddForeignKey
ALTER TABLE "CallParticipantLog" ADD CONSTRAINT "CallParticipantLog_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "CallRoom"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

