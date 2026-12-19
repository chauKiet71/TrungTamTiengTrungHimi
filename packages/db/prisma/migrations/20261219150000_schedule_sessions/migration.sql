-- [VI] G2-05: buổi học cụ thể của lớp (thời khóa biểu, báo nghỉ, dạy bù). Ràng buộc ở tầng DB: giờ kết thúc sau giờ bắt
--      đầu, bài số hợp lệ, buổi tại phòng phải có phòng (và khóa phòng đi cùng tên phòng), buổi đã nghỉ phải có giờ báo
--      nghỉ, chỉ buổi dạy bù mới trỏ tới buổi nghỉ. Trùng GV/phòng chỉ cảnh báo ở app (3E), không chặn ở DB.
-- [EN] G2-05: concrete class sessions (timetable, cancellations, make-ups). DB-level rules: end after start, a valid
--      lesson number, an in-room session has a room (and its key goes with the name), a cancelled session has its
--      cancellation time, only make-ups point at a cancelled session. Teacher/room clashes are warnings in the app (3E),
--      not blocked by the DB.
-- @req 3E

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SessionKind" AS ENUM ('REGULAR', 'MAKEUP');

-- CreateTable
CREATE TABLE "ClassSession" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "lessonNo" INTEGER NOT NULL,
    "kind" "SessionKind" NOT NULL DEFAULT 'REGULAR',
    "status" "SessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "teacherId" UUID,
    "online" BOOLEAN NOT NULL,
    "room" VARCHAR(60),
    "roomKey" VARCHAR(60),
    "movedFrom" TIMESTAMPTZ(3),
    "makeupForId" UUID,
    "cancelReason" VARCHAR(200),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledById" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClassSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClassSession_makeupForId_key" ON "ClassSession"("makeupForId");

-- CreateIndex
CREATE INDEX "ClassSession_classId_startsAt_idx" ON "ClassSession"("classId", "startsAt");

-- CreateIndex
CREATE INDEX "ClassSession_teacherId_startsAt_idx" ON "ClassSession"("teacherId", "startsAt");

-- CreateIndex
CREATE INDEX "ClassSession_roomKey_startsAt_idx" ON "ClassSession"("roomKey", "startsAt");

-- CreateIndex
CREATE INDEX "ClassSession_startsAt_idx" ON "ClassSession"("startsAt");

-- AddForeignKey
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_makeupForId_fkey" FOREIGN KEY ("makeupForId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- [VI] Luật của buổi học. / [EN] Session rules.
ALTER TABLE "ClassSession"
  ADD CONSTRAINT "ClassSession_time_ordered" CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT "ClassSession_lesson_range" CHECK ("lessonNo" BETWEEN 1 AND 300),
  ADD CONSTRAINT "ClassSession_room_when_offline" CHECK ("online" OR "room" IS NOT NULL),
  ADD CONSTRAINT "ClassSession_room_key_with_room" CHECK (("room" IS NULL) = ("roomKey" IS NULL)),
  ADD CONSTRAINT "ClassSession_cancel_fields" CHECK (
    ("status" = 'SCHEDULED' AND "cancelledAt" IS NULL)
    OR ("status" = 'CANCELLED' AND "cancelledAt" IS NOT NULL)
  ),
  ADD CONSTRAINT "ClassSession_makeup_kind" CHECK ("makeupForId" IS NULL OR "kind" = 'MAKEUP');
