-- CreateEnum
CREATE TYPE "PhotoStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REPLACED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatarPhotoId" UUID;

-- CreateTable
CREATE TABLE "ProfilePhoto" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "fileKey" VARCHAR(200) NOT NULL,
    "contentType" VARCHAR(40) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "status" "PhotoStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedById" UUID,
    "rejectReason" VARCHAR(200),

    CONSTRAINT "ProfilePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProfilePhoto_fileKey_key" ON "ProfilePhoto"("fileKey");

-- CreateIndex
CREATE INDEX "ProfilePhoto_status_createdAt_idx" ON "ProfilePhoto"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ProfilePhoto_userId_createdAt_idx" ON "ProfilePhoto"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ProfilePhoto" ADD CONSTRAINT "ProfilePhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- [VI] Mỗi người tối đa một ảnh đang chờ duyệt; dung lượng hợp lệ. / [EN] At most one pending photo per user; sane size.
CREATE UNIQUE INDEX "ProfilePhoto_one_pending" ON "ProfilePhoto"("userId") WHERE "status" = 'PENDING';
ALTER TABLE "ProfilePhoto" ADD CONSTRAINT "ProfilePhoto_size" CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 5242880);
ALTER TABLE "ProfilePhoto" ADD CONSTRAINT "ProfilePhoto_reject_reason" CHECK ("status" <> 'REJECTED' OR btrim(coalesce("rejectReason", '')) <> '');
