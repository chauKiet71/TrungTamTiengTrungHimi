-- [VI] G5-01: bảng yêu cầu quét file của module moderation (6.3.6). Worker hỏi bảng này để đẩy job vào hàng đợi quét
--      riêng. CHECK giữ dữ liệu nhất quán: đã có kết quả thì phải có giờ quét, số lần thử và thời gian không âm, loại
--      đối tượng chỉ gồm chữ thường và dấu chấm/gạch dưới.
-- [EN] G5-01: the moderation module's file scan requests (6.3.6). The worker polls this table to push jobs onto its own
--      scan queue. CHECKs keep rows consistent: a finished scan has a scan time, attempts and duration are never
--      negative, and the subject type is a lower-case word.

-- CreateEnum
CREATE TYPE "ScanStatus" AS ENUM ('PENDING', 'CLEAN', 'HIT', 'FAILED');

-- CreateTable
CREATE TABLE "ScanRequest" (
    "id" UUID NOT NULL,
    "subjectType" VARCHAR(40) NOT NULL,
    "subjectId" UUID NOT NULL,
    "fileKey" VARCHAR(200) NOT NULL,
    "contentType" VARCHAR(120) NOT NULL,
    "fileName" VARCHAR(255),
    "status" "ScanStatus" NOT NULL DEFAULT 'PENDING',
    "findings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "queuedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scannedAt" TIMESTAMPTZ(3),
    "durationMs" INTEGER,

    CONSTRAINT "ScanRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ScanRequest_subjectType_check" CHECK ("subjectType" ~ '^[a-z][a-zA-Z]*$'),
    CONSTRAINT "ScanRequest_attempts_check" CHECK ("attempts" >= 0),
    CONSTRAINT "ScanRequest_durationMs_check" CHECK ("durationMs" IS NULL OR "durationMs" >= 0),
    CONSTRAINT "ScanRequest_scannedAt_check" CHECK (("status" = 'PENDING') = ("scannedAt" IS NULL))
);

-- CreateIndex
CREATE INDEX "ScanRequest_status_queuedAt_idx" ON "ScanRequest"("status", "queuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScanRequest_subjectType_subjectId_key" ON "ScanRequest"("subjectType", "subjectId");
