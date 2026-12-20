-- [VI] G2B-02: lịch hẹn với lead (gọi lại, test xếp lớp, học thử) để worker nhắc người phụ trách đúng giờ. Chỉ thêm,
--      không xóa gì. Lịch hẹn xóa theo lead. CHECK: lịch "đã hẹn" chưa có giờ đóng, lịch đã xong/hủy phải có.
-- [EN] G2B-02: lead appointments (callback, placement test, trial lesson) so the worker reminds the assignee on time.
--      Additive only. Appointments are deleted with their lead. CHECK: planned ones have no close time, done/cancelled
--      ones must have one.

-- CreateEnum
CREATE TYPE "LeadAppointmentKind" AS ENUM ('CALLBACK', 'PLACEMENT_TEST', 'TRIAL_LESSON');

-- CreateEnum
CREATE TYPE "LeadAppointmentStatus" AS ENUM ('PLANNED', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "LeadAppointment" (
    "id" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "kind" "LeadAppointmentKind" NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "assigneeId" UUID NOT NULL,
    "note" VARCHAR(300),
    "status" "LeadAppointmentStatus" NOT NULL DEFAULT 'PLANNED',
    "remindedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadAppointment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeadAppointment_closed_check" CHECK (("status" = 'PLANNED') = ("closedAt" IS NULL))
);

-- CreateIndex
CREATE INDEX "LeadAppointment_status_at_idx" ON "LeadAppointment"("status", "at");

-- CreateIndex
CREATE INDEX "LeadAppointment_assigneeId_status_at_idx" ON "LeadAppointment"("assigneeId", "status", "at");

-- CreateIndex
CREATE INDEX "LeadAppointment_leadId_at_idx" ON "LeadAppointment"("leadId", "at");

-- AddForeignKey
ALTER TABLE "LeadAppointment" ADD CONSTRAINT "LeadAppointment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
