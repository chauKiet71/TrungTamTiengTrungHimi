-- [VI] G2B-01: tuyển sinh (module leads): bảng Lead cho người đang tư vấn, thêm loại nhập "LEADS" cho file mẫu Excel.
--      Chỉ thêm, không xóa gì. CHECK giữ luật ở DB: SĐT di động VN, năm sinh hợp lý, có SĐT hoặc email, "Không đăng ký"
--      phải có lý do, "Đăng ký" phải trỏ tới HV.
-- [EN] G2B-01: enrolment (leads module): the Lead table for people being counselled, plus the "LEADS" import kind for
--      the Excel template. Additive only. CHECKs keep the rules in the DB: VN mobile phone, sane birth year, a phone or
--      an email, "lost" needs a reason, "enrolled" must point at a student.

-- CreateEnum
CREATE TYPE "LeadSource" AS ENUM ('FACEBOOK', 'ZALO', 'TIKTOK', 'WEBSITE', 'REFERRAL', 'WALK_IN', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadNeed" AS ENUM ('HSK', 'COMMUNICATION', 'STUDY_ABROAD', 'WORK', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'CONTACTED', 'SCHEDULED', 'TRIED', 'ENROLLED', 'LOST');

-- CreateEnum
CREATE TYPE "LeadLostReason" AS ENUM ('PRICE', 'SCHEDULE', 'LOCATION', 'OTHER_CENTER', 'NOT_READY', 'NO_RESPONSE', 'OTHER');

-- CreateEnum
CREATE TYPE "LeadConsentMethod" AS ENUM ('PHONE', 'IN_PERSON', 'ONLINE_FORM', 'PAPER');

-- AlterEnum
ALTER TYPE "ImportKind" ADD VALUE 'LEADS';

-- CreateTable
CREATE TABLE "Lead" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "fullName" VARCHAR(80) NOT NULL,
    "phone" VARCHAR(10),
    "email" VARCHAR(120),
    "birthYear" SMALLINT,
    "source" "LeadSource" NOT NULL,
    "need" "LeadNeed" NOT NULL,
    "preferredTime" VARCHAR(120),
    "note" VARCHAR(1000),
    "status" "LeadStatus" NOT NULL DEFAULT 'NEW',
    "lostReason" "LeadLostReason",
    "assigneeId" UUID,
    "consentAt" TIMESTAMPTZ(3) NOT NULL,
    "consentMethod" "LeadConsentMethod" NOT NULL,
    "lastContactAt" TIMESTAMPTZ(3) NOT NULL,
    "studentId" UUID,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Lead_phone_check" CHECK ("phone" IS NULL OR "phone" ~ '^0[35789][0-9]{8}$'),
    CONSTRAINT "Lead_birthYear_check" CHECK ("birthYear" IS NULL OR "birthYear" BETWEEN 1930 AND 2100),
    CONSTRAINT "Lead_contact_check" CHECK ("phone" IS NOT NULL OR "email" IS NOT NULL),
    CONSTRAINT "Lead_lostReason_check" CHECK (("status" = 'LOST') = ("lostReason" IS NOT NULL)),
    CONSTRAINT "Lead_enrolled_check" CHECK ("status" <> 'ENROLLED' OR "studentId" IS NOT NULL)
);

-- CreateIndex
CREATE UNIQUE INDEX "Lead_number_key" ON "Lead"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_studentId_key" ON "Lead"("studentId");

-- CreateIndex
CREATE INDEX "Lead_status_lastContactAt_idx" ON "Lead"("status", "lastContactAt");

-- CreateIndex
CREATE INDEX "Lead_assigneeId_status_idx" ON "Lead"("assigneeId", "status");

-- CreateIndex
CREATE INDEX "Lead_phone_idx" ON "Lead"("phone");

-- CreateIndex
CREATE INDEX "Lead_email_idx" ON "Lead"("email");
