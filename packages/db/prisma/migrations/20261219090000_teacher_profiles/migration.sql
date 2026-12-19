-- [VI] G2-02: hồ sơ GV. Thêm bằng cấp/chứng chỉ, bản hợp đồng (file trong kho S3) và mức lương theo giờ hoặc theo buổi,
--      cột tìm không dấu cho họ tên GV (trigger dùng lại hàm ttt_search_text của G2-01). Ràng buộc CHECK giữ luật ở tầng
--      DB: lương dương, hợp đồng kết thúc không trước ngày bắt đầu, hợp đồng phải có điều khoản không lôi kéo HV.
-- [EN] G2-02: teacher profiles. Adds qualifications/certificates, contract copies (files in the S3 store) and pay rates
--      per hour or per session, plus an accent-free search column for teacher names (the trigger reuses G2-01's
--      ttt_search_text). CHECK constraints keep the rules at the DB level: positive pay, a contract never ends before
--      it starts, and a contract must carry the no-poaching clause.
-- @req 3C, 1, 7

-- CreateEnum
CREATE TYPE "QualificationKind" AS ENUM ('HSK', 'HSKK', 'DEGREE', 'TEACHING', 'OTHER');

-- CreateEnum
CREATE TYPE "ContractKind" AS ENUM ('FULL_TIME', 'PART_TIME', 'COLLABORATOR');

-- CreateEnum
CREATE TYPE "PayUnit" AS ENUM ('HOUR', 'SESSION');

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "searchName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "startedOn" DATE,
ALTER COLUMN "specialization" SET DATA TYPE VARCHAR(200);

-- CreateTable
CREATE TABLE "TeacherQualification" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "kind" "QualificationKind" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "level" VARCHAR(60),
    "issuer" VARCHAR(120),
    "issuedOn" DATE,
    "expiresOn" DATE,
    "fileKey" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherQualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherContract" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "kind" "ContractKind" NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "nonSolicitation" BOOLEAN NOT NULL,
    "fileKey" TEXT NOT NULL,
    "note" VARCHAR(300),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherPayRate" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "unit" "PayUnit" NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "note" VARCHAR(200),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TeacherPayRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeacherQualification_teacherId_idx" ON "TeacherQualification"("teacherId");

-- CreateIndex
CREATE INDEX "TeacherContract_teacherId_startsOn_idx" ON "TeacherContract"("teacherId", "startsOn");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherPayRate_teacherId_effectiveFrom_key" ON "TeacherPayRate"("teacherId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "Teacher_searchName_idx" ON "Teacher"("searchName");

-- CreateIndex
CREATE INDEX "Teacher_status_idx" ON "Teacher"("status");

-- AddForeignKey
ALTER TABLE "TeacherQualification" ADD CONSTRAINT "TeacherQualification_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherContract" ADD CONSTRAINT "TeacherContract_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherPayRate" ADD CONSTRAINT "TeacherPayRate_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "TeacherPayRate" ADD CONSTRAINT "TeacherPayRate_amount_positive" CHECK ("amountVnd" > 0);
ALTER TABLE "TeacherContract" ADD CONSTRAINT "TeacherContract_dates" CHECK ("endsOn" IS NULL OR "endsOn" >= "startsOn");
ALTER TABLE "TeacherContract" ADD CONSTRAINT "TeacherContract_non_solicitation" CHECK ("nonSolicitation");
ALTER TABLE "TeacherQualification" ADD CONSTRAINT "TeacherQualification_dates" CHECK ("expiresOn" IS NULL OR "issuedOn" IS NULL OR "expiresOn" >= "issuedOn");

CREATE OR REPLACE FUNCTION "teacher_set_search_name"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$ BEGIN NEW."searchName" := "ttt_search_text"(NEW."fullName"); RETURN NEW; END $$;

CREATE TRIGGER "Teacher_search_name" BEFORE INSERT OR UPDATE ON "Teacher"
  FOR EACH ROW EXECUTE FUNCTION "teacher_set_search_name"();

-- [VI] Điền cột tìm cho GV đã có. / [EN] Backfill existing teachers.
UPDATE "Teacher" SET "searchName" = "searchName";
