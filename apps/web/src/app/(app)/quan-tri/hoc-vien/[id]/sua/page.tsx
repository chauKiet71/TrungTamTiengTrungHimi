/**
 * [VI] Trang sửa hồ sơ HV (3B, 3M, G2-01) cho Chủ TT và Giáo vụ. Trang có liên lạc nên mỗi lần mở đều ghi nhật ký
 *      (`student.contactViewed`, mục đích "edit"). Người khác vào hoặc HV không có thì 404.
 * [EN] The student profile edit page (3B, 3M, G2-01) for owners and staff. It shows contacts, so every opening is
 *      audited (`student.contactViewed`, purpose "edit"). Anyone else, or an unknown student, gets a 404.
 * @req 3B, 3M
 */
import { studentForEdit } from "@ttt/domain/students";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { clientIp } from "@/lib/request-info";
import { requireSession } from "@/lib/session";
import { STUDENTS_PAGE } from "@/lib/student-messages";
import { EditStudentForm } from "./edit-form";
import { studentsDeps } from "@/lib/runtime";

export const metadata: Metadata = { title: "Sửa hồ sơ học viên" };

/**
 * [VI] Trang sửa hồ sơ. / [EN] The edit page.
 * @req 3B
 */
export default function EditStudentPage(props: PageProps<"/quan-tri/hoc-vien/[id]/sua">) {
  return (
    <Suspense
      fallback={
        <div aria-hidden className="mx-auto max-w-3xl space-y-4 px-4 py-10 sm:px-6">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-64 rounded" />
          <div className="skeleton h-[32rem] rounded-card" />
        </div>
      }
    >
      <EditScreen {...props} />
    </Suspense>
  );
}

/**
 * [VI] Đọc phiên và dữ liệu sửa (có ghi nhật ký). / [EN] Reads the session and edit data (audited).
 * @req 3B, 3M
 */
async function EditScreen({ params }: PageProps<"/quan-tri/hoc-vien/[id]/sua">) {
  const session = await requireSession();
  const { id } = await params;
  const result = await studentForEdit(await studentsDeps(), session, id, clientIp(await headers()));
  if (!result.ok) notFound();
  const { profile, contact } = result.data;
  const dob = profile.dateOfBirth.toISOString().slice(0, 10);

  return (
    <div className="rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href={`${STUDENTS_PAGE}/${profile.id}`}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-sm font-semibold text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Hồ sơ {profile.fullName}
      </Link>
      <h1 className="mt-2 font-heading text-3xl leading-tight">Sửa hồ sơ</h1>
      <p className="mt-2 text-muted">
        <span className="font-mono">{profile.code}</span> · Lần mở trang này đã được ghi vào nhật ký
        vì có thông tin liên lạc.
      </p>
      <EditStudentForm
        studentId={profile.id}
        today={new Date().toISOString().slice(0, 10)}
        initial={{
          fullName: profile.fullName,
          dateOfBirth: dob,
          phone: contact.phone ?? "",
          email: contact.email ?? "",
          address: contact.address ?? "",
          level: profile.level ?? "",
          note: profile.note ?? "",
        }}
        guardians={contact.guardians}
      />
    </div>
  );
}
