-- AlterTable
ALTER TABLE "User" ADD COLUMN     "passwordChangedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "TermsAcceptance" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "termsVersion" VARCHAR(32) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(512),

    CONSTRAINT "TermsAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TermsAcceptance_userId_termsVersion_key" ON "TermsAcceptance"("userId", "termsVersion");

-- AddForeignKey
ALTER TABLE "TermsAcceptance" ADD CONSTRAINT "TermsAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- [VI] Viết tay: phiên bản điều khoản là ngày phát hành (YYYY-MM-DD). Dòng đồng ý là bằng chứng nên không được sửa;
--      chỉ xóa theo tài khoản (cascade) khi dọn dữ liệu.
-- [EN] Hand-written: a terms version is its release date (YYYY-MM-DD). An acceptance row is evidence, so it can never
--      be updated; it is only deleted together with its account (cascade) during data clean-up.
ALTER TABLE "TermsAcceptance"
  ADD CONSTRAINT "TermsAcceptance_version_format_chk" CHECK ("termsVersion" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');

CREATE FUNCTION terms_acceptance_no_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'TermsAcceptance chỉ ghi thêm / TermsAcceptance is insert-only'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "TermsAcceptance_no_update"
  BEFORE UPDATE ON "TermsAcceptance"
  FOR EACH ROW EXECUTE FUNCTION terms_acceptance_no_update();
