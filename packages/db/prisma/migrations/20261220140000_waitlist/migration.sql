-- [VI] G2B-05: danh sách chờ của lớp đã đủ sĩ số. Chỉ thêm, không xóa gì. Xóa theo lớp, lead hoặc HV.
--      CHECK: mỗi dòng là đúng một lead hoặc một HV.
-- [EN] G2B-05: waiting lists of full classes. Additive only. Deleted with the class, the lead or the student.
--      CHECK: each row is exactly one lead or one student.

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "leadId" UUID,
    "studentId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WaitlistEntry_one_person" CHECK (num_nonnulls("leadId", "studentId") = 1)
);

-- CreateIndex
CREATE INDEX "WaitlistEntry_classId_createdAt_idx" ON "WaitlistEntry"("classId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_classId_leadId_key" ON "WaitlistEntry"("classId", "leadId");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_classId_studentId_key" ON "WaitlistEntry"("classId", "studentId");

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
