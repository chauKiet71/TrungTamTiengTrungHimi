-- [VI] G2B-03: kết quả test xếp lớp của lead (điểm từng kỹ năng, trình độ đề xuất). Chỉ thêm, không xóa gì. Xóa theo
--      lead. CHECK: điểm 0–100, có ít nhất một kỹ năng được chấm.
-- [EN] G2B-03: lead placement test results (per-skill scores, recommended level). Additive only. Deleted with the
--      lead. CHECK: scores 0–100, at least one skill scored.

-- CreateTable
CREATE TABLE "PlacementTest" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "listening" SMALLINT,
    "speaking" SMALLINT,
    "reading" SMALLINT,
    "writing" SMALLINT,
    "recommendedLevel" "ChineseLevel" NOT NULL,
    "note" VARCHAR(500),
    "testedAt" TIMESTAMPTZ(3) NOT NULL,
    "testerId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlacementTest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlacementTest_scores_check" CHECK (
        ("listening" IS NULL OR "listening" BETWEEN 0 AND 100)
        AND ("speaking" IS NULL OR "speaking" BETWEEN 0 AND 100)
        AND ("reading" IS NULL OR "reading" BETWEEN 0 AND 100)
        AND ("writing" IS NULL OR "writing" BETWEEN 0 AND 100)
        AND COALESCE("listening", "speaking", "reading", "writing") IS NOT NULL
    )
);

-- CreateIndex
CREATE INDEX "PlacementTest_leadId_testedAt_idx" ON "PlacementTest"("leadId", "testedAt");

-- AddForeignKey
ALTER TABLE "PlacementTest" ADD CONSTRAINT "PlacementTest_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
