-- [VI] G2-01: hồ sơ HV. Thêm cột tìm không dấu cho họ tên HV và tên hiển thị tài khoản (gõ "nguyen" ra "Nguyễn"),
--      lý do đổi trạng thái HV. Cột tìm do trigger tự tính bằng unaccent, nên mọi đường ghi (app, seed, nhập Excel sau
--      này) đều đúng mà không phải nhớ cập nhật. Chuẩn hóa NFC trước để chữ gõ kiểu dấu rời cũng bỏ dấu được.
-- [EN] G2-01: student profiles. Adds accent-free search columns for student full names and account display names
--      (typing "nguyen" finds "Nguyễn"), and a reason for student status changes. A trigger computes the search columns
--      with unaccent, so every writer (app, seed, later Excel import) stays correct without remembering. Input is NFC
--      normalised first so text typed with separate combining marks is stripped too.
-- @req 3B, 10

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "searchName" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "StudentStatusChange" ADD COLUMN     "reason" VARCHAR(300);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "searchName" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "Student_searchName_idx" ON "Student"("searchName");

CREATE EXTENSION IF NOT EXISTS unaccent;

-- [VI] Hàm chuẩn hóa dùng chung. Gọi unaccent kèm tên schema để search_path không đổi được hành vi.
-- [EN] Shared normaliser. unaccent is schema-qualified so search_path cannot change its behaviour.
CREATE OR REPLACE FUNCTION "ttt_search_text"(value text) RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, normalize(coalesce(value, ''), NFC))) $$;

CREATE OR REPLACE FUNCTION "student_set_search_name"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$ BEGIN NEW."searchName" := "ttt_search_text"(NEW."fullName"); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION "user_set_search_name"() RETURNS trigger
  LANGUAGE plpgsql
  AS $$ BEGIN NEW."searchName" := "ttt_search_text"(NEW."displayName"); RETURN NEW; END $$;

CREATE TRIGGER "Student_search_name" BEFORE INSERT OR UPDATE ON "Student"
  FOR EACH ROW EXECUTE FUNCTION "student_set_search_name"();
CREATE TRIGGER "User_search_name" BEFORE INSERT OR UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION "user_set_search_name"();

-- [VI] Migration audit_log_append_only đã thu quyền EXECUTE mặc định của PUBLIC, nên cấp rõ cho 2 tài khoản app.
-- [EN] The audit_log_append_only migration revoked PUBLIC's default EXECUTE, so grant it to the 2 app roles explicitly.
GRANT EXECUTE ON FUNCTION "ttt_search_text"(text) TO ttt_app, retention_owner;
GRANT EXECUTE ON FUNCTION public.unaccent(regdictionary, text) TO ttt_app, retention_owner;
GRANT EXECUTE ON FUNCTION public.unaccent(text) TO ttt_app, retention_owner;

-- [VI] Điền cột tìm cho dữ liệu đã có (trigger chạy lại khi UPDATE). / [EN] Backfill existing rows (the trigger fires on UPDATE).
UPDATE "Student" SET "searchName" = "searchName";
UPDATE "User" SET "searchName" = "searchName";
