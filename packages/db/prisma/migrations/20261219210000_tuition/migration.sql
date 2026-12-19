-- CreateEnum
CREATE TYPE "ChargeStatus" AS ENUM ('OPEN', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "DiscountKind" AS ENUM ('PAY_ONCE', 'SIBLING', 'RETURNING', 'PROMO', 'OTHER');

-- CreateEnum
CREATE TYPE "ApprovalKind" AS ENUM ('DISCOUNT', 'VOID');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TuitionPaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'BALANCE');

-- CreateTable
CREATE TABLE "TuitionSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "installmentCount" INTEGER NOT NULL DEFAULT 1,
    "firstDueDays" INTEGER NOT NULL DEFAULT 7,
    "installmentGapDays" INTEGER NOT NULL DEFAULT 30,
    "staffDiscountMaxPercent" INTEGER NOT NULL DEFAULT 10,
    "cashEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TuitionSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Charge" (
    "id" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "listPriceVnd" INTEGER NOT NULL,
    "discountVnd" INTEGER NOT NULL DEFAULT 0,
    "amountVnd" INTEGER NOT NULL,
    "paidVnd" INTEGER NOT NULL DEFAULT 0,
    "status" "ChargeStatus" NOT NULL DEFAULT 'OPEN',
    "billedFrom" DATE NOT NULL,
    "voidedAt" TIMESTAMPTZ(3),
    "voidedById" UUID,
    "voidReason" VARCHAR(300),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Charge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Installment" (
    "id" UUID NOT NULL,
    "chargeId" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "paidVnd" INTEGER NOT NULL DEFAULT 0,
    "dueOn" DATE NOT NULL,
    "originalDueOn" DATE NOT NULL,
    "extendedCount" INTEGER NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Installment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChargeDiscount" (
    "id" UUID NOT NULL,
    "chargeId" UUID NOT NULL,
    "kind" "DiscountKind" NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "note" VARCHAR(200),
    "appliedById" UUID NOT NULL,
    "approvalId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChargeDiscount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovalRequest" (
    "id" UUID NOT NULL,
    "kind" "ApprovalKind" NOT NULL,
    "chargeId" UUID NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "discountKind" "DiscountKind",
    "amountVnd" INTEGER,
    "reason" VARCHAR(300) NOT NULL,
    "requestedById" UUID NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "decisionNote" VARCHAR(300),

    CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TuitionPayment" (
    "id" UUID NOT NULL,
    "chargeId" UUID NOT NULL,
    "installmentId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "method" "TuitionPaymentMethod" NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL,
    "recordedById" UUID,
    "bankTransactionId" UUID,
    "note" VARCHAR(200),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TuitionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "paymentId" UUID NOT NULL,
    "issuedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Charge_enrollmentId_key" ON "Charge"("enrollmentId");

-- CreateIndex
CREATE INDEX "Charge_studentId_idx" ON "Charge"("studentId");

-- CreateIndex
CREATE INDEX "Charge_classId_idx" ON "Charge"("classId");

-- CreateIndex
CREATE INDEX "Charge_status_idx" ON "Charge"("status");

-- CreateIndex
CREATE INDEX "Installment_dueOn_idx" ON "Installment"("dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "Installment_chargeId_seq_key" ON "Installment"("chargeId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "ChargeDiscount_approvalId_key" ON "ChargeDiscount"("approvalId");

-- CreateIndex
CREATE INDEX "ChargeDiscount_chargeId_idx" ON "ChargeDiscount"("chargeId");

-- CreateIndex
CREATE INDEX "ApprovalRequest_status_requestedAt_idx" ON "ApprovalRequest"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_chargeId_idx" ON "ApprovalRequest"("chargeId");

-- CreateIndex
CREATE UNIQUE INDEX "TuitionPayment_bankTransactionId_key" ON "TuitionPayment"("bankTransactionId");

-- CreateIndex
CREATE INDEX "TuitionPayment_chargeId_idx" ON "TuitionPayment"("chargeId");

-- CreateIndex
CREATE INDEX "TuitionPayment_studentId_receivedAt_idx" ON "TuitionPayment"("studentId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_number_key" ON "Receipt"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_paymentId_key" ON "Receipt"("paymentId");

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargeDiscount" ADD CONSTRAINT "ChargeDiscount_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuitionPayment" ADD CONSTRAINT "TuitionPayment_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuitionPayment" ADD CONSTRAINT "TuitionPayment_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "TuitionPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- [VI] Cài đặt học phí chỉ có một dòng, số trong khoảng hợp lý. / [EN] One settings row, sane ranges.
ALTER TABLE "TuitionSettings"
  ADD CONSTRAINT "TuitionSettings_single_row" CHECK ("id" = 1),
  ADD CONSTRAINT "TuitionSettings_ranges" CHECK (
    "installmentCount" BETWEEN 1 AND 12
    AND "firstDueDays" BETWEEN 0 AND 90
    AND "installmentGapDays" BETWEEN 7 AND 120
    AND "staffDiscountMaxPercent" BETWEEN 0 AND 100
  );

-- [VI] Tiền của khoản thu luôn khớp: phải đóng = giá gốc − giảm, đã đóng không vượt; hủy có đủ người và giờ.
-- [EN] Charge money always adds up; a void has both who and when.
ALTER TABLE "Charge"
  ADD CONSTRAINT "Charge_amounts" CHECK (
    "listPriceVnd" >= 0 AND "discountVnd" >= 0 AND "amountVnd" = "listPriceVnd" - "discountVnd"
    AND "paidVnd" >= 0 AND "paidVnd" <= "amountVnd"
  ),
  ADD CONSTRAINT "Charge_void_fields" CHECK (("voidedAt" IS NULL) = ("voidedById" IS NULL)),
  ADD CONSTRAINT "Charge_void_status" CHECK (("status" = 'VOID') = ("voidedAt" IS NOT NULL));

-- [VI] Đợt: số tiền không âm, đã đóng không vượt số phải đóng, số thứ tự từ 1. / [EN] Installment amounts.
ALTER TABLE "Installment"
  ADD CONSTRAINT "Installment_amounts" CHECK ("amountVnd" >= 0 AND "paidVnd" >= 0 AND "paidVnd" <= "amountVnd"),
  ADD CONSTRAINT "Installment_seq" CHECK ("seq" >= 1),
  ADD CONSTRAINT "Installment_extended" CHECK ("extendedCount" >= 0);

ALTER TABLE "ChargeDiscount" ADD CONSTRAINT "ChargeDiscount_positive" CHECK ("amountVnd" > 0);
ALTER TABLE "TuitionPayment" ADD CONSTRAINT "TuitionPayment_positive" CHECK ("amountVnd" > 0);

-- [VI] Yêu cầu giảm giá phải có loại và số tiền; đã quyết thì có người và giờ. / [EN] Approval request shape.
ALTER TABLE "ApprovalRequest"
  ADD CONSTRAINT "ApprovalRequest_discount_fields" CHECK (
    "kind" <> 'DISCOUNT' OR ("discountKind" IS NOT NULL AND "amountVnd" > 0)
  ),
  ADD CONSTRAINT "ApprovalRequest_decision_fields" CHECK (
    ("status" = 'PENDING') = ("decidedAt" IS NULL) AND ("decidedAt" IS NULL) = ("decidedById" IS NULL)
  );

-- [VI] Mỗi khoản thu chỉ một yêu cầu đang chờ cho mỗi loại. / [EN] One pending request per charge and kind.
CREATE UNIQUE INDEX "ApprovalRequest_one_pending" ON "ApprovalRequest"("chargeId", "kind") WHERE "status" = 'PENDING';
