-- [VI] G2B-04: học thử, lead ngồi học một buổi có sẵn trong lịch. Chỉ thêm, không xóa gì. Xóa theo lead hoặc theo buổi.
--      CHECK: có đến/không đến thì phải có người và giờ nhận xét; đang hẹn thì chưa có nhận xét.
-- [EN] G2B-04: trial lessons, a lead sitting in on an existing scheduled session. Additive only. Deleted with the lead
--      or the session. CHECK: attended/absent rows carry a reviewer and time; booked rows carry no review yet.

-- CreateEnum
CREATE TYPE "TrialLessonStatus" AS ENUM ('BOOKED', 'ATTENDED', 'ABSENT');

-- CreateTable
CREATE TABLE "TrialLesson" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "status" "TrialLessonStatus" NOT NULL DEFAULT 'BOOKED',
    "comment" VARCHAR(1000),
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TrialLesson_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TrialLesson_review_matches_status" CHECK (
        ("status" = 'BOOKED') = ("reviewedAt" IS NULL)
        AND ("reviewedAt" IS NULL) = ("reviewedById" IS NULL)
        AND ("comment" IS NULL OR "reviewedAt" IS NOT NULL)
    )
);

-- CreateIndex
CREATE INDEX "TrialLesson_sessionId_idx" ON "TrialLesson"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "TrialLesson_leadId_sessionId_key" ON "TrialLesson"("leadId", "sessionId");

-- AddForeignKey
ALTER TABLE "TrialLesson" ADD CONSTRAINT "TrialLesson_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrialLesson" ADD CONSTRAINT "TrialLesson_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
