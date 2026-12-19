-- CreateTable
CREATE TABLE "Material" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "fileName" VARCHAR(160) NOT NULL,
    "fileKey" VARCHAR(200) NOT NULL,
    "contentType" VARCHAR(120) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Material_fileKey_key" ON "Material"("fileKey");

-- CreateIndex
CREATE INDEX "Material_classId_createdAt_idx" ON "Material"("classId", "createdAt");

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- [VI] Ràng buộc thêm (G2-08): file có dung lượng 1 byte tới 20 MB, tên không rỗng.
-- [EN] Extra constraints (G2-08): file size between 1 byte and 20 MB, a non-empty title.
ALTER TABLE "Material" ADD CONSTRAINT "Material_size" CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 20971520);
ALTER TABLE "Material" ADD CONSTRAINT "Material_title_present" CHECK (length(btrim("title")) > 0 AND length(btrim("fileName")) > 0);
