-- [VI] G2-16: giao dịch ngân hàng từ SePay (dữ liệu thô, bỏ trùng theo mã giao dịch SePay) và loại thông báo
--      "Đã nhận học phí".
-- [EN] G2-16: bank transactions from SePay (raw data, deduplicated by SePay transaction id) and the "Tuition received"
--      notification kind.

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'PAYMENT_RECEIVED' BEFORE 'GENERAL';

-- CreateEnum
CREATE TYPE "BankTransactionSource" AS ENUM ('WEBHOOK', 'RECONCILE');

-- CreateEnum
CREATE TYPE "BankTransferDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "BankTransactionStatus" AS ENUM ('MATCHED', 'UNMATCHED', 'NEEDS_REVIEW', 'IGNORED');

-- CreateEnum
CREATE TYPE "BankTransactionIssue" AS ENUM ('NO_CODE', 'UNKNOWN_CODE', 'MANY_CODES', 'OVERPAID', 'CLOSED_INSTALLMENT', 'CANCELLED_CHARGE');

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" UUID NOT NULL,
    "sepayId" BIGINT NOT NULL,
    "source" "BankTransactionSource" NOT NULL,
    "direction" "BankTransferDirection" NOT NULL,
    "amountVnd" BIGINT NOT NULL,
    "content" VARCHAR(1000) NOT NULL,
    "referenceCode" VARCHAR(100),
    "gateway" VARCHAR(100) NOT NULL,
    "accountNumber" VARCHAR(40) NOT NULL,
    "transactionAt" TIMESTAMPTZ(3) NOT NULL,
    "raw" JSONB NOT NULL,
    "status" "BankTransactionStatus" NOT NULL,
    "issue" "BankTransactionIssue",
    "installmentId" UUID,
    "matchedVnd" INTEGER NOT NULL DEFAULT 0,
    "excessVnd" BIGINT NOT NULL DEFAULT 0,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMPTZ(3),
    "resolvedById" UUID,

    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_sepayId_key" ON "BankTransaction"("sepayId");

-- CreateIndex
CREATE INDEX "BankTransaction_status_receivedAt_idx" ON "BankTransaction"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "BankTransaction_transactionAt_idx" ON "BankTransaction"("transactionAt");

-- CreateIndex
CREATE INDEX "BankTransaction_source_receivedAt_idx" ON "BankTransaction"("source", "receivedAt");

-- CreateIndex
CREATE INDEX "BankTransaction_installmentId_idx" ON "BankTransaction"("installmentId");

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- [VI] Số tiền không âm; phần ghi vào đợt + phần thừa không vượt số tiền giao dịch.
-- [EN] Amounts are non-negative; the matched part plus the excess never exceeds the transaction amount.
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_amounts_chk"
  CHECK ("sepayId" > 0 AND "amountVnd" >= 0 AND "matchedVnd" >= 0 AND "excessVnd" >= 0
         AND "matchedVnd" + "excessVnd" <= "amountVnd");

-- [VI] Trạng thái và lý do đi đúng cặp: khớp thì có đợt; chưa khớp thì lý do là về mã; tiền ra thì không có gì.
-- [EN] Status and issue go together: matched has an installment; unmatched has a code issue; money out has nothing.
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_status_chk"
  CHECK (
    ("status" = 'MATCHED' AND "issue" IS NULL AND "installmentId" IS NOT NULL AND "matchedVnd" > 0)
    OR ("status" = 'UNMATCHED' AND "issue" IN ('NO_CODE', 'UNKNOWN_CODE', 'MANY_CODES') AND "matchedVnd" = 0)
    OR ("status" = 'NEEDS_REVIEW' AND "issue" IN ('OVERPAID', 'CLOSED_INSTALLMENT', 'CANCELLED_CHARGE'))
    OR ("status" = 'IGNORED' AND "issue" IS NULL AND "direction" = 'OUT' AND "matchedVnd" = 0)
  );

-- [VI] Đã xử lý thì có người xử lý. / [EN] A resolved row names who resolved it.
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_resolved_chk"
  CHECK (("resolvedAt" IS NULL) = ("resolvedById" IS NULL));
