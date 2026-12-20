-- [VI] G6-01: điểm số và nhận xét (mục 3G). Bài đánh giá của lớp có thang điểm riêng; điểm từng HV kèm nhận xét đã che
--      liên lạc. Kiểm thêm: thang điểm 0 < max ≤ 1000, điểm không âm, tên bài không rỗng.
-- [EN] G6-01: grades and comments (section 3G). Class assessments carry their own scale; per-student scores with
--      contact-masked comments. Extra checks: scale 0 < max ≤ 1000, non-negative scores, non-empty titles.

-- CreateEnum
CREATE TYPE "AssessmentKind" AS ENUM ('MIDTERM', 'FINAL', 'HSK_MOCK', 'QUIZ');

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "kind" "AssessmentKind" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "takenOn" DATE NOT NULL,
    "maxScore" DECIMAL(6,2) NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Assessment_maxScore_check" CHECK ("maxScore" > 0 AND "maxScore" <= 1000),
    CONSTRAINT "Assessment_title_check" CHECK (length(btrim("title")) > 0)
);

-- CreateTable
CREATE TABLE "Grade" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "score" DECIMAL(6,2),
    "comment" VARCHAR(500),
    "recordedById" UUID NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Grade_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Grade_score_check" CHECK ("score" IS NULL OR "score" >= 0)
);

-- CreateIndex
CREATE INDEX "Assessment_classId_takenOn_idx" ON "Assessment"("classId", "takenOn");

-- CreateIndex
CREATE INDEX "Grade_studentId_idx" ON "Grade"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Grade_assessmentId_studentId_key" ON "Grade"("assessmentId", "studentId");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
