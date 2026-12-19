/**
 * [VI] Trang sửa hồ sơ GV (3C, G2-02) cho Chủ TT và Giáo vụ: họ tên, liên lạc, chuyên môn, ngày vào làm. Bằng cấp, hợp
 *      đồng và lương sửa ngay trên trang hồ sơ. Người khác vào hoặc GV không có thì 404.
 * [EN] The teacher profile edit page (3C, G2-02) for owners and staff: name, contacts, specialisation, start date.
 *      Qualifications, contracts and pay are edited on the profile page itself. Anyone else, or an unknown teacher,
 *      gets a 404.
 * @req 3C
 */
import { teacherForEdit } from "@ttt/domain/teachers";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { TEACHERS_PAGE } from "@/lib/teacher-messages";
import { EditTeacherForm } from "./edit-form";
import { teachersDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Sửa hồ sơ giáo viên" };

const VN_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

/**
 * [VI] Trang sửa hồ sơ GV. / [EN] The teacher edit page.
 * @req 3C
 */
export default function EditTeacherPage(props: PageProps<"/quan-tri/giao-vien/[id]/sua">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      }
    >
      <EditScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và hồ sơ để sửa. / [EN] Reads the session and the profile to edit.
 * @req 3C
 */
async function EditScreen({ params }: PageProps<"/quan-tri/giao-vien/[id]/sua">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await teacherForEdit(teachersDeps(), session, id);
  if (!result.ok) notFound();
  const profile = result.profile;
  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={`${TEACHERS_PAGE}/${profile.id}`}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Hồ sơ {profile.fullName}
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Sửa hồ sơ giáo viên</h1>
      <p className="mt-2 text-muted">
        Bằng cấp, hợp đồng và lương được cập nhật ngay trên trang hồ sơ.
      </p>
      <EditTeacherForm
        teacherId={profile.id}
        today={VN_DATE.format(new Date())}
        initial={{
          fullName: profile.fullName,
          phone: profile.phone ?? "",
          email: profile.email ?? "",
          specialization: profile.specialization ?? "",
          startedOn: profile.startedOn ? profile.startedOn.toISOString().slice(0, 10) : "",
        }}
      />
    </div>
  );
}
