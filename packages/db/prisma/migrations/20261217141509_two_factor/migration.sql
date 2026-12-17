-- AlterTable
ALTER TABLE "AuthSession" ADD COLUMN     "twoFactorVerifiedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "TotpSecret" (
    "userId" UUID NOT NULL,
    "secretBox" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "confirmedAt" TIMESTAMPTZ(3),
    "lastUsedStep" INTEGER,

    CONSTRAINT "TotpSecret_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TotpRecoveryCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "TotpRecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TotpRecoveryCode_userId_codeHash_key" ON "TotpRecoveryCode"("userId", "codeHash");

-- AddForeignKey
ALTER TABLE "TotpSecret" ADD CONSTRAINT "TotpSecret_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TotpRecoveryCode" ADD CONSTRAINT "TotpRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- [VI] Viết tay: bí mật chỉ được lưu dạng đã mã hóa (tiền tố phiên bản `v1.`), mã dự phòng chỉ lưu SHA-256 hex,
--      và phiên chỉ được đánh dấu đã xác minh 2FA sau khi tạo.
-- [EN] Hand-written: secrets are only stored sealed (`v1.` version prefix), recovery codes only as SHA-256 hex,
--      and a session can only be marked 2FA-verified after it was created.
ALTER TABLE "TotpSecret"
  ADD CONSTRAINT "TotpSecret_sealed_chk" CHECK ("secretBox" ~ '^v[0-9]+\.[A-Za-z0-9_-]+$'),
  ADD CONSTRAINT "TotpSecret_step_positive_chk" CHECK ("lastUsedStep" IS NULL OR "lastUsedStep" > 0);
ALTER TABLE "TotpRecoveryCode"
  ADD CONSTRAINT "TotpRecoveryCode_hash_hex_chk" CHECK ("codeHash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "AuthSession"
  ADD CONSTRAINT "AuthSession_two_factor_after_create_chk"
  CHECK ("twoFactorVerifiedAt" IS NULL OR "twoFactorVerifiedAt" >= "createdAt");
