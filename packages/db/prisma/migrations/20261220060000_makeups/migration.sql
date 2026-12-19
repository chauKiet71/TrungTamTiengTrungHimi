-- [VI] G2-20: học bù. Bảng khách của buổi (schedule), quy định học vụ một dòng và lượt học bù (academic).
-- [EN] G2-20: make-ups. Session guests (schedule), the single-row academic policy and make-up bookings (academic).

-- CreateEnum
CREATE TYPE "ReservationExpiryOutcome" AS ENUM ('KEEP_BALANCE', 'PARTIAL_REFUND', 'CANCEL');

-- CreateEnum
CREATE TYPE "MakeupStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MakeupCancelCause" AS ENUM ('MANUAL', 'SESSION_CANCELLED');

-- CreateTable
CREATE TABLE "SessionGuest" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "refId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SessionGuest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademicPolicy" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "makeupMaxPerCourse" INTEGER NOT NULL DEFAULT 2,
    "makeupForUnexcused" BOOLEAN NOT NULL DEFAULT false,
    "reservationMaxMonths" INTEGER NOT NULL DEFAULT 6,
    "cancellationFeePercent" INTEGER NOT NULL DEFAULT 0,
    "reservationExpiry" "ReservationExpiryOutcome" NOT NULL DEFAULT 'KEEP_BALANCE',
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AcademicPolicy_pkey" PRIMARY KEY ("id"),
    -- [VI] Chỉ một dòng, giá trị trong khoảng hợp lý. / [EN] One row, values within sane ranges.
    CONSTRAINT "AcademicPolicy_single_row" CHECK ("id" = 1),
    CONSTRAINT "AcademicPolicy_ranges" CHECK (
        "makeupMaxPerCourse" BETWEEN 0 AND 20
        AND "reservationMaxMonths" BETWEEN 1 AND 24
        AND "cancellationFeePercent" BETWEEN 0 AND 100
    )
);

-- CreateTable
CREATE TABLE "MakeupBooking" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "absentSessionId" UUID NOT NULL,
    "targetSessionId" UUID NOT NULL,
    "status" "MakeupStatus" NOT NULL DEFAULT 'SCHEDULED',
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledById" UUID,
    "cancelCause" "MakeupCancelCause",

    CONSTRAINT "MakeupBooking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MakeupBooking_different_sessions" CHECK ("absentSessionId" <> "targetSessionId"),
    -- [VI] Đã hủy thì phải có lúc hủy và lý do. / [EN] Cancelled rows carry when and why.
    CONSTRAINT "MakeupBooking_cancel_fields" CHECK (
        ("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL AND "cancelCause" IS NOT NULL)
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionGuest_refId_key" ON "SessionGuest"("refId");

-- CreateIndex
CREATE INDEX "SessionGuest_studentId_idx" ON "SessionGuest"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "SessionGuest_sessionId_studentId_key" ON "SessionGuest"("sessionId", "studentId");

-- CreateIndex
CREATE INDEX "MakeupBooking_studentId_status_idx" ON "MakeupBooking"("studentId", "status");

-- CreateIndex
CREATE INDEX "MakeupBooking_targetSessionId_status_idx" ON "MakeupBooking"("targetSessionId", "status");

-- CreateIndex
CREATE INDEX "MakeupBooking_absentSessionId_idx" ON "MakeupBooking"("absentSessionId");

-- [VI] Mỗi buổi vắng của một HV chỉ có một lượt bù đang hiệu lực. / [EN] One live booking per student per missed session.
CREATE UNIQUE INDEX "MakeupBooking_one_live_per_absence" ON "MakeupBooking"("studentId", "absentSessionId")
    WHERE "status" = 'SCHEDULED';

-- AddForeignKey
ALTER TABLE "SessionGuest" ADD CONSTRAINT "SessionGuest_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionGuest" ADD CONSTRAINT "SessionGuest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MakeupBooking" ADD CONSTRAINT "MakeupBooking_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MakeupBooking" ADD CONSTRAINT "MakeupBooking_absentSessionId_fkey" FOREIGN KEY ("absentSessionId") REFERENCES "ClassSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MakeupBooking" ADD CONSTRAINT "MakeupBooking_targetSessionId_fkey" FOREIGN KEY ("targetSessionId") REFERENCES "ClassSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
