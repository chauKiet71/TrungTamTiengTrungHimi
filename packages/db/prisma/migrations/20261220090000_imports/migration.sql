-- [VI] G2-22: nhập dữ liệu từ Excel (module imports): lô nhập ImportBatch và từng dòng đã nhập ImportItem để hủy lô.
--      Chỉ thêm, không xóa gì.
-- [EN] G2-22: Excel imports (imports module): ImportBatch and the ImportItem rows that make undo possible.
--      Additive only.

-- CreateEnum
CREATE TYPE "ImportKind" AS ENUM ('STUDENTS', 'TEACHERS', 'COURSES', 'CLASSES', 'ENROLLMENTS');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('PREVIEW', 'COMMITTED', 'UNDONE');

-- CreateEnum
CREATE TYPE "ImportDuplicateMode" AS ENUM ('SKIP', 'UPDATE');

-- CreateEnum
CREATE TYPE "ImportItemAction" AS ENUM ('CREATED', 'UPDATED');

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "ImportKind" NOT NULL,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'PREVIEW',
    "duplicateMode" "ImportDuplicateMode" NOT NULL DEFAULT 'SKIP',
    "fileName" VARCHAR(200) NOT NULL,
    "fileKey" VARCHAR(200),
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "updatedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMPTZ(3),
    "undoneAt" TIMESTAMPTZ(3),
    "undoneById" UUID,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportItem" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "rowNo" INTEGER NOT NULL,
    "action" "ImportItemAction" NOT NULL,
    "entityType" VARCHAR(30) NOT NULL,
    "entityId" UUID NOT NULL,
    "before" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_number_key" ON "ImportBatch"("number");

-- CreateIndex
CREATE INDEX "ImportBatch_status_createdAt_idx" ON "ImportBatch"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ImportBatch_createdById_idx" ON "ImportBatch"("createdById");

-- CreateIndex
CREATE INDEX "ImportItem_batchId_rowNo_idx" ON "ImportItem"("batchId", "rowNo");

-- CreateIndex
CREATE INDEX "ImportItem_entityType_entityId_idx" ON "ImportItem"("entityType", "entityId");

-- AddForeignKey
ALTER TABLE "ImportItem" ADD CONSTRAINT "ImportItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
