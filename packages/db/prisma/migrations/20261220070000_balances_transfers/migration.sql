-- [VI] G2-21: sổ số dư học phí, hoàn phí (tuition), chuyển lớp, bảo lưu (academic); thêm lý do rời lớp TRANSFERRED,
--      RESERVED. Chỉ thêm, không xóa gì.
-- [EN] G2-21: tuition balance ledger and refunds (tuition), class transfers and reservations (academic); adds the
--      TRANSFERRED and RESERVED leave reasons. Additive only.

-- CreateEnum
CREATE TYPE "BalanceEntryKind" AS ENUM ('TRANSFER_CREDIT', 'TRANSFER_USE', 'RESERVATION_HOLD', 'RESUME_USE', 'WITHDRAWAL_CREDIT', 'REFUND_PAID', 'CANCELLATION_FEE', 'EXPIRY_KEEP', 'EXPIRY_CANCEL');

-- CreateEnum
CREATE TYPE "RefundSource" AS ENUM ('WITHDRAWAL', 'RESERVATION_EXPIRY');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED', 'PAID');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'RESUMED', 'EXPIRED');

-- AlterEnum
ALTER TYPE "EnrollmentLeaveReason" ADD VALUE 'TRANSFERRED';
ALTER TYPE "EnrollmentLeaveReason" ADD VALUE 'RESERVED';

-- CreateTable
CREATE TABLE "BalanceEntry" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "kind" "BalanceEntryKind" NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "refId" UUID NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BalanceEntry_pkey" PRIMARY KEY ("id"),
    -- [VI] Dấu đúng theo loại; chỉ "giữ số dư khi hết hạn" bằng 0 (ghi chú). / [EN] Sign matches the kind.
    CONSTRAINT "BalanceEntry_sign" CHECK (
        ("kind" IN ('TRANSFER_CREDIT', 'RESERVATION_HOLD', 'WITHDRAWAL_CREDIT') AND "amountVnd" > 0)
        OR ("kind" IN ('TRANSFER_USE', 'RESUME_USE', 'REFUND_PAID', 'CANCELLATION_FEE', 'EXPIRY_CANCEL') AND "amountVnd" < 0)
        OR ("kind" = 'EXPIRY_KEEP' AND "amountVnd" = 0)
    )
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "studentId" UUID NOT NULL,
    "enrollmentId" UUID,
    "source" "RefundSource" NOT NULL,
    "paidVnd" INTEGER NOT NULL,
    "sessionsUsed" INTEGER NOT NULL,
    "sessionPriceVnd" INTEGER NOT NULL,
    "feePercent" INTEGER NOT NULL,
    "feeVnd" INTEGER NOT NULL,
    "suggestedVnd" INTEGER NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedById" UUID NOT NULL,
    "proposedAt" TIMESTAMPTZ(3) NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "paidById" UUID,
    "paidAt" TIMESTAMPTZ(3),

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Refund_amounts" CHECK (
        "paidVnd" >= 0 AND "sessionsUsed" >= 0 AND "sessionPriceVnd" >= 0
        AND "feePercent" BETWEEN 0 AND 100 AND "feeVnd" >= 0
        AND "suggestedVnd" >= 0 AND "amountVnd" > 0 AND "amountVnd" <= "paidVnd"
    ),
    -- [VI] Đã quyết định thì có người và lúc quyết định; đã chi thì có người và lúc chi.
    -- [EN] Decided rows carry who/when decided; paid rows carry who/when paid.
    CONSTRAINT "Refund_decision_fields" CHECK (
        ("status" = 'PROPOSED') = ("decidedAt" IS NULL AND "decidedById" IS NULL)
        AND ("status" = 'PAID') = ("paidAt" IS NOT NULL AND "paidById" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "ClassTransfer" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "fromEnrollmentId" UUID NOT NULL,
    "toEnrollmentId" UUID NOT NULL,
    "fromClassId" UUID NOT NULL,
    "toClassId" UUID NOT NULL,
    "sessionsRemaining" INTEGER NOT NULL,
    "sessionPriceVnd" INTEGER NOT NULL,
    "creditVnd" INTEGER NOT NULL,
    "newCostVnd" INTEGER NOT NULL,
    "topUpVnd" INTEGER NOT NULL,
    "toBalanceVnd" INTEGER NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassTransfer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ClassTransfer_classes" CHECK ("fromClassId" <> "toClassId"),
    CONSTRAINT "ClassTransfer_amounts" CHECK (
        "sessionsRemaining" >= 0 AND "sessionPriceVnd" >= 0 AND "creditVnd" >= 0
        AND "newCostVnd" >= 0 AND "topUpVnd" >= 0 AND "toBalanceVnd" >= 0
    )
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "sessionsRemaining" INTEGER NOT NULL,
    "creditVnd" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "expiresOn" DATE NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "remindedAt" TIMESTAMPTZ(3),
    "resumedEnrollmentId" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "outcome" "ReservationExpiryOutcome",
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Reservation_dates" CHECK ("expiresOn" > "startsOn"),
    CONSTRAINT "Reservation_amounts" CHECK ("sessionsRemaining" >= 0 AND "creditVnd" >= 0),
    -- [VI] Quay lại thì có lớp mới; hết hạn thì có cách xử lý. / [EN] Resumed has a new enrollment; expired an outcome.
    CONSTRAINT "Reservation_resolution" CHECK (
        ("status" = 'RESUMED') = ("resumedEnrollmentId" IS NOT NULL)
        AND ("status" = 'EXPIRED') = ("outcome" IS NOT NULL)
        AND ("status" = 'ACTIVE') = ("resolvedAt" IS NULL)
    )
);

-- CreateIndex
CREATE INDEX "BalanceEntry_studentId_createdAt_idx" ON "BalanceEntry"("studentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BalanceEntry_kind_refId_key" ON "BalanceEntry"("kind", "refId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_number_key" ON "Refund"("number");

-- CreateIndex
CREATE INDEX "Refund_status_proposedAt_idx" ON "Refund"("status", "proposedAt");

-- CreateIndex
CREATE INDEX "Refund_studentId_idx" ON "Refund"("studentId");

-- [VI] Mỗi ghi danh chỉ một đề xuất hoàn phí đang mở. / [EN] One open refund per enrollment.
CREATE UNIQUE INDEX "Refund_one_open_per_enrollment" ON "Refund"("enrollmentId")
    WHERE "status" IN ('PROPOSED', 'APPROVED') AND "enrollmentId" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "ClassTransfer_fromEnrollmentId_key" ON "ClassTransfer"("fromEnrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassTransfer_toEnrollmentId_key" ON "ClassTransfer"("toEnrollmentId");

-- CreateIndex
CREATE INDEX "ClassTransfer_studentId_idx" ON "ClassTransfer"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_enrollmentId_key" ON "Reservation"("enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_resumedEnrollmentId_key" ON "Reservation"("resumedEnrollmentId");

-- CreateIndex
CREATE INDEX "Reservation_status_expiresOn_idx" ON "Reservation"("status", "expiresOn");

-- CreateIndex
CREATE INDEX "Reservation_studentId_idx" ON "Reservation"("studentId");

-- [VI] Mỗi HV chỉ một lần bảo lưu đang hiệu lực. / [EN] One active reservation per student.
CREATE UNIQUE INDEX "Reservation_one_active_per_student" ON "Reservation"("studentId")
    WHERE "status" = 'ACTIVE';

-- AddForeignKey
ALTER TABLE "BalanceEntry" ADD CONSTRAINT "BalanceEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
