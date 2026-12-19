-- [VI] G2-03: khóa học và lớp học. Khóa học là chương trình mẫu; lớp theo khóa, có các buổi cố định trong tuần, lịch sử
--      GV phụ trách và danh sách HV. Ràng buộc ở tầng DB: sĩ số hợp lệ và không vượt tối đa (enrolledCount), lớp tại
--      phòng phải ghi phòng, ngày kết thúc không trước ngày bắt đầu, mỗi lớp tối đa một GV đang phụ trách, mỗi HV tối
--      đa một dòng "đang học" trong một lớp. Cột tìm không dấu cho tên khóa và tên lớp dùng lại ttt_search_text (G2-01).
-- [EN] G2-03: courses and classes. A course is a program template; a class runs a course, with fixed weekly slots,
--      a teacher history and its students. DB-level rules: valid class sizes that are never exceeded (enrolledCount),
--      an in-room class names its room, end date not before start date, at most one current teacher per class, at most
--      one active enrollment per student and class. Accent-free search columns for course and class names reuse
--      ttt_search_text (G2-01).
-- @req 3D, Q, 1

-- CreateEnum
CREATE TYPE "ClassStatus" AS ENUM ('RECRUITING', 'ACTIVE', 'ENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ClassMode" AS ENUM ('OFFLINE', 'ONLINE');

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'REMOVED');

-- CreateEnum
CREATE TYPE "EnrollmentOrigin" AS ENUM ('MANUAL', 'LEAD', 'IMPORT');

-- CreateEnum
CREATE TYPE "EnrollmentBilling" AS ENUM ('AUTO', 'NONE');

-- CreateEnum
CREATE TYPE "EnrollmentLeaveReason" AS ENUM ('WITHDRAWN', 'REMOVED_BY_ADMIN');

-- CreateTable
CREATE TABLE "Course" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "searchName" TEXT NOT NULL DEFAULT '',
    "level" "ChineseLevel",
    "sessionCount" INTEGER NOT NULL,
    "sessionMinutes" INTEGER NOT NULL,
    "tuitionVnd" INTEGER,
    "description" VARCHAR(500),
    "archivedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Class" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "courseId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "searchName" TEXT NOT NULL DEFAULT '',
    "mode" "ClassMode" NOT NULL,
    "room" VARCHAR(60),
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "minStudents" INTEGER NOT NULL,
    "maxStudents" INTEGER NOT NULL,
    "enrolledCount" INTEGER NOT NULL DEFAULT 0,
    "tuitionVnd" INTEGER NOT NULL,
    "note" VARCHAR(300),
    "status" "ClassStatus" NOT NULL DEFAULT 'RECRUITING',
    "openedOn" DATE,
    "endedOn" DATE,
    "cancelledAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Class_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassSlot" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "durationMinutes" INTEGER NOT NULL,

    CONSTRAINT "ClassSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassTeacher" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassignedAt" TIMESTAMPTZ(3),
    "assignedById" UUID,

    CONSTRAINT "ClassTeacher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrollment" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "origin" "EnrollmentOrigin" NOT NULL DEFAULT 'MANUAL',
    "billing" "EnrollmentBilling" NOT NULL DEFAULT 'AUTO',
    "joinedOn" DATE NOT NULL,
    "leftOn" DATE,
    "leftReason" "EnrollmentLeaveReason",
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Course_code_key" ON "Course"("code");

-- CreateIndex
CREATE INDEX "Course_archivedAt_idx" ON "Course"("archivedAt");

-- CreateIndex
CREATE INDEX "Class_status_idx" ON "Class"("status");

-- CreateIndex
CREATE INDEX "Class_courseId_idx" ON "Class"("courseId");

-- CreateIndex
CREATE INDEX "Class_searchName_idx" ON "Class"("searchName");

-- CreateIndex
CREATE UNIQUE INDEX "ClassSlot_classId_weekday_startMinute_key" ON "ClassSlot"("classId", "weekday", "startMinute");

-- CreateIndex
CREATE INDEX "ClassTeacher_classId_unassignedAt_idx" ON "ClassTeacher"("classId", "unassignedAt");

-- CreateIndex
CREATE INDEX "ClassTeacher_teacherId_unassignedAt_idx" ON "ClassTeacher"("teacherId", "unassignedAt");

-- CreateIndex
CREATE INDEX "Enrollment_classId_status_idx" ON "Enrollment"("classId", "status");

-- CreateIndex
CREATE INDEX "Enrollment_studentId_status_idx" ON "Enrollment"("studentId", "status");

-- AddForeignKey
ALTER TABLE "Class" ADD CONSTRAINT "Class_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Class" ADD CONSTRAINT "Class_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassSlot" ADD CONSTRAINT "ClassSlot_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTeacher" ADD CONSTRAINT "ClassTeacher_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTeacher" ADD CONSTRAINT "ClassTeacher_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- [VI] Luật của khóa học. / [EN] Course rules.
ALTER TABLE "Course"
  ADD CONSTRAINT "Course_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$'),
  ADD CONSTRAINT "Course_session_count_range" CHECK ("sessionCount" BETWEEN 1 AND 300),
  ADD CONSTRAINT "Course_session_minutes_range" CHECK ("sessionMinutes" BETWEEN 15 AND 480),
  ADD CONSTRAINT "Course_tuition_non_negative" CHECK ("tuitionVnd" IS NULL OR "tuitionVnd" >= 0);

-- [VI] Luật của lớp. / [EN] Class rules.
ALTER TABLE "Class"
  ADD CONSTRAINT "Class_size_range" CHECK (
    "minStudents" >= 1 AND "maxStudents" <= 200 AND "minStudents" <= "maxStudents"
  ),
  ADD CONSTRAINT "Class_enrolled_within_capacity" CHECK (
    "enrolledCount" >= 0 AND "enrolledCount" <= "maxStudents"
  ),
  ADD CONSTRAINT "Class_dates_ordered" CHECK ("endsOn" >= "startsOn"),
  ADD CONSTRAINT "Class_tuition_non_negative" CHECK ("tuitionVnd" >= 0),
  ADD CONSTRAINT "Class_room_when_offline" CHECK ("mode" <> 'OFFLINE' OR "room" IS NOT NULL);

-- [VI] Buổi trong tuần: thứ 1–7, bắt đầu trong ngày, dài 15 phút đến 8 giờ, không qua nửa đêm.
-- [EN] Weekly slot: weekday 1–7, starts within the day, lasts 15 minutes to 8 hours, never past midnight.
ALTER TABLE "ClassSlot"
  ADD CONSTRAINT "ClassSlot_weekday_range" CHECK ("weekday" BETWEEN 1 AND 7),
  ADD CONSTRAINT "ClassSlot_time_range" CHECK (
    "startMinute" >= 0 AND "durationMinutes" BETWEEN 15 AND 480
    AND "startMinute" + "durationMinutes" <= 1440
  );

-- [VI] Bỏ gán không trước lúc gán. / [EN] Unassigned no earlier than assigned.
ALTER TABLE "ClassTeacher"
  ADD CONSTRAINT "ClassTeacher_dates_ordered" CHECK ("unassignedAt" IS NULL OR "unassignedAt" >= "assignedAt");

-- [VI] Mỗi lớp tối đa một GV đang phụ trách. / [EN] At most one current teacher per class.
CREATE UNIQUE INDEX "ClassTeacher_one_current_per_class" ON "ClassTeacher"("classId") WHERE "unassignedAt" IS NULL;

-- [VI] Rời lớp phải có ngày và lý do; đang học thì không có. / [EN] Leaving needs a date and reason; active has none.
ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_left_fields" CHECK (
    ("status" = 'ACTIVE' AND "leftOn" IS NULL AND "leftReason" IS NULL)
    OR ("status" = 'REMOVED' AND "leftOn" IS NOT NULL AND "leftReason" IS NOT NULL)
  );

-- [VI] Một HV chỉ có một dòng đang học trong mỗi lớp. / [EN] One active row per student and class.
CREATE UNIQUE INDEX "Enrollment_one_active_per_class" ON "Enrollment"("classId", "studentId") WHERE "status" = 'ACTIVE';

-- [VI] Cột tìm không dấu cho tên khóa, tên lớp (app chỉ đọc). / [EN] Accent-free search columns (the app only reads them).
CREATE OR REPLACE FUNCTION "course_set_search_name"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$ BEGIN NEW."searchName" := "ttt_search_text"(NEW."code" || ' ' || NEW."name"); RETURN NEW; END $$;

CREATE TRIGGER "Course_search_name" BEFORE INSERT OR UPDATE ON "Course"
  FOR EACH ROW EXECUTE FUNCTION "course_set_search_name"();

CREATE OR REPLACE FUNCTION "class_set_search_name"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$ BEGIN NEW."searchName" := "ttt_search_text"(NEW."name"); RETURN NEW; END $$;

CREATE TRIGGER "Class_search_name" BEFORE INSERT OR UPDATE ON "Class"
  FOR EACH ROW EXECUTE FUNCTION "class_set_search_name"();
