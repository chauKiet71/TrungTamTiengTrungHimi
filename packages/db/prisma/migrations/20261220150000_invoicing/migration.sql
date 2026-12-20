-- [VI] G2B-07: hóa đơn điện tử. Chỉ thêm, không sửa dữ liệu cũ. Cài đặt một dòng (id = 1), thông tin xuất hóa đơn của
--      HV, hóa đơn (gốc theo khoản đóng, điều chỉnh theo lần hoàn phí). Lưu 10 năm: khóa ngoại Restrict.
--      CHECK: cài đặt chỉ có dòng 1; công ty phải có tên, mã số thuế, địa chỉ; hóa đơn gốc có khoản đóng, điều chỉnh có
--      lần hoàn phí và không có khoản đóng; số tiền dương; đã phát hành thì đủ số, mã nhà cung cấp, ngày phát hành; lỗi
--      phát hành thì có mã lỗi và thời điểm lỗi đầu tiên; nháp và đã phát hành không mang lỗi.
-- [EN] G2B-07: e-invoices. Additive only. A single settings row (id = 1), students' invoice buyer details, invoices
--      (original per payment, adjustment per refund). Kept 10 years: Restrict foreign keys.
--      CHECK: settings only row 1; a company needs name, tax code and address; an original has a payment, an
--      adjustment a refund and no payment; positive amount; issued means number, provider ref and issue date; failed
--      means an error code and the first failure time; drafts and issued invoices carry no error.

-- CreateEnum
CREATE TYPE "InvoiceProvider" AS ENUM ('NONE', 'SANDBOX', 'MISA', 'VIETTEL', 'VNPT');

-- CreateEnum
CREATE TYPE "InvoiceVatRate" AS ENUM ('KCT', 'VAT0', 'VAT5', 'VAT8', 'VAT10');

-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('ORIGINAL', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUING', 'ISSUED', 'FAILED');

-- CreateEnum
CREATE TYPE "InvoiceBuyerKind" AS ENUM ('STUDENT', 'GUARDIAN', 'COMPANY');

-- CreateEnum
CREATE TYPE "InvoiceError" AS ENUM ('NOT_CONFIGURED', 'NETWORK', 'REJECTED', 'AUTH', 'NO_ORIGINAL');

-- CreateTable
CREATE TABLE "InvoiceSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "provider" "InvoiceProvider" NOT NULL DEFAULT 'NONE',
    "sellerTaxCode" VARCHAR(14),
    "templateCode" VARCHAR(20) NOT NULL DEFAULT '1',
    "series" VARCHAR(20) NOT NULL DEFAULT 'C26TAA',
    "vatRate" "InvoiceVatRate" NOT NULL DEFAULT 'KCT',
    "autoIssue" BOOLEAN NOT NULL DEFAULT false,
    "staffMayIssue" BOOLEAN NOT NULL DEFAULT false,
    "credentialsBox" TEXT,
    "credentialsHint" VARCHAR(60),
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InvoiceSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InvoiceSettings_single_row" CHECK ("id" = 1)
);

-- CreateTable
CREATE TABLE "InvoiceBuyer" (
    "studentId" UUID NOT NULL,
    "kind" "InvoiceBuyerKind" NOT NULL,
    "companyName" VARCHAR(200),
    "taxCode" VARCHAR(14),
    "address" VARCHAR(300),
    "email" VARCHAR(120),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InvoiceBuyer_pkey" PRIMARY KEY ("studentId"),
    CONSTRAINT "InvoiceBuyer_company_check" CHECK ("kind" <> 'COMPANY' OR ("companyName" IS NOT NULL AND "taxCode" IS NOT NULL AND "address" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "InvoiceKind" NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "studentId" UUID NOT NULL,
    "paymentId" UUID,
    "refundId" UUID,
    "originalId" UUID,
    "amountVnd" INTEGER NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "vatRate" "InvoiceVatRate" NOT NULL,
    "buyerKind" "InvoiceBuyerKind" NOT NULL,
    "buyerName" VARCHAR(200) NOT NULL,
    "buyerTaxCode" VARCHAR(14),
    "buyerAddress" VARCHAR(300),
    "buyerEmail" VARCHAR(120),
    "provider" "InvoiceProvider",
    "templateCode" VARCHAR(20),
    "series" VARCHAR(20),
    "providerRef" VARCHAR(100),
    "providerNumber" VARCHAR(20),
    "issuedAt" TIMESTAMPTZ(3),
    "issuedById" UUID,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" "InvoiceError",
    "failedSince" TIMESTAMPTZ(3),
    "claimedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Invoice_kind_check" CHECK (("kind" = 'ORIGINAL' AND "paymentId" IS NOT NULL AND "refundId" IS NULL) OR ("kind" = 'ADJUSTMENT' AND "refundId" IS NOT NULL AND "paymentId" IS NULL)),
    CONSTRAINT "Invoice_amount_check" CHECK ("amountVnd" > 0),
    CONSTRAINT "Invoice_buyer_check" CHECK ("buyerKind" <> 'COMPANY' OR ("buyerTaxCode" IS NOT NULL AND "buyerAddress" IS NOT NULL)),
    CONSTRAINT "Invoice_issued_check" CHECK (("status" = 'ISSUED') = ("issuedAt" IS NOT NULL AND "providerRef" IS NOT NULL AND "providerNumber" IS NOT NULL)),
    CONSTRAINT "Invoice_failed_check" CHECK (("status" <> 'FAILED' OR ("lastError" IS NOT NULL AND "failedSince" IS NOT NULL)) AND ("status" NOT IN ('DRAFT', 'ISSUED') OR ("lastError" IS NULL AND "failedSince" IS NULL)))
);

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_number_key" ON "Invoice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_paymentId_key" ON "Invoice"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_refundId_key" ON "Invoice"("refundId");

-- CreateIndex
CREATE INDEX "Invoice_status_createdAt_idx" ON "Invoice"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Invoice_studentId_createdAt_idx" ON "Invoice"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "Invoice_status_failedSince_idx" ON "Invoice"("status", "failedSince");

-- AddForeignKey
ALTER TABLE "InvoiceBuyer" ADD CONSTRAINT "InvoiceBuyer_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "TuitionPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_originalId_fkey" FOREIGN KEY ("originalId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
