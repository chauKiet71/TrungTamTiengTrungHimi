-- [VI] G2-15: mã chuyển khoản theo đợt học phí. Mỗi đợt một mã, mã duy nhất toàn hệ thống, đúng dạng `HM` + 8 ký tự
--      trong bảng chữ không có 0/O/1/I.
-- [EN] G2-15: transfer codes per tuition installment. One code per installment, unique system-wide, shaped `HM` + 8
--      characters from an alphabet without 0/O/1/I.

-- CreateTable
CREATE TABLE "PaymentCode" (
    "id" UUID NOT NULL,
    "installmentId" UUID NOT NULL,
    "code" VARCHAR(10) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentCode_installmentId_key" ON "PaymentCode"("installmentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentCode_code_key" ON "PaymentCode"("code");

-- AddForeignKey
ALTER TABLE "PaymentCode" ADD CONSTRAINT "PaymentCode_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "Installment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- [VI] Đúng định dạng mã. / [EN] Code format.
ALTER TABLE "PaymentCode" ADD CONSTRAINT "PaymentCode_code_format" CHECK ("code" ~ '^HM[2-9A-HJ-NP-Z]{8}$');
