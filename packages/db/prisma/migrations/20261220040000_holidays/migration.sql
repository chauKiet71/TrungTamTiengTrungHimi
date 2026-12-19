-- [VI] G2-19 lịch nghỉ lễ (mục S): bảng Holiday một dòng mỗi ngày nghỉ đã xác nhận; công tắc lùi hạn học phí rơi vào
--      ngày nghỉ (mặc định bật).
-- [EN] G2-19 holidays (section S): the Holiday table, one row per confirmed day off; a switch to move tuition due dates
--      that fall on a day off (on by default).

-- CreateEnum
CREATE TYPE "HolidayKind" AS ENUM ('FIXED', 'LUNAR', 'CUSTOM');

-- AlterTable
ALTER TABLE "TuitionSettings" ADD COLUMN "shiftDueOnHolidays" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "Holiday" (
    "id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" "HolidayKind" NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Holiday_name_not_blank" CHECK (length(btrim("name")) >= 2)
);

-- CreateIndex
CREATE UNIQUE INDEX "Holiday_day_key" ON "Holiday"("day");
