-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SessionEndReason" ADD VALUE 'PASSWORD_RESET';
ALTER TYPE "SessionEndReason" ADD VALUE 'TWO_FACTOR_RESET';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lockReason" VARCHAR(200),
ADD COLUMN     "lockedAt" TIMESTAMPTZ(3),
ADD COLUMN     "lockedById" UUID,
ADD COLUMN     "statusBeforeLock" "AccountStatus";
