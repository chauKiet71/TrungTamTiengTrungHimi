-- CreateEnum
CREATE TYPE "SessionEndReason" AS ENUM ('SIGNED_OUT', 'IDLE', 'EXPIRED', 'ACCOUNT_LOCKED', 'ACCOUNT_DEACTIVATED', 'PASSWORD_CHANGED');

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "userId" UUID NOT NULL,
    "idleTimeoutSeconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "endReason" "SessionEndReason",
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(512),

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthSession_userId_idx" ON "AuthSession"("userId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- [VI] Viết tay (Prisma không sinh CHECK): token là SHA-256 dạng hex thường, thời gian chờ dương,
--      hết hạn sau lúc tạo, và revokedAt đi cùng endReason (có cả hai hoặc không có cả hai).
-- [EN] Hand-written (Prisma does not emit CHECKs): the token is a lowercase hex SHA-256, the idle timeout is
--      positive, expiry follows creation, and revokedAt travels with endReason (both or neither).
ALTER TABLE "AuthSession"
  ADD CONSTRAINT "AuthSession_tokenHash_hex_chk" CHECK ("tokenHash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "AuthSession_idle_positive_chk" CHECK ("idleTimeoutSeconds" > 0),
  ADD CONSTRAINT "AuthSession_expiry_after_create_chk" CHECK ("expiresAt" > "createdAt"),
  ADD CONSTRAINT "AuthSession_revoke_reason_chk" CHECK (("revokedAt" IS NULL) = ("endReason" IS NULL));
