-- CreateEnum
CREATE TYPE "PriceUnit" AS ENUM ('COURSE', 'MONTH', 'SESSION');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "priceUnit" "PriceUnit" NOT NULL DEFAULT 'COURSE';

-- AlterTable
ALTER TABLE "TuitionSettings" ADD COLUMN     "onlineEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payOncePercent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reminderDaysBefore" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "reminderHour" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "returningPercent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "siblingPercent" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "bankBin" VARCHAR(8) NOT NULL,
    "accountNumber" VARCHAR(19) NOT NULL,
    "accountName" VARCHAR(60) NOT NULL,
    "updatedById" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- [VI] G2-12: giới hạn cài đặt mới. / [EN] G2-12: limits for the new settings.
ALTER TABLE "TuitionSettings"
  ADD CONSTRAINT "TuitionSettings_g212_ranges" CHECK (
    "payOncePercent" BETWEEN 0 AND 100
    AND "siblingPercent" BETWEEN 0 AND 100
    AND "returningPercent" BETWEEN 0 AND 100
    AND "reminderDaysBefore" BETWEEN 0 AND 30
    AND "reminderHour" BETWEEN 0 AND 23
  );

-- [VI] Chỉ một tài khoản nhận tiền; số tài khoản 6–19 chữ số; tên viết hoa không dấu.
-- [EN] One receiving account; 6–19 digit account number; upper-case accent-free holder name.
ALTER TABLE "BankAccount"
  ADD CONSTRAINT "BankAccount_single_row" CHECK ("id" = 1),
  ADD CONSTRAINT "BankAccount_bin" CHECK ("bankBin" ~ '^[0-9]{6}$'),
  ADD CONSTRAINT "BankAccount_number" CHECK ("accountNumber" ~ '^[0-9]{6,19}$'),
  ADD CONSTRAINT "BankAccount_name" CHECK ("accountName" ~ '^[A-Z][A-Z ]{1,59}$');
